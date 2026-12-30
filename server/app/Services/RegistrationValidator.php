<?php

namespace App\Services;

use App\Core\ApiException;
use App\Core\Database;
use DateTimeImmutable;

/**
 * Checks and cleans the sign-up form of customers and vendors.
 * All problems are collected, so the form can show one message per field.
 */
class RegistrationValidator
{
    private const USERNAME_MAX = 60;
    private const PASSWORD_MIN = 8;
    private const PASSWORD_MAX = 72; // bcrypt ignores everything after 72 bytes

    /** shop_customer.Gender: 0 = not given, 1 = male, 2 = female */
    public const GENDERS = [0 => null, 1 => 'male', 2 => 'female'];

    private array $data = [];
    private array $errors = [];

    /** @return array columns of shop_customer + username and password */
    public function customer(array $data, bool $emailRequired = true): array
    {
        $this->begin($data);

        $clean = $this->account(100, $emailRequired) + [
            'phone' => $this->phone(false),
            'first_name' => $this->text('first_name', 100),
            'last_name' => $this->text('last_name', 100),
            'Gender' => $this->gender(),
            'birth_date' => $this->birthDate(),
        ];

        $this->finish();

        return $clean;
    }

    /** @return array columns of shop_vendors_com + username and password */
    public function vendor(array $data): array
    {
        $this->begin($data);

        $clean = $this->account(200, true) + [
            'phone' => $this->phone(true),
            'Vendors_com_name' => $this->text('Vendors_com_name', 200, true),
            'com_owner_name' => $this->text('com_owner_name', 200, true),
            'Trade_name' => $this->text('Trade_name', 200),
            'About_company' => $this->text('About_company', 5000),
            'activity_type_id' => $this->lookup('activity_type_id', 'activity_type'),
            'establishment_year' => $this->number('establishment_year', 1800, (int) date('Y')),
            'Number_employees' => $this->number('Number_employees', 0, 10_000_000),
            'capital' => $this->number('capital', 0, 1_000_000_000_000_000),
            'security_question_id' => $this->lookup('security_question_id', 'security_questions'),
            'answer_question' => $this->text('answer_question', 200),
        ];

        $this->finish();

        return $clean;
    }

    public static function fieldError(string $field, string $code, string $ar, string $en): ApiException
    {
        return self::invalid([$field => ['code' => $code, 'message' => $ar, 'message_en' => $en]]);
    }

    private static function invalid(array $errors): ApiException
    {
        // The installed app shows only "message", so it carries every field's text.
        return new ApiException(
            'VALIDATION_ERROR',
            implode("\n", array_column($errors, 'message')),
            implode("\n", array_column($errors, 'message_en')),
            422,
            $errors
        );
    }

    private function begin(array $data): void
    {
        $this->data = $data;
        $this->errors = [];
    }

    private function finish(): void
    {
        if ($this->errors) {
            throw self::invalid($this->errors);
        }
    }

    private function add(string $field, string $code, string $ar, string $en): void
    {
        $this->errors[$field] ??= ['code' => $code, 'message' => $ar, 'message_en' => $en];
    }

    /** Trimmed text; null when missing or empty. */
    private function value(string $field): ?string
    {
        $value = $this->data[$field] ?? null;

        if ($value === null) {
            return null;
        }

        if (!is_scalar($value) || is_bool($value) || !mb_check_encoding((string) $value, 'UTF-8')) {
            $this->add($field, 'INVALID', "قيمة غير صالحة: {$field}", "Invalid value: {$field}");
            return null;
        }

        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }

    /** @return array{string, string, string}|null code, Arabic and English text; null when the password is fine */
    public static function passwordProblem(mixed $password): ?array
    {
        return match (true) {
            !is_string($password) || $password === '' => ['REQUIRED', 'كلمة المرور مطلوبة', 'Password is required'],
            mb_strlen($password) < self::PASSWORD_MIN => ['PASSWORD_TOO_SHORT', 'كلمة المرور يجب ألا تقل عن 8 أحرف', 'Password must be at least 8 characters'],
            strlen($password) > self::PASSWORD_MAX || str_contains($password, "\0") => ['PASSWORD_TOO_LONG', 'كلمة المرور طويلة جدًا', 'Password is too long'],
            default => null,
        };
    }

