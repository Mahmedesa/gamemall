
<?php

require_once __DIR__ . '/vendor/autoload.php';

use Dotenv\Dotenv;
use App\Core\Database;
use App\Services\PaymobService;
use App\Services\RentalService;

Dotenv::createImmutable(__DIR__)->safeLoad();

try {
    $orderId = '665174479';
    $transactionId = '583653934';

    // 1) التأكد من حالة السجلات الحالية في قاعدة البيانات
    $pdo = Database::connection();

    $stmt = $pdo->prepare("
        SELECT
            a.attempt_id,
            a.rent_payment_id,
            a.payment_status AS attempt_status,
            a.gateway_name,
            a.gateway_intention_id,
            a.transaction_reference,
            p.payment_status AS rent_payment_status,
            p.amount,
            p.currency_type_id,
            p.rental_id,
r.store_id,
r.Vendors_com_id,
            r.rental_status,
            r.assignment_id,
            s.store_status
        FROM vendor_store_rent_payment_attempts a
        INNER JOIN vendor_store_rent_payments p
            ON p.rent_payment_id = a.rent_payment_id
        INNER JOIN vendor_store_rentals r
            ON r.rental_id = p.rental_id
        INNER JOIN shop_vendors_stores s
            ON s.store_id = r.store_id
        WHERE a.attempt_id = 1
          AND a.transaction_reference = ?
          AND a.gateway_name = 'paymob'
        LIMIT 1
    ");

    $stmt->execute([$orderId]);
    $record = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$record) {
        throw new RuntimeException('Payment attempt not found.');
    }

    if (
        $record['attempt_status'] !== 'PENDING' ||
        $record['rent_payment_status'] !== 'UNPAID' ||
        $record['rental_status'] !== 'APPROVED' ||
        $record['store_status'] !== 'AVAILABLE' ||
        $record['assignment_id'] !== null ||
        (int) $record['currency_type_id'] !== 2 ||
        (float) $record['amount'] !== 8500.00 ||
        $record['gateway_intention_id'] !==
            'pi_test_ff63fd4f19f442bb9051acda2cf217d6'
    ) {
        throw new RuntimeException(
            'Database state does not match the expected payment.'
        );
    }

    // 2) التحقق من العملية مباشرة من Paymob
    $paymob = new PaymobService();
    $transaction = $paymob->getTransaction((int) $transactionId);

   
if (
    ($transaction['success'] ?? false) !== true ||
    ($transaction['pending'] ?? true) !== false ||
    (int) ($transaction['amount_cents'] ?? 0) !== 850000 ||
    ($transaction['currency'] ?? '') !== 'EGP' ||
    (int) ($transaction['integration_id'] ?? 0) !==
        (int) $paymob->getIntegrationId() ||
    ($transaction['is_refunded'] ?? true) !== false ||
    ($transaction['is_voided'] ?? true) !== false
) {
    throw new RuntimeException(
        'Paymob transaction verification failed.'
    );
}

// تأكيد ربط رقم الطلب بمحاولة الدفع في قاعدة البيانات
if (
    $record['transaction_reference'] !== $orderId ||
    $record['gateway_name'] !== 'paymob' ||
    $record['gateway_intention_id'] !==
        'pi_test_ff63fd4f19f442bb9051acda2cf217d6'
) {
    throw new RuntimeException(
        'Paymob transaction does not match the rental payment attempt.'
    );
}
if (
    (int) $record['rental_id'] !== 3 ||
    (int) $record['store_id'] !== 16 ||
    (int) $record['Vendors_com_id'] !== 1
) {
    throw new RuntimeException(
        'Rental, store, or vendor ownership mismatch.'
    );
}

$checkTransaction = $pdo->prepare("
    SELECT attempt_id
    FROM vendor_store_rent_payment_attempts
    WHERE gateway_name = 'paymob'
      AND gateway_transaction_id = ?
      AND attempt_id != ?
    LIMIT 1
");

$checkTransaction->execute([
    $transactionId,
    $record['attempt_id']
]);

if ($checkTransaction->fetch(PDO::FETCH_ASSOC)) {
    throw new RuntimeException(
        'Paymob transaction is already linked to another payment attempt.'
    );
}

    // 3) تحديث السجلات من خلال منطق RentalService
    $rentalService = new RentalService();

    $result = $rentalService->markRentPaymentAsPaidByOrderId(
        $orderId,
        $transactionId
    );

    if (!$result) {
        throw new RuntimeException('Rental payment reconciliation failed.');
    }

    echo "SUCCESS: Rent payment reconciled successfully.\n";

} catch (Throwable $e) {
    echo "ERROR: " . $e->getMessage() . "\n";
    exit(1);
}
