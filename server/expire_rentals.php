
<?php

require_once __DIR__ . '/vendor/autoload.php';

use App\Services\RentalService;

$logDirectory = __DIR__ . '/logs';
$logFile = $logDirectory . '/rental_expiration.log';

if (!is_dir($logDirectory)) {
    mkdir($logDirectory, 0775, true);
}

function writeLog(string $message): void
{
    global $logFile;

    $line = '[' . date('Y-m-d H:i:s') . '] ' . $message . PHP_EOL;

    file_put_contents($logFile, $line, FILE_APPEND | LOCK_EX);

    echo $line;
}

try {
    $rentalService = new RentalService();

    $expiredCount = $rentalService->expireOverdueRentals();

    writeLog("Expired rentals: {$expiredCount}");

} catch (Throwable $e) {
    writeLog('ERROR: ' . $e->getMessage());
    exit(1);
}
