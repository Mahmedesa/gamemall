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
            $done = match (true) {
                $kind === 'rent' && $success => $rentals->markRentPaymentAsPaidByOrderId($reference, $transactionId),
                $kind === 'rent' => $rentals->markRentPaymentAsFailedByOrderId($reference, $transactionId),
                $success => $rentals->markAdvertisementPaymentAsPaidByOrderId($reference, $transactionId),
                default => $rentals->markAdvertisementPaymentAsFailedByOrderId($reference, $transactionId),
            };
            if (!$done) {
                throw new RuntimeException('Payment could not be recorded', 500);
            }

            return 'Processed';
        }

        // orders are found by Paymob's own order number, which is signed
        (new PaymentService())->applyOrderTransaction($transaction, $orderId, $transactionId);

        return $pending ? 'Still pending' : 'Processed';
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
