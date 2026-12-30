<?php

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Middleware\AuthMiddleware;
use App\Services\PasswordService;
use App\Services\RateLimiter;
use Throwable;

class PasswordController
{
    public function change(): void
    {
        // also a vendor whose account is on hold may change the password
        $user = (new AuthMiddleware())->handle(AuthMiddleware::ALLOW_UNAPPROVED);

        try {
            (new PasswordService())->change($user, (new Request())->all());
            Response::success([], 'Password changed. Other devices have been signed out.');
        } catch (Throwable $e) {
            Response::exception($e);
        }
    }

    /** Whether the website and the app show "Forgot password?". */
    public function options(): void
    {
        try {
            Response::success(['reset_by_email' => (new PasswordService())->canSendLinks()]);
        } catch (Throwable $e) {
            Response::exception($e);
        }
    }

    public function forgot(): void
    {
        try {
            $service = new PasswordService();
            $service->assertCanSendLinks();
            (new RateLimiter())->hit('forgot');
            $email = (new Request())->input('email');

            if (is_string($email) && filter_var(trim($email), FILTER_VALIDATE_EMAIL)) {
                register_shutdown_function(static function () use ($service, $email): void {
                    if (function_exists('fastcgi_finish_request')) {
                        fastcgi_finish_request();
                    }
                    try {
                        $service->sendLinks(trim($email));
                    } catch (Throwable $e) {
                        error_log('Password link not sent: ' . $e->getMessage());
                    }
                });
            }
            Response::success([], 'If this email belongs to an account, we have sent a link to it.');
        } catch (Throwable $e) {
            Response::exception($e);
        }
    }

    public function reset(): void
    {
        try {
            (new RateLimiter())->hit('reset');
            (new PasswordService())->reset((new Request())->all());
            Response::success([], 'Your new password is saved. You can sign in now.');
        } catch (Throwable $e) {
            Response::exception($e);
        }
    }
}
