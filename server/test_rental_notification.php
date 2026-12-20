
<?php

require_once __DIR__ . '/vendor/autoload.php';

use App\Core\Database;
use App\Services\NotificationService;

try {
    $db = Database::connection();

    $stmt = $db->prepare("
       SELECT
    r.rental_id,
    r.Vendors_com_id AS vendor_id,
    r.end_date,
    s.shop_name
        FROM vendor_store_rentals r
        LEFT JOIN shop_vendors_stores s
            ON s.store_id = r.store_id
        WHERE r.rental_id = 3
          AND r.rental_status = 'ACTIVE'
        LIMIT 1
    ");

    $stmt->execute();
    $rental = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$rental) {
        throw new RuntimeException('Rental 3 not found or not active');
    }

    $notificationService = new NotificationService();

    $notificationService->create([
        'recipient_type' => 'VENDOR',
        'recipient_id' => (int) $rental['vendor_id'],
        'notification_type' => 'RENTAL_ENDING_SOON',
        'title' => 'اختبار: اقتراب انتهاء الإيجار',
        'message' => sprintf(
            'هذا إشعار تجريبي للمحل %s. تاريخ انتهاء العقد هو %s.',
            $rental['shop_name'] ?? 'المحل',
            $rental['end_date']
        ),
        'related_type' => 'RENTAL',
        'related_id' => (int) $rental['rental_id'],
        'event_key' => 'TEST_RENTAL_ENDING_SOON_RENTAL_3',
    ]);

    echo "Notification test completed successfully." . PHP_EOL;

} catch (Throwable $e) {
    echo "ERROR: " . $e->getMessage() . PHP_EOL;
    exit(1);
}
