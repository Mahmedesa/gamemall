

<?php

require_once __DIR__ . '/vendor/autoload.php';

use App\Services\PaymobService;

$dotenv = Dotenv\Dotenv::createMutable(__DIR__);
$dotenv->load();

try {
    $paymob = new PaymobService();

    $transaction = $paymob->getTransaction(583653934);

echo '<pre>';
print_r($transaction);
echo '</pre>';

//    echo '<pre>';
// print_r([
//     'response_keys' => array_keys($order),
//     'order' => $order,
//     'transactions_exists' => array_key_exists('transactions', $order),
//     'transactions_type' => gettype($order['transactions'] ?? null),
// ]);
// echo '</pre>';

} catch (Throwable $e) {
    echo 'ERROR: ' . $e->getMessage();
}
