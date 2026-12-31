<?php

namespace App\Core;

class Response
{
    public static function json($data, int $status = 200): void
    {
        if (is_array($data)) {
            $data = Lang::answer($data, $status);
        }

        http_response_code($status);

        header('Content-Type: application/json');

        echo json_encode(
            $data,
            JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT
        );

        exit;
    }

    public static function success(
        array $data = [],
        string $message = "Success",
        int $status = 200
    ): void {

        self::json([
            "success" => true,
            "message" => $message,
            "data" => $data
        ], $status);

    }

    public static function error(
        string $message,
        int $status = 400
    ): void {

        // the database's own words are for the log, not for a customer
        if (str_contains($message, 'SQLSTATE[')) {
            error_log($message);
            $message = 'Something went wrong on the server. Please try again later.';
        }

        self::json([
            "success" => false,
            "message" => $message
        ], $status);

    }

    /**
     * Error with a stable code, Arabic + English messages and per-field errors.
     */
    public static function fail(ApiException $e): void
    {
        if ($e->retryAfter !== null) {
            header('Retry-After: ' . $e->retryAfter);
        }

        self::json([
            'success' => false,
            'code' => $e->errorCode,
            'message' => $e->getMessage(),
            'message_en' => $e->messageEn,
            'errors' => (object) $e->errors
        ], $e->getCode());
    }

    /**
     * Any exception as a safe answer: internal details go to the log only.
     */
    public static function exception(\Throwable $e): void
    {
        if (!$e instanceof ApiException) {
            // no stack trace: its arguments can contain a password
            error_log(get_class($e) . ': ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
            $e = ApiException::server();
        }

        self::fail($e);
    }
}