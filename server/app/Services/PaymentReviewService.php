<?php

namespace App\Services;

use App\Core\ApiException;
use App\Core\Database;
use PDO;

/**
 * Payments that were taken but opened nothing, for the admins. Reading only: they are
 * written by PaymobNotificationService (audit_logs, action "payment_review") and
 * refunded in Paymob.
 */
class PaymentReviewService
{
    private const KINDS = ['order', 'rent', 'advert'];

    private const REASONS = [
        'paid_twice' => ['دُفع مرتين: كان مدفوعًا بالفعل.', 'Paid twice: it was already paid.'],
        'order_cancelled' => ['أُلغي الطلب قبل وصول الدفعة.', 'The order was cancelled before the payment came in.'],
        'rental_ended' => ['انتهى الإيجار أو أُلغي قبل وصول الدفعة.', 'The rental had ended or was cancelled before the payment came in.'],
        'unit_taken' => ['المحل مؤجر لبائع آخر.', 'The store is rented to another vendor.'],
        'other' => ['وصلت الدفعة، لكن لم يعد من الممكن فتح ما دُفعت من أجله.', 'The payment came in, but what it was for could no longer be opened.'],
    ];

    /** The technical reason, as the payment services give it. */
    private const CODES = [
        'Another transaction has already paid this order' => 'paid_twice',
        'Another payment has already completed this order' => 'paid_twice',
        'Transaction ID does not match the successful payment attempt' => 'paid_twice',
        'This rent period has already been paid by another attempt' => 'paid_twice',
        'Another payment attempt has already paid this rent period' => 'paid_twice',
        'Another transaction has already paid this advertisement' => 'paid_twice',
        'Advertisement invoice has already been paid by another attempt' => 'paid_twice',
        'Another attempt has already paid this advertisement invoice' => 'paid_twice',
        'The order was cancelled before it was paid' => 'order_cancelled',
        'Rental is not eligible for this payment confirmation' => 'rental_ended',
        'The rental of this advertisement is not active' => 'rental_ended',
        'Store is already assigned to another vendor' => 'unit_taken',
    ];

    /** Who paid, and for which store, by our reference. */
    private const PAYERS = [
        'order' => "SELECT o.order_code reference, TRIM(CONCAT_WS(' ', c.first_name, c.last_name)) payer, s.shop_name store
            FROM shop_stores_orders o
            LEFT JOIN shop_customer c ON c.cus_id = o.customer_id
            LEFT JOIN shop_vendors_stores s ON s.store_id = o.store_id
            WHERE o.order_code IN (%s)",
        'rent' => 'SELECT a.transaction_reference reference, v.Vendors_com_name payer, s.shop_name store
            FROM vendor_store_rent_payment_attempts a
            JOIN vendor_store_rent_payments p ON p.rent_payment_id = a.rent_payment_id
            JOIN vendor_store_rentals r ON r.rental_id = p.rental_id
            LEFT JOIN shop_vendors_com v ON v.Vendors_com_id = r.Vendors_com_id
            LEFT JOIN shop_vendors_stores s ON s.store_id = r.store_id
            WHERE a.transaction_reference IN (%s)',
        'advert' => 'SELECT a.transaction_reference reference, v.Vendors_com_name payer, s.shop_name store
            FROM store_advertisement_payment_attempts a
            JOIN store_advertisement_payments p ON p.ad_payment_id = a.ad_payment_id
            JOIN store_advertisement_subscriptions u ON u.subscription_id = p.subscription_id
            JOIN vendor_store_rentals r ON r.rental_id = u.rental_id
            LEFT JOIN shop_vendors_com v ON v.Vendors_com_id = r.Vendors_com_id
            LEFT JOIN shop_vendors_stores s ON s.store_id = r.store_id
            WHERE a.transaction_reference IN (%s)',
    ];

    public function list(string $kind, int $page, int $perPage): array
    {
        if ($kind !== 'all' && !in_array($kind, self::KINDS, true)) {
            throw new ApiException('KIND_INVALID', 'نوع غير صالح', 'Unknown type', 422);
        }

        $page = min(max($page, 1), 1_000_000);
        $perPage = min(max($perPage, 1), 100);
        $offset = ($page - 1) * $perPage;
        $db = Database::connection();
        $where = "action = 'payment_review' AND entity_type = 'paymob_transaction'"
            . ($kind === 'all' ? '' : " AND JSON_UNQUOTE(JSON_EXTRACT(new_values, '$.kind')) = ?");
        $bind = $kind === 'all' ? [] : [$kind];

        $count = $db->prepare("SELECT COUNT(*) FROM audit_logs WHERE {$where}");
        $count->execute($bind);
        $stmt = $db->prepare("SELECT id, entity_id, new_values, created_at FROM audit_logs WHERE {$where} ORDER BY id DESC LIMIT {$perPage} OFFSET {$offset}");
        $stmt->execute($bind);

        $payments = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $saved = json_decode((string) $row['new_values'], true) ?: [];
            $code = self::CODES[$saved['reason'] ?? ''] ?? 'other';
            // named one by one: nothing else that may be saved goes out
            $payments[] = [
                'id' => (int) $row['id'],
                'kind' => $saved['kind'] ?? null,
                'reason_code' => $code,
                'reason_AR' => self::REASONS[$code][0],
                'reason_EN' => self::REASONS[$code][1],
                'amount' => $saved['amount'] ?? null,
                'currency' => $saved['currency'] ?? null,
                'reference' => $saved['reference'] ?? null,
                'paymob_transaction_id' => (string) $row['entity_id'],
                'payer' => null,
                'store' => null,
                'created_at' => $row['created_at'],
            ];
        }

        return [
            'payments' => $this->withPayers($payments),
            'page' => $page,
            'per_page' => $perPage,
            'total' => (int) $count->fetchColumn(),
        ];
    }

    private function withPayers(array $payments): array
    {
        foreach (self::PAYERS as $kind => $sql) {
            $references = array_values(array_unique(array_filter(array_map(
                fn (array $p) => $p['kind'] === $kind ? $p['reference'] : null,
                $payments
            ))));
            if ($references === []) {
                continue;
            }

            $stmt = Database::connection()->prepare(sprintf($sql, implode(',', array_fill(0, count($references), '?'))));
            $stmt->execute($references);
            $found = array_column($stmt->fetchAll(PDO::FETCH_ASSOC), null, 'reference');

            foreach ($payments as &$payment) {
                if ($payment['kind'] === $kind && isset($found[$payment['reference']])) {
                    $payment['payer'] = $found[$payment['reference']]['payer'] ?: null;
                    $payment['store'] = $found[$payment['reference']]['store'] ?: null;
                }
            }
            unset($payment);
        }

        return $payments;
    }
}
