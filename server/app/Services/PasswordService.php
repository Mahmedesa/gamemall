<?php

namespace App\Services;

use App\Core\AccountStatus;
use App\Core\ApiException;
use App\Core\Database;
use App\Core\Schema;
use App\Models\AuthAccount;
use Throwable;

/**
 * Changing the password while signed in, and a new one through a link sent by email.
 */
class PasswordService
{
    private const LINK_MINUTES = 30;
    private const LINKS_PER_HOUR = 3;

    /** @param array $user Auth::user(): the session that asks stays signed in, all others end */
    public function change(array $user, array $data): void
    {
        $auth = new AuthService();
        $authId = (int) $user['auth_id'];
        $current = $data['current_password'] ?? '';

        if (!is_string($current) || $current === '') {
            throw RegistrationValidator::fieldError('current_password', 'REQUIRED', 'اكتب كلمة المرور الحالية', 'Enter your current password');
        }
        $new = $this->newPassword($data);

        // Wrong tries count like wrong sign-ins, so an open phone does not help to guess it.
        $auth->assertNotLocked($authId);
        $account = (new AuthAccount())->find($authId);
        if (!password_verify($current, $account['password_hash'])) {
            $auth->countFailedLogin($authId);
            $auth->assertNotLocked($authId);
            throw RegistrationValidator::fieldError('current_password', 'WRONG_PASSWORD', 'كلمة المرور الحالية غير صحيحة', 'The current password is not correct');
        }
        if (password_verify($new, $account['password_hash'])) {
            throw RegistrationValidator::fieldError('new_password', 'SAME_PASSWORD', 'اختر كلمة مرور مختلفة عن الحالية', 'Choose a password different from the current one');
        }

        $this->save($authId, $new, (int) $user['session_id']);
    }

    public function canSendLinks(): bool
    {
        return (new Mailer())->ready() && Schema::hasTable('auth_password_resets');
    }

    public function assertCanSendLinks(): void
    {
        if (!$this->canSendLinks()) {
            throw new ApiException('NOT_READY', 'هذه الخدمة غير متاحة حاليًا.', 'This service is not available yet.', 503);
        }
    }

    /**
     * Called after the answer has been sent, so neither the answer nor its time shows
     * whether the email belongs to an account. A shop owner may have a customer account
     * with the same email: one email with a link for each.
     */
    public function sendLinks(string $email): void
    {
        $db = Database::connection();
        $db->exec('DELETE FROM auth_password_resets WHERE created_at < NOW() - INTERVAL 1 DAY');

        $stmt = $db->prepare(
            "SELECT a.*, COALESCE(c.email, v.email) AS address
               FROM auth_accounts a
               LEFT JOIN shop_customer c ON a.account_type = 'customer' AND c.cus_id = a.customer_id
               LEFT JOIN shop_vendors_com v ON a.account_type = 'vendor' AND v.Vendors_com_id = a.vendor_id
              WHERE a.account_type IN ('customer', 'vendor') AND a.login_enabled = 1 AND ? IN (c.email, v.email)
              ORDER BY a.auth_id LIMIT 5"
        );
        $stmt->execute([$email]);

        $links = [];
        $address = null;
        foreach ($stmt->fetchAll(\PDO::FETCH_ASSOC) as $account) {
            if (!AccountStatus::canSignIn($account)) {
                continue;
            }
            $count = $db->prepare('SELECT COUNT(*) FROM auth_password_resets WHERE auth_id = ? AND created_at > NOW() - INTERVAL 1 HOUR');
            $count->execute([$account['auth_id']]);
            if ((int) $count->fetchColumn() >= self::LINKS_PER_HOUR) {
                continue;
            }
            $token = bin2hex(random_bytes(32));
            $db->prepare('INSERT INTO auth_password_resets (auth_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ' . self::LINK_MINUTES . ' MINUTE)')
                ->execute([$account['auth_id'], hash('sha256', $token)]);
            $links[$account['username']] = $token;
            $address ??= $account['address'];   // the saved one, not the typed one
        }
        if ($links === []) {
            return;
        }

        $mailer = new Mailer();
        $list = '';
        foreach ($links as $username => $token) {
            // after #, so the token never reaches a server log
            $list .= "$username:\n{$mailer->appUrl()}/reset-password#$token\n\n";
        }
        $minutes = self::LINK_MINUTES;
        $mailer->send(
            $address,
            'XCity Mall: كلمة مرور جديدة / New password',
            "طلب شخص ما كلمة مرور جديدة لحسابك في XCity Mall. افتح الرابط لاختيارها. يعمل الرابط مرة واحدة ولمدة $minutes دقيقة.\n"
            . "إذا لم تطلب ذلك، تجاهل هذه الرسالة. كلمة مرورك لم تتغير.\n\n"
            . "Someone asked for a new password for your XCity Mall account. Open the link to choose one. It works once, for $minutes minutes.\n"
            . "If it was not you, ignore this email. Your password has not changed.\n\n$list"
        );
    }

    public function reset(array $data): void
    {
        $this->assertCanSendLinks();
        $new = $this->newPassword($data);
        $token = is_string($data['token'] ?? null) ? $data['token'] : '';
        $db = Database::connection();
        $db->beginTransaction();

        try {
            // the row is locked: the same link opened twice at one moment works once
            $stmt = $db->prepare(
                'SELECT auth_id FROM auth_password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE'
            );
            $stmt->execute([hash('sha256', $token)]);
            $authId = (int) $stmt->fetchColumn();
            $account = $authId ? (new AuthAccount())->find($authId) : null;

            if (!$account || !(bool) $account['login_enabled'] || !AccountStatus::canSignIn($account)) {
                throw new ApiException(
                    'LINK_EXPIRED',
                    'انتهت صلاحية هذا الرابط أو تم استخدامه. اطلب رابطًا جديدًا.',
                    'This link has expired or was already used. Ask for a new one.',
                    410
                );
            }
            $this->save($authId, $new, 0);
            $db->commit();
        } catch (Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }

    private function newPassword(array $data): string
    {
        $new = $data['new_password'] ?? '';
        if ($problem = RegistrationValidator::passwordProblem($new)) {
            throw RegistrationValidator::fieldError('new_password', ...$problem);
        }
        if ($new !== ($data['new_password_confirmation'] ?? null)) {
            throw RegistrationValidator::fieldError('new_password_confirmation', 'NOT_THE_SAME', 'كلمتا المرور غير متطابقتين', 'The two passwords are not the same');
        }

        return $new;
    }

    private function save(int $authId, string $password, int $keepSession): void
    {
        $db = Database::connection();
        $db->prepare(
            'UPDATE auth_accounts
                SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, last_password_change_at = NOW()
              WHERE auth_id = ?'
        )->execute([password_hash($password, PASSWORD_DEFAULT), $authId]);
        $db->prepare('UPDATE auth_sessions SET revoked_at = NOW() WHERE auth_id = ? AND session_id <> ? AND revoked_at IS NULL')
            ->execute([$authId, $keepSession]);
        // links that are still open must not undo the new password
        if (Schema::hasTable('auth_password_resets')) {
            $db->prepare('UPDATE auth_password_resets SET used_at = NOW() WHERE auth_id = ? AND used_at IS NULL')->execute([$authId]);
        }
    }
}
