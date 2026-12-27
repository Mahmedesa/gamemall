<?php

namespace App\Services;

use App\Core\Database;
use PDO;
use RuntimeException;

/**
 * A payment result from Paymob, for an order, a rental or an advert.
 *
 * Paymob knows one notification address, so every address of ours comes here.
 * The signature does not cover our own reference, so the message only says
 * which transaction to look at: what was paid, how much and for what comes from
 * Paymob's own answer. Anything unknown or different throws, and changes nothing.
 * A repeated notification finds the payment applied already.
 *
 * Real money that cannot open anything any more (paid twice, order cancelled, rental
 * ended, store taken) is kept in audit_logs and told to the admins, for a refund.
 */
class PaymobNotificationService
{
    private const ATTEMPTS = [
        'advert' => 'SELECT p.amount, c.currency_abbre, c.currency_abbrev
            FROM store_advertisement_payment_attempts a
            JOIN store_advertisement_payments p ON p.ad_payment_id = a.ad_payment_id
            JOIN currency c ON c.currency_type_id = p.currency_type_id
            WHERE a.transaction_reference = ? AND a.gateway_name = \'paymob\'
            LIMIT 2',
        'rent' => 'SELECT p.amount, c.currency_abbre, c.currency_abbrev
            FROM vendor_store_rent_payment_attempts a
            JOIN vendor_store_rent_payments p ON p.rent_payment_id = a.rent_payment_id
            JOIN currency c ON c.currency_type_id = p.currency_type_id
            WHERE a.transaction_reference = ? AND a.gateway_name = \'paymob\'
            LIMIT 2',
    ];

    /** @return string what was done, for Paymob's log */
    public function handle(array $payload, string $hmac): string
    {
        // saved cards and other events have nothing for us
        if (!in_array($payload['type'] ?? '', ['', 'TRANSACTION'], true)) {
            return 'Ignored';
        }

        $message = $payload['obj'] ?? null;
        if (!is_array($message)) {
            throw new RuntimeException('Invalid payload', 422);
        }

        $paymob = new PaymobService();
        if (!$paymob->verifyHmac($message, $hmac)) {
            throw new RuntimeException('Invalid signature', 401);
        }

        $transactionId = trim((string) ($message['id'] ?? ''));
        $orderId = self::orderId($message);
        if (!ctype_digit($transactionId) || !ctype_digit($orderId)) {
            throw new RuntimeException('Invalid transaction or order ID', 422);
        }

        $transaction = $paymob->getTransaction((int) $transactionId);
        $this->assertSame($message, $transaction, $paymob->getIntegrationId());

        $success = self::flag($transaction, 'success');
        $pending = self::flag($transaction, 'pending');
        $returned = self::flag($transaction, 'is_refunded') || self::flag($transaction, 'is_voided');
        $error = array_key_exists('error_occured', $transaction) && self::flag($transaction, 'error_occured');
        if ($success && ($pending || $error || $returned)) {
            throw new RuntimeException('Transaction is contradictory, refunded or voided', 409);
        }

        $reference = trim((string) ($transaction['order']['merchant_order_id'] ?? $transaction['merchant_order_id'] ?? ''));

        foreach (self::ATTEMPTS as $kind => $sql) {
            $attempt = $this->attempt($sql, $reference);
            if ($attempt === null) {
                continue;
            }

            $this->assertAmount($transaction, $attempt);
            if ($pending) {
                return 'Still pending';
            }

            $rentals = new RentalService();
            $apply = fn () => match (true) {
                $kind === 'rent' && $success => $rentals->markRentPaymentAsPaidByOrderId($reference, $transactionId),
                $kind === 'rent' => $rentals->markRentPaymentAsFailedByOrderId($reference, $transactionId),
                $success => $rentals->markAdvertisementPaymentAsPaidByOrderId($reference, $transactionId),
                default => $rentals->markAdvertisementPaymentAsFailedByOrderId($reference, $transactionId),
            };

            return $this->applyOrKeep($kind, $transaction, $reference, $success, function () use ($apply) {
                if (!$apply()) {
                    throw new RuntimeException('Payment could not be recorded', 500);
                }
            });
        }

        // orders are found by Paymob's own order number, which is signed
        $done = $this->applyOrKeep('order', $transaction, $reference, $success, function () use ($transaction, $orderId, $transactionId) {
            (new PaymentService())->applyOrderTransaction($transaction, $orderId, $transactionId);
        });

        return $pending ? 'Still pending' : $done;
    }

    /** 409 from the services: the payment is ours and correct, but what it was for cannot be opened. */
    private function applyOrKeep(string $kind, array $transaction, string $reference, bool $success, callable $apply): string
    {
        try {
            $apply();
        } catch (RuntimeException $e) {
            if (!$success || $e->getCode() !== 409) {
                throw $e;
            }
            $this->keepForReview($kind, $transaction, $reference, $e->getMessage());

            return 'Kept for review';
        }

        return 'Processed';
    }

