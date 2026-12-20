
<?php

require __DIR__ . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(__DIR__);
$dotenv->safeLoad();

$paymob = new \App\Services\PaymobService();

$transaction = $paymob->getTransaction(596305417);

$result = [
    'id' => $transaction['id'] ?? null,
    'success' => $transaction['success'] ?? null,
    'pending' => $transaction['pending'] ?? null,
    'is_auth' => $transaction['is_auth'] ?? null,
    'is_capture' => $transaction['is_capture'] ?? null,
    'is_refunded' => $transaction['is_refunded'] ?? null,
    'is_voided' => $transaction['is_voided'] ?? null,
    'amount_cents' => $transaction['amount_cents'] ?? null,
    'currency' => $transaction['currency'] ?? null,
    'integration_id' => $transaction['integration_id'] ?? null,
    'order_id' => $transaction['order']['id'] ?? null,
    'merchant_order_id' => $transaction['order']['merchant_order_id'] ?? null,
];

echo json_encode($result, JSON_PRETTY_PRINT);
