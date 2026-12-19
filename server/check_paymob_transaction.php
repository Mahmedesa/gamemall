
<?php

require_once __DIR__ . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(__DIR__);
$dotenv->load();

use App\Services\PaymobService;

try {
    $paymob = new PaymobService();

    // الاستعلام عن العملية المطلوبة فقط
    $transaction = $paymob->getTransaction(583653934);

    // عرض البيانات المهمة فقط
    $result = [
        'id' => $transaction['id'] ?? null,
        'success' => $transaction['success'] ?? null,
        'pending' => $transaction['pending'] ?? null,
        'amount_cents' => $transaction['amount_cents'] ?? null,
        'currency' => $transaction['currency'] ?? null,
        'is_standalone_payment' => $transaction['is_standalone_payment'] ?? null,
        'is_auth' => $transaction['is_auth'] ?? null,
        'is_capture' => $transaction['is_capture'] ?? null,
        'captured_amount' => $transaction['captured_amount'] ?? null,
        'is_refunded' => $transaction['is_refunded'] ?? null,
        'is_voided' => $transaction['is_voided'] ?? null,
        'order_id' => $transaction['order']['id'] ?? null,
        'integration_id' => $transaction['integration_id'] ?? null,
    ];

    echo json_encode(
        $result,
        JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE
    );

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
