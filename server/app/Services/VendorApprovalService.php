<?php

namespace App\Services;

use App\Core\AccountStatus;
use App\Core\ApiException;
use App\Core\Database;
use PDO;
use Throwable;

/**
 * Admin side of vendor sign-up: list, approve, reject.
 * Who decided, when and why is kept in audit_logs (entity_type "vendor").
 */
class VendorApprovalService
{
    public const MIGRATION = '2026_12_22_01_registration.up.sql';

    private const STATUSES = ['pending', 'active', 'rejected', 'suspended', 'deleted'];

    public function list(string $status, int $page, int $perPage): array
    {
        if ($status !== 'all' && !in_array($status, self::STATUSES, true)) {
            throw new ApiException('STATUS_INVALID', 'حالة غير صالحة', 'Unknown status', 422);
        }

        $page = min(max($page, 1), 1_000_000);
        $perPage = min(max($perPage, 1), 100);
        $db = Database::connection();
        $where = "a.account_type = 'vendor'" . ($status === 'all' ? '' : ' AND a.status = ?');
        $bind = $status === 'all' ? [] : [$status];

        $count = $db->prepare("SELECT COUNT(*) FROM auth_accounts a WHERE {$where}");
        $count->execute($bind);

        $offset = ($page - 1) * $perPage;
        $stmt = $db->prepare(
            "SELECT v.Vendors_com_id AS vendor_id, a.username, a.status, a.created_at,
                    v.Vendors_com_name AS company_name, v.Trade_name AS trade_name,
                    v.com_owner_name AS owner_name, v.email, v.phone,
                    v.activity_type_id, t.activity_type_AR, t.activity_type_EN,
                    v.establishment_year, v.Number_employees AS employees, v.capital,
                    v.About_company AS about
               FROM auth_accounts a
               JOIN shop_vendors_com v ON v.Vendors_com_id = a.vendor_id
               LEFT JOIN activity_type t ON t.activity_type_id = v.activity_type_id
              WHERE {$where}
              ORDER BY a.created_at DESC, a.auth_id DESC
              LIMIT {$perPage} OFFSET {$offset}"
        );
        $stmt->execute($bind);
        $vendors = $stmt->fetchAll(PDO::FETCH_ASSOC);

        foreach ($vendors as &$vendor) {
            $vendor['last_decision'] = $this->lastDecision((int) $vendor['vendor_id']);
        }

        return [
            'vendors' => $vendors,
            'page' => $page,
            'per_page' => $perPage,
            'total' => (int) $count->fetchColumn(),
        ];
    }

    public function approve(array $admin, int $vendorId): array
    {
        return $this->decide($admin, $vendorId, AccountStatus::ACTIVE, null);
    }

    public function reject(array $admin, int $vendorId, string $reason): array
    {
        $reason = trim($reason);

        if (mb_strlen($reason) < 3 || mb_strlen($reason) > 500) {
            throw RegistrationValidator::fieldError(
                'reason',
                'REASON_INVALID',
                'اكتب سبب الرفض (من 3 إلى 500 حرف)',
                'Give a reason for the rejection (3 to 500 characters)'
            );
        }

        return $this->decide($admin, $vendorId, AccountStatus::REJECTED, $reason);
    }

    public function lastDecision(int $vendorId): ?array
    {
        $stmt = Database::connection()->prepare(
            "SELECT l.action, l.new_values, l.created_at, l.user_id, u.username
               FROM audit_logs l
               LEFT JOIN users u ON u.users_id = l.user_id
              WHERE l.entity_type = 'vendor' AND l.entity_id = ? AND l.action IN ('approve', 'reject')
              ORDER BY l.id DESC LIMIT 1"
        );
        $stmt->execute([$vendorId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        return $row ? [
            'decision' => $row['action'],
            'reason' => json_decode((string) $row['new_values'], true)['reason'] ?? null,
            'decided_by' => $row['username'],
            'decided_by_user_id' => $row['user_id'] === null ? null : (int) $row['user_id'],
            'decided_at' => $row['created_at'],
        ] : null;
    }

    private function decide(array $admin, int $vendorId, string $newStatus, ?string $reason): array
    {
        $approve = $newStatus === AccountStatus::ACTIVE;
        $db = Database::connection();

        if (!$approve) {
            $type = $db->query(
                "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'auth_accounts' AND COLUMN_NAME = 'status'"
            )->fetchColumn();

            if (!str_contains((string) $type, "'rejected'")) {
                throw ApiException::migrationMissing(self::MIGRATION);
            }
        }

        try {
            $db->beginTransaction();

            $stmt = $db->prepare(
                "SELECT auth_id, status FROM auth_accounts
                  WHERE account_type = 'vendor' AND vendor_id = ? FOR UPDATE"
            );
            $stmt->execute([$vendorId]);
            $account = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$account) {
                throw new ApiException('VENDOR_NOT_FOUND', 'البائع غير موجود', 'Vendor not found', 404);
            }

            // A rejected vendor can still be approved later. Active, suspended
            // and deleted accounts are not part of this decision.
            $from = $approve ? [AccountStatus::PENDING, AccountStatus::REJECTED] : [AccountStatus::PENDING];

            if (!in_array($account['status'], $from, true)) {
                throw new ApiException(
                    'STATUS_CONFLICT',
                    'لا يمكن تنفيذ هذا الإجراء على حساب بهذه الحالة',
                    "This vendor's status is \"{$account['status']}\", so this decision is not possible",
                    409
                );
            }

            $db->prepare('UPDATE auth_accounts SET status = ? WHERE auth_id = ?')
                ->execute([$newStatus, $account['auth_id']]);

            $db->prepare(
                "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
                 VALUES (?, ?, 'vendor', ?, ?, ?, ?, ?)"
            )->execute([
                (int) $admin['user_id'],
                $approve ? 'approve' : 'reject',
                $vendorId,
                json_encode(['status' => $account['status']]),
                json_encode(['status' => $newStatus, 'reason' => $reason], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE),
                $_SERVER['REMOTE_ADDR'] ?? null,
                $_SERVER['HTTP_USER_AGENT'] ?? null,
            ]);
            $decisionId = (int) $db->lastInsertId();

            (new NotificationService())->create([
                'recipient_type' => 'VENDOR',
                'recipient_id' => $vendorId,
                'notification_type' => $approve ? 'VENDOR_APPROVED' : 'VENDOR_REJECTED',
                'title' => $approve ? 'تمت الموافقة على حسابك' : 'لم تتم الموافقة على حسابك',
                'message' => $approve
                    ? 'تمت الموافقة على حساب البائع. يمكنك الآن استئجار محل وبدء البيع.'
                    : 'لم تتم الموافقة على حساب البائع. السبب: ' . $reason,
                'related_type' => 'VENDOR',
                'related_id' => $vendorId,
                'event_key' => 'VENDOR_DECISION_' . $decisionId,
            ]);

            $db->commit();
        } catch (Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }

        return ['vendor_id' => $vendorId, 'status' => $newStatus, 'reason' => $reason];
    }
}
