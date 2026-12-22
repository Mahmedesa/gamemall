<?php

namespace App\Core;

use RuntimeException;

/**
 * An error that is safe to show to the client: a stable code for the website
 * and the app, an Arabic message, and the same message in English.
 */
class ApiException extends RuntimeException
{
    /**
     * @param array<string, array{code: string, message: string, message_en: string}> $errors per field
     */
    public function __construct(
        public readonly string $errorCode,
        string $messageAr,
        public readonly string $messageEn,
        int $status = 400,
        public readonly array $errors = [],
        public readonly ?int $retryAfter = null
    ) {
        parent::__construct($messageAr, $status);
    }

    public static function server(): self
    {
        return new self(
            'SERVER_ERROR',
            'حدث خطأ في الخادم. حاول مرة أخرى لاحقًا.',
            'Something went wrong on the server. Please try again later.',
            500
        );
    }

    public static function migrationMissing(string $file): self
    {
        error_log("Migration {$file} has not been applied");

        return new self(
            'NOT_READY',
            'هذه الخدمة غير متاحة حاليًا.',
            'This service is not available yet.',
            503
        );
    }
}
