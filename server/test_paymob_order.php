
<?php

require_once __DIR__ . '/vendor/autoload.php';

use App\Services\PaymobService;

try {
    // Load environment variables
    $dotenv = Dotenv\Dotenv::createMutable(__DIR__);
    $dotenv->load();

    // Create Paymob service
    $paymob = new PaymobService();

    // Retrieve order details
    $result = $paymob->getOrderById('670924363');

    echo "<pre>";
    print_r($result);
    echo "</pre>";

} catch (Throwable $e) {
    echo "ERROR: " . $e->getMessage();
}