    private function account(int $emailMax, bool $emailRequired): array
    {
        $username = $this->value('username');

        if ($username === null) {
            $this->add('username', 'REQUIRED', 'اسم المستخدم مطلوب', 'Username is required');
        } elseif (!preg_match('/^[A-Za-z0-9][A-Za-z0-9._@-]{2,' . (self::USERNAME_MAX - 1) . '}$/D', $username)) {
            $this->add(
                'username',
                'USERNAME_INVALID',
                'اسم المستخدم من 3 إلى 60 حرفًا: حروف إنجليزية وأرقام و . _ - @ فقط، ويبدأ بحرف أو رقم',
                'Username must be 3 to 60 characters: English letters, numbers and . _ - @ only, starting with a letter or number'
            );
        }

        // Not trimmed: spaces are allowed in a password.
        $password = $this->data['password'] ?? '';

        if ($problem = self::passwordProblem($password)) {
            $this->add('password', ...$problem);
        }

        $email = $this->value('email');

        if ($email === null) {
            if ($emailRequired) {
                $this->add('email', 'REQUIRED', 'البريد الإلكتروني مطلوب', 'Email is required');
            }
        } elseif (strlen($email) > $emailMax || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->add('email', 'EMAIL_INVALID', 'البريد الإلكتروني غير صحيح', 'Email is not valid');
        }

        return ['username' => $username, 'password' => $password, 'email' => $email];
    }

    private function phone(bool $required): ?string
    {
        $phone = $this->value('phone');

        if ($phone === null) {
            if ($required) {
                $this->add('phone', 'REQUIRED', 'رقم الهاتف مطلوب', 'Phone number is required');
            }
            return null;
        }

        // Arabic digits, and the spaces, dashes and brackets people type
        $phone = strtr($phone, array_combine(
            ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'],
            ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
        ));
        $phone = preg_replace('/[\s().-]+/u', '', $phone);

        if (!preg_match('/^\+?[0-9]{8,15}$/D', $phone)) {
            $this->add(
                'phone',
                'PHONE_INVALID',
                'رقم الهاتف غير صحيح (من 8 إلى 15 رقمًا، ويمكن أن يبدأ بـ +)',
                'Phone number is not valid (8 to 15 digits, may start with +)'
            );
            return null;
        }

        return $phone;
    }

    private function text(string $field, int $max, bool $required = false): ?string
    {
        $names = [
            'Vendors_com_name' => ['اسم الشركة', 'Company name'],
            'com_owner_name' => ['اسم المالك', 'Owner name'],
            'Trade_name' => ['الاسم التجاري', 'Trade name'],
            'About_company' => ['نبذة عن الشركة', 'About the company'],
            'answer_question' => ['إجابة سؤال الأمان', 'Security answer'],
            'first_name' => ['الاسم الأول', 'First name'],
            'last_name' => ['اسم العائلة', 'Last name'],
        ];
        [$ar, $en] = $names[$field];
        $value = $this->value($field);

        if ($value === null && $required) {
            $this->add($field, 'REQUIRED', "{$ar} مطلوب", "{$en} is required");
        } elseif ($value !== null && mb_strlen($value) > $max) {
            $this->add($field, 'TOO_LONG', "{$ar}: الحد الأقصى {$max} حرف", "{$en} must be at most {$max} characters");
        }

        return $value;
    }

    private function number(string $field, int $min, int $max): ?int
    {
        $value = $this->value($field);

        if ($value === null) {
            return null;
        }

        $number = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => $min, 'max_range' => $max]]);

        if ($number === false) {
            $this->add($field, 'INVALID', "قيمة غير صالحة: {$field}", "Invalid value: {$field}");
            return null;
        }

        return $number;
    }

    /** Id that must exist in its lookup table (the column has the same name there). */
    private function lookup(string $field, string $table): ?int
    {
        $id = $this->number($field, 1, 2_147_483_647);

        if ($id === null) {
            return null;
        }

        $stmt = Database::connection()->prepare("SELECT 1 FROM {$table} WHERE {$field} = ?");
        $stmt->execute([$id]);

        if (!$stmt->fetchColumn()) {
            $this->add($field, 'INVALID', "قيمة غير صالحة: {$field}", "Invalid value: {$field}");
        }

        return $id;
    }

    private function gender(): ?int
    {
        $value = $this->value('Gender');

        if ($value === null) {
            return null;
        }

        if (!in_array($value, ['0', '1', '2'], true)) {
            $this->add('Gender', 'GENDER_INVALID', 'النوع غير صحيح', 'Gender must be 1 (male), 2 (female) or 0 (not given)');
            return null;
        }

        return (int) $value;
    }

    private function birthDate(): ?string
    {
        $value = $this->value('birth_date');

        if ($value === null) {
            return null;
        }

        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        if (!$date || $date->format('Y-m-d') !== $value || $value < '1900-01-01' || $value > date('Y-m-d')) {
            $this->add('birth_date', 'DATE_INVALID', 'تاريخ الميلاد غير صحيح', 'Birth date is not valid (YYYY-MM-DD)');
            return null;
        }

        return $value;
    }
}
