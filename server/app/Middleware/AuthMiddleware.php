<?php
namespace App\Middleware;

use App\Core\Auth;
use RuntimeException;
use Throwable;

class AuthMiddleware
{
    public function handle(): array
    {
        try {
            $user = Auth::user();
        } catch (Throwable $e) {
            $code = (int) $e->getCode();

            throw new RuntimeException(
                $e->getMessage(),
                $code >= 400 && $code <= 599 ? $code : 401,
                $e
            );
        }

        if (
            !is_array($user) ||
            empty($user['account_type'])
        ) {
            throw new RuntimeException(
                'Unauthenticated. Please login first.',
                401
            );
        }

        return $user;
    }
}