    private function keepForReview(string $kind, array $transaction, string $reference, string $reason): void
    {
        $id = (int) $transaction['id'];
        $db = Database::connection();
        $lock = 'xcity_paymob_review_' . $id; // the same result can come to both addresses at once
        $stmt = $db->prepare('SELECT GET_LOCK(?, 10)');
        $stmt->execute([$lock]);
        if ((int) $stmt->fetchColumn() !== 1) {
            throw new RuntimeException('Payment review is busy', 500); // Paymob sends it again
        }

        try {
            $stmt = $db->prepare("SELECT 1 FROM audit_logs WHERE action = 'payment_review' AND entity_type = 'paymob_transaction' AND entity_id = ? LIMIT 1");
            $stmt->execute([$id]);
            if ($stmt->fetchColumn()) {
                return;
            }

            $amount = number_format((int) $transaction['amount_cents'] / 100, 2);
            $currency = strtoupper((string) $transaction['currency']);

            $db->beginTransaction();
            $db->prepare("INSERT INTO audit_logs (action, entity_type, entity_id, new_values) VALUES ('payment_review', 'paymob_transaction', ?, ?)")
                ->execute([$id, json_encode(compact('kind', 'reference', 'amount', 'currency', 'reason'))]);

            // the same people who approve rentals (VendorApproverMiddleware)
            $roles = (require __DIR__ . '/../../config/AdminRoles.php')['vendor_approval'];
            $stmt = $db->prepare("SELECT u.users_id FROM users u JOIN roles r ON r.roles_id = u.roles_id
                WHERE u.status = 'active' AND u.login_enabled = 1 AND LOWER(TRIM(r.roles_name_EN)) IN (" . implode(',', array_fill(0, count($roles), '?')) . ')');
            $stmt->execute($roles);
            $admins = $stmt->fetchAll(PDO::FETCH_COLUMN);
            $notifications = new NotificationService();
            foreach ($admins as $admin) {
                $notifications->create([
                    'recipient_type' => 'ADMIN',
                    'recipient_id' => (int) $admin,
                    'notification_type' => 'PAYMENT_REVIEW',
                    'title' => 'دفعة تحتاج إلى مراجعة',
                    'message' => "تم دفع {$amount} {$currency} (عملية Paymob رقم {$id}، المرجع {$reference}) ولم يُفتح أي شيء مقابلها. راجعها، فقد يلزم رد المبلغ.",
                    'related_type' => 'PAYMENT',
                    'related_id' => $id,
                    'event_key' => "PAYMENT_REVIEW_{$id}_ADMIN_{$admin}",
                ]);
            }
            $db->commit();
            error_log("Paymob: REFUND CHECK transaction {$id}, {$kind} {$reference}, {$amount} {$currency}: {$reason}");
        } catch (\Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        } finally {
            $db->prepare('SELECT RELEASE_LOCK(?)')->execute([$lock]);
        }
    }

    private function attempt(string $sql, string $reference): ?array
    {
        if ($reference === '') {
            return null;
        }

        $stmt = Database::connection()->prepare($sql);
        $stmt->execute([$reference]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        if (count($rows) > 1) {
            throw new RuntimeException('Payment reference is not unique', 409);
        }

        return $rows[0] ?? null;
    }

    /** The signed message and Paymob's answer must be about the same payment, on our integration. */
    private function assertSame(array $message, array $transaction, int $integrationId): void
    {
        $facts = fn (array $t) => [
            trim((string) ($t['id'] ?? '')),
            self::orderId($t),
            (int) ($t['integration_id'] ?? 0),
            (int) ($t['amount_cents'] ?? 0),
            strtoupper(trim((string) ($t['currency'] ?? ''))),
        ];

        if ($facts($message) !== $facts($transaction) || $facts($transaction)[2] !== $integrationId) {
            throw new RuntimeException('Transaction does not match Paymob\'s record', 409);
        }
    }

    private function assertAmount(array $transaction, array $attempt): void
    {
        $cents = (int) round((float) $attempt['amount'] * 100);
        $currency = strtoupper(trim((string) ($attempt['currency_abbre'] ?: $attempt['currency_abbrev'])));

        if (
            $cents <= 0 ||
            (int) $transaction['amount_cents'] !== $cents ||
            strtoupper(trim((string) $transaction['currency'])) !== $currency
        ) {
            throw new RuntimeException('Amount or currency does not match the payment', 409);
        }
    }

    private static function orderId(array $transaction): string
    {
        $order = $transaction['order'] ?? null;

        return trim((string) (is_array($order) ? ($order['id'] ?? '') : ($order ?? $transaction['order_id'] ?? '')));
    }

    /** A missing or unclear value must not count as "failed". */
    private static function flag(array $transaction, string $name): bool
    {
        $value = filter_var($transaction[$name] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($value === null || ($transaction[$name] ?? '') === '') {
            throw new RuntimeException("Unclear value in Paymob's record: {$name}", 409);
        }

        return $value;
    }
}
