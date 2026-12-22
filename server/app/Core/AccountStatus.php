<?php

namespace App\Core;

/**
 * One place for what each auth_accounts.status may do.
 *
 * active            everything
 * pending, rejected vendors only: may sign in and read, but not write
 * anything else     refused
 */
class AccountStatus
{
    public const ACTIVE = 'active';
    public const PENDING = 'pending';
    public const REJECTED = 'rejected';

    public static function canSignIn(array $account): bool
    {
        $status = $account['status'] ?? null;

        return $status === self::ACTIVE || (
            ($account['account_type'] ?? null) === 'vendor' &&
            in_array($status, [self::PENDING, self::REJECTED], true)
        );
    }

    /**
     * Stops a vendor who is not approved from changing anything.
     */
    public static function assertApproved(array $account): void
    {
        if (
            ($account['account_type'] ?? null) !== 'vendor' ||
            ($account['status'] ?? null) === self::ACTIVE
        ) {
            return;
        }

        if ($account['status'] === self::REJECTED) {
            throw new ApiException(
                'VENDOR_REJECTED',
                'تم رفض حساب البائع. لا يمكنك تنفيذ هذا الإجراء.',
                'Your vendor account was not approved, so you cannot do this.',
                403
            );
        }

        throw new ApiException(
            'VENDOR_PENDING',
            'حسابك في انتظار موافقة الإدارة. لا يمكنك تنفيذ هذا الإجراء قبل الموافقة.',
            'Your account is waiting for admin approval. You cannot do this until it is approved.',
            403
        );
    }
}
