<?php

namespace App\Middleware;

use App\Core\ApiException;
use App\Core\Auth;
use App\Core\Database;

/**
 * Only active "user" accounts whose role is listed in config/AdminRoles.php.
 * The role is read from the database on every request.
 */
class VendorApproverMiddleware
{
    public function handle(): array
    {
        $user = Auth::user();
        $allowed = (require __DIR__ . '/../../config/AdminRoles.php')['vendor_approval'];

        if ($user['account_type'] === 'user' && !empty($user['user_id'])) {
            $stmt = Database::connection()->prepare(
                "SELECT r.roles_name_EN
                   FROM users u
                   JOIN roles r ON r.roles_id = u.roles_id
                  WHERE u.users_id = ? AND u.status = 'active' AND u.login_enabled = 1"
            );
            $stmt->execute([(int) $user['user_id']]);
            $role = $stmt->fetchColumn();

            if ($role !== false && in_array(strtolower(trim((string) $role)), $allowed, true)) {
                return $user;
            }
        }

        throw new ApiException(
            'ADMIN_ONLY',
            'هذا الإجراء متاح لمديري النظام فقط.',
            'Only administrators can do this.',
            403
        );
    }
}
