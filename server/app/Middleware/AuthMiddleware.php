<?php
namespace App\Middleware;

use App\Core\AccountStatus;
use App\Core\Auth;
use RuntimeException;
use Throwable;

class AuthMiddleware
{
    /**
     * A vendor whose account is not active may only read. This covers every route
     * with this middleware, also ones added later; pass ALLOW_UNAPPROVED on a
     * route that such a vendor may still write to.
     */
    public const ALLOW_UNAPPROVED = 'allow-unapproved';

    public function handle(string $mode = ''): array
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

        if (
            $mode !== self::ALLOW_UNAPPROVED &&
            !in_array($_SERVER['REQUEST_METHOD'] ?? '', ['GET', 'HEAD'], true)
        ) {
            AccountStatus::assertApproved($user);
        }

        return $user;
    }
}
