<?php

namespace App\Services;

use App\Models\AuthAccount;
use App\Models\BaseModel;
use App\Models\Customer;
use App\Models\Vendor;
use App\Core\AccountStatus;
use App\Core\ApiException;
use App\Core\Database;
use App\Models\AuthSession;
use PDOException;

class AuthService
{
    private const MAX_FAILED_LOGINS = 5;
    private const LOCK_MINUTES = 15;

    private AuthAccount $authAccount;
    private Customer $customer;
    private Vendor $vendor;
    private AuthSession $authSession;

    public function __construct()
    {
        $this->authAccount = new AuthAccount();
        $this->customer = new Customer();
        $this->vendor = new Vendor();
        $this->authSession = new AuthSession();
    }

    /**
     * Check if username already exists
     */
    public function usernameExists(string $username): bool
    {
        return $this->authAccount
            ->where('username', '=', $username)
            ->exists();
    }

    /**
     * Create password hash
     */
    private function hashPassword(string $password): string
    {
        return password_hash(
            $password,
            PASSWORD_DEFAULT
        );
    }

    /**
     * Verify password
     */
    private function verifyPassword(
        string $password,
        string $hash
    ): bool {
        return password_verify(
            $password,
            $hash
        );
    }

    /**
     * Register Customer
     *
     * Only the fields read by RegistrationValidator are used: a status, role or
     * account type sent by the client is ignored.
     *
     * @param bool $emailRequired false only for cli/add_customer.php
     */
    public function registerCustomer(
        array $data,
        bool $emailRequired = true
    ): array {

        $clean = (new RegistrationValidator())->customer($data, $emailRequired);

        $result = $this->createAccount(
            'customer',
            $this->customer,
            $clean,
            ['is_active' => 1],
            AccountStatus::ACTIVE
        );

        $this->saveDefaultAvatar($result['id'], $clean['Gender']);

        return $result;
    }

    /**
     * Register Vendor: active at once. An admin approves each rental and each advert instead.
     */
    public function registerVendor(
        array $data
    ): array {

        $clean = (new RegistrationValidator())->vendor($data);

        // Nothing reads the answer today; a future check uses password_verify on the same form.
        if ($clean['answer_question'] !== null) {
            $clean['answer_question'] = $this->hashPassword(
                mb_strtolower($clean['answer_question'])
            );
        }

        return $this->createAccount(
            'vendor',
            $this->vendor,
            $clean,
            ['is_active' => 1, 'Enable_two_factor' => 0],
            AccountStatus::ACTIVE
        );
    }

    /**
     * Writes the profile row and its auth_accounts row together.
     */
    private function createAccount(
        string $type,
        BaseModel $profile,
        array $clean,
        array $fixed,
        string $status
    ): array {

        $username = $clean['username'];
        $passwordHash = $this->hashPassword($clean['password']);
        unset($clean['username'], $clean['password']);

        $db = Database::connection();

        // The email columns have no unique key (old rows may repeat), so two
        // sign-ups with the same email wait for each other here.
        $lock = 'xcity_reg_' . md5($type . '|' . mb_strtolower((string) $clean['email']));
        $stmt = $db->prepare('SELECT GET_LOCK(?, 5)');
        $stmt->execute([$lock]);

        if ((int) $stmt->fetchColumn() !== 1) {
            throw ApiException::server();
        }

        try {

            $this->assertNotTaken($type, $username, $clean['email']);

            $db->beginTransaction();

            $profile->create($fixed + $clean);

            $profileId = (int) $db->lastInsertId();

            $this->authAccount->create([
                'username' => $username,
                'password_hash' => $passwordHash,
                'account_type' => $type,
                $type . '_id' => $profileId,
                'status' => $status,
                'login_enabled' => 1,
                'two_factor_enabled' => 0,
                'failed_login_attempts' => 0
            ]);

            $db->commit();

            return [
                'id' => $profileId,
                'username' => $username,
                'account_type' => $type,
                'status' => $status
            ];

        } catch (\Throwable $e) {

            if ($db->inTransaction()) {
                $db->rollBack();
            }

            // The same username was saved between the check and the insert.
            if (
                $e instanceof PDOException &&
                ($e->errorInfo[1] ?? null) === 1062 &&
                $this->usernameExists($username)
            ) {
                throw $this->usernameTaken();
            }

            throw $e;

        } finally {
            $db->prepare('SELECT RELEASE_LOCK(?)')->execute([$lock]);
        }
    }

    private function assertNotTaken(
        string $type,
        string $username,
        ?string $email
    ): void {

        if ($this->usernameExists($username)) {
            throw $this->usernameTaken();
        }

        $profile = $type === 'vendor' ? $this->vendor : $this->customer;

        if ($email !== null && $profile->where('email', '=', $email)->exists()) {
            throw RegistrationValidator::fieldError(
                'email',
                'EMAIL_TAKEN',
                'هذا البريد الإلكتروني مسجل بالفعل',
                'This email is already registered'
            );
        }
    }

    private function usernameTaken(): ApiException
    {
        return RegistrationValidator::fieldError(
            'username',
            'USERNAME_TAKEN',
            'اسم المستخدم مستخدم بالفعل',
            'This username is already taken'
        );
    }

