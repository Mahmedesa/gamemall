<?php

require_once __DIR__ . '/vendor/autoload.php';

// Load project environment variables
$dotenv = Dotenv\Dotenv::createImmutable(__DIR__);
$dotenv->load();

use App\Services\PaymobService;

try {
    $paymob = new PaymobService();

    $transaction = $paymob->getTransaction(583653934);

    echo PHP_EOL . "PAYMOB TRANSACTION RESULT" . PHP_EOL;
    echo "=========================" . PHP_EOL;

    print_r([
        'id' => $transaction['id'] ?? null,
        'integration_id' => $transaction['integration_id'] ?? null,
        'amount_cents' => $transaction['amount_cents'] ?? null,
        'currency' => $transaction['currency'] ?? null,
        'success' => $transaction['success'] ?? null,
        'pending' => $transaction['pending'] ?? null,
        'order_id' => $transaction['order']['id'] ?? null,
        'merchant_order_id' =>
            $transaction['order']['merchant_order_id'] ?? null,
    ]);

} catch (Throwable $e) {
    echo PHP_EOL . 'ERROR: ' . $e->getMessage() . PHP_EOL;
}