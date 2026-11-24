<?php

namespace App\Middleware;

use App\Core\Auth;
use RuntimeException;
use Throwable;

class RoleMiddleware
{
    public function handle(string|array $roles): array
    {
        if (is_string($roles)) {
            $roles = [$roles];
        }

        try {
            $user = Auth::user();
        } catch (Throwable $e) {
            throw new RuntimeException(
                'Unauthenticated. Please login first.',
                401,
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

        if (!in_array($user['account_type'], $roles, true)) {
            throw new RuntimeException(
                'You do not have permission to access this resource',
                403
            );
        }

        return $user;
    }
}