    /**
     * The account is already saved, so a problem here must not fail the sign-up.
     */
    private function saveDefaultAvatar(int $customerId, ?int $gender): void
    {
        $body = RegistrationValidator::GENDERS[$gender ?? 0];

        if ($body === null) {
            return;
        }

        try {
            (new AvatarProfileService())->put(
                ['account_type' => 'customer', 'customer_id' => $customerId],
                json_encode(AvatarProfileService::defaultProfile($body))
            );
        } catch (\Throwable $e) {
            error_log('Default avatar not saved: ' . $e->getMessage());
        }
    }

    private function createSession(
        int $authId
    ): string {

        $token = bin2hex(
            random_bytes(32)
        );

        $tokenHash = hash(
            'sha256',
            $token
        );

        $expiresAt = date(
            'Y-m-d H:i:s',
            time() + (60 * 60 * 24 * 7)
        );

        $this->authSession->create([
            'auth_id' => $authId,

            'session_token_hash' =>
                $tokenHash,

            'ip_address' =>
                $_SERVER['REMOTE_ADDR'] ?? null,

            'user_agent' =>
                $_SERVER['HTTP_USER_AGENT'] ?? null,

            'expires_at' =>
                $expiresAt,

            'last_seen_at' =>
                date('Y-m-d H:i:s')
        ]);

        return $token;
    }

    /**
     * Login
     */
    public function login(
        string $username,
        string $password
    ): array {

        $limiter = new RateLimiter();
        $limiter->hit('login');

        $account = $this->authAccount
            ->where(
                'username',
                '=',
                $username
            )
            ->first();

        if (!$account) {
            // Same work as a real check, so the time does not show which names exist.
            $this->hashPassword($password);

            throw $this->invalidLogin();
        }

        $this->assertNotLocked((int) $account['auth_id']);

        if (
            !$this->verifyPassword(
                $password,
                $account['password_hash']
            )
        ) {
            $this->countFailedLogin((int) $account['auth_id']);

            throw $this->invalidLogin();
        }

        // Only told to someone who knows the password.
        if (
            !(bool) $account['login_enabled'] ||
            !AccountStatus::canSignIn($account)
        ) {
            throw new ApiException(
                'ACCOUNT_DISABLED',
                'هذا الحساب غير مفعل. تواصل مع الإدارة.',
                'This account is not active. Please contact the mall.',
                403
            );
        }

        $limiter->giveBack('login');

        Database::connection()->prepare(
            'UPDATE auth_accounts
                SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW()
              WHERE auth_id = ?'
        )->execute([(int) $account['auth_id']]);

        $token = $this->createSession(
            (int) $account['auth_id']
        );

        return [
            'token' => $token,

            'expires_in' => 60 * 60 * 24 * 7,

            'auth_id' =>
                (int) $account['auth_id'],

            'username' =>
                $account['username'],

            'account_type' =>
                $account['account_type'],

            // vendors: active or rejected; pending only for accounts from before 27 December 2026
            'status' =>
                $account['status'],

            'status_reason' =>
                $account['status'] === AccountStatus::REJECTED
                    ? (new VendorApprovalService())->lastDecision((int) $account['vendor_id'])['reason'] ?? null
                    : null,

            'user_id' =>
                $account['user_id'] ?? null,

            'customer_id' =>
                $account['customer_id'] ?? null,

            'vendor_id' =>
                $account['vendor_id'] ?? null
        ];
    }

    private function invalidLogin(): ApiException
    {
        return new ApiException(
            'INVALID_LOGIN',
            'اسم المستخدم أو كلمة المرور غير صحيحة',
            'Invalid username or password',
            401
        );
    }

    /**
     * Times are compared by the database, so PHP and MySQL time zones do not matter.
     */
    private function assertNotLocked(int $authId): void
    {
        $stmt = Database::connection()->prepare(
            'SELECT TIMESTAMPDIFF(SECOND, NOW(), locked_until)
               FROM auth_accounts WHERE auth_id = ? AND locked_until > NOW()'
        );
        $stmt->execute([$authId]);
        $seconds = $stmt->fetchColumn();

        if ($seconds !== false) {
            throw new ApiException(
                'ACCOUNT_LOCKED',
                'تم إيقاف الدخول مؤقتًا بسبب محاولات خاطئة كثيرة. حاول مرة أخرى بعد قليل.',
                'Too many wrong passwords. Sign-in is paused for a few minutes.',
                429,
                [],
                max(1, (int) $seconds)
            );
        }
    }

    private function countFailedLogin(int $authId): void
    {
        // A lock that has ended starts a new count. MySQL applies the SET list in
        // order, so the second line sees the new counter.
        Database::connection()->prepare(
            'UPDATE auth_accounts
                SET failed_login_attempts = IF(locked_until IS NOT NULL, 1, failed_login_attempts + 1),
                    locked_until = IF(failed_login_attempts >= ' . self::MAX_FAILED_LOGINS . ',
                                      NOW() + INTERVAL ' . self::LOCK_MINUTES . ' MINUTE, NULL)
              WHERE auth_id = ?'
        )->execute([$authId]);
    }

    public function logout(string $token): bool
    {
        $tokenHash = hash(
            'sha256',
            $token
        );

        $session = $this->authSession
            ->where(
                'session_token_hash',
                '=',
                $tokenHash
            )
            ->first();

        if (!$session) {
            return false;
        }

        return $this->authSession->update(
            $session['session_id'],
            [
                'revoked_at' =>
                    date('Y-m-d H:i:s')
            ]
        );
    }
}