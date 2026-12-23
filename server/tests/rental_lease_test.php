<?php

/**
 * When a store lease starts and ends. The Paymob confirmation is simulated: nothing is
 * sent to Paymob and no money moves.
 *
 *   php tests/rental_lease_test.php --dump=path/to/gamemall_final.sql [--mysql=path/to/mysql] [--db-host=localhost --db-port=3306]
 *
 * Creates the scratch database xcity_lease_test and drops it at the end.
 */

use App\Services\RentalService;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const DB = 'xcity_lease_test';

$opt = getopt('', ['dump:', 'mysql::', 'db-host::', 'db-port::']);
$root = dirname(__DIR__);
$dump = $opt['dump'] ?? '';
$mysql = $opt['mysql'] ?? 'mysql';
$host = $opt['db-host'] ?? 'localhost';
$port = $opt['db-port'] ?? '3306';

if (!is_file($dump)) {
    exit("usage: php tests/rental_lease_test.php --dump=<schema dump.sql>\n");
}

foreach (['DB_HOST' => $host, 'DB_PORT' => $port, 'DB_NAME' => DB, 'DB_USER' => 'root', 'DB_PASSWORD' => ''] as $key => $value) {
    putenv("$key=$value");
    $_ENV[$key] = $value;
}
date_default_timezone_set('UTC'); // like the live server
require "$root/vendor/autoload.php";

$passed = 0;
$failed = [];
$check = function (string $name, bool $ok, mixed $got = null) use (&$passed, &$failed): void {
    echo ($ok ? '  ok    ' : '  FAIL  ') . $name . ($ok ? '' : '  got: ' . json_encode($got, JSON_UNESCAPED_UNICODE)) . "\n";
    $ok ? $passed++ : $failed[] = $name;
};

$admin = new PDO("mysql:host=$host;port=$port;charset=utf8mb4", 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
if ($admin->query("SHOW DATABASES LIKE '" . DB . "'")->fetch()) {
    exit('Database ' . DB . " already exists. Drop it first if it is left over from an old run.\n");
}
$admin->exec('CREATE DATABASE ' . DB . ' CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');

try {
    foreach (array_merge([$dump], array_filter(glob("$root/database/migrations/*.up.sql"), fn($f) => str_contains($f, '2026_12_2'))) as $file) {
        $p = proc_open([$mysql, '-uroot', "-h$host", "-P$port", '--default-character-set=utf8mb4', DB], [0 => ['file', $file, 'r'], 1 => STDOUT, 2 => STDERR], $pipes);
        if (proc_close($p) !== 0) {
            throw new RuntimeException("Could not import $file");
        }
    }
    $pdo = new PDO("mysql:host=$host;port=$port;charset=utf8mb4;dbname=" . DB, 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $one = fn(string $sql): array => $pdo->query($sql)->fetch() ?: [];
    $service = new RentalService();

    echo "\nThe date in Cairo\n";
    $check('winter, 00:30 in Cairo is the new day', RentalService::leaseStartDate('2026-12-22 22:30:00') === '2026-12-23');
    $check('winter, 23:30 in Cairo is the same day', RentalService::leaseStartDate('2026-12-22 21:30:00') === '2026-12-22');
    $check('summer time, 00:30 in Cairo is the new day', RentalService::leaseStartDate('2026-07-14 21:30:00') === '2026-07-15');
    $check('new year', RentalService::leaseStartDate('2026-12-31 22:00:00') === '2027-01-01');

    echo "\nRequest, approval, payment\n";
    $vendor = (int) $one('SELECT Vendors_com_id id FROM shop_vendors_com ORDER BY 1 LIMIT 1')['id'];
    $store = (int) $one("SELECT s.store_id id FROM shop_vendors_stores s WHERE s.is_active = 1 AND s.store_status = 'AVAILABLE' AND s.monthly_rent > 0 AND s.rent_currency_type_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM shop_store_vendor_assignments a WHERE a.store_id = s.store_id AND a.assignment_status = 'ACTIVE')
        AND NOT EXISTS (SELECT 1 FROM vendor_store_rentals r WHERE r.store_id = s.store_id) ORDER BY 1 LIMIT 1")['id'];
    $method = (int) $one("SELECT payment_method_id id FROM payment_method WHERE payment_code = 'paymob_card'")['id'];
    // older apps still send dates
    $service->createRental(['vendor_id' => $vendor], ['store_id' => $store, 'payment_method_id' => $method, 'monthly_rent' => 1, 'currency_type_id' => 1, 'start_date' => '2030-01-01', 'end_date' => '2031-01-01']);
    $rental = fn(): array => $one("SELECT * FROM vendor_store_rentals WHERE store_id = $store ORDER BY rental_id DESC LIMIT 1");
    $leases = fn(): int => (int) $one("SELECT COUNT(*) n FROM shop_store_vendor_assignments WHERE store_id = $store AND assignment_status = 'ACTIVE'")['n'];
    $id = (int) $rental()['rental_id'];
    $check('dates from an older app are ignored', $rental()['end_date'] === null && $rental()['start_date'] !== '2030-01-01', $rental());
    $check('a request has no active lease', $rental()['rental_status'] === 'PENDING' && $leases() === 0, $rental());
    $service->approveRental($id);
    $check('approval alone does not start the lease', $rental()['rental_status'] === 'APPROVED' && $rental()['end_date'] === null && $leases() === 0, $rental());

    // pretend the request and approval happened ten days ago
    $pdo->exec("UPDATE vendor_store_rentals SET start_date = DATE_SUB(start_date, INTERVAL 10 DAY) WHERE rental_id = $id");
    $attempt = function (string $ref) use ($pdo, $one, $id, $method): void {
        $payment = (int) $one("SELECT rent_payment_id id FROM vendor_store_rent_payments WHERE rental_id = $id AND payment_status <> 'PAID' ORDER BY 1 LIMIT 1")['id'];
        $pdo->exec("INSERT INTO vendor_store_rent_payment_attempts (rent_payment_id, payment_method_id, payment_status, gateway_name, transaction_reference) VALUES ($payment, $method, 'PENDING', 'paymob', '$ref')");
        $pdo->exec("UPDATE vendor_store_rent_payments SET payment_status = 'PENDING' WHERE rent_payment_id = $payment");
    };
    $attempt('LEASE-1');
    $before = RentalService::leaseStartDate(date('Y-m-d H:i:s'));
    $service->markRentPaymentAsPaidByOrderId('LEASE-1', 'TX-1');
    $after = RentalService::leaseStartDate(date('Y-m-d H:i:s'));
    $first = $rental();
    $check('the lease starts on the payment date', in_array($first['start_date'], [$before, $after], true) && $first['rental_status'] === 'ACTIVE' && $leases() === 1, $first);
    $start = new DateTimeImmutable($first['start_date']);
    $days = (int) $start->diff(new DateTimeImmutable($first['end_date']))->format('%r%a') + 1;
    $check('one payment covers one month', $days >= 28 && $days <= 31, [$first['start_date'], $first['end_date']]);
    $assignment = $one("SELECT start_date <= NOW() AND end_date >= NOW() AS open_now FROM shop_store_vendor_assignments WHERE store_id = $store AND assignment_status = 'ACTIVE'");
    $check('the vendor can use the store at once', (int) $assignment['open_now'] === 1, $assignment);

    echo "\nThe same confirmation again, and the next month\n";
    $pdo->exec("UPDATE vendor_store_rentals SET start_date = DATE_SUB(start_date, INTERVAL 1 DAY) WHERE rental_id = $id"); // any new write would show
    $moved = $rental();
    $service->markRentPaymentAsPaidByOrderId('LEASE-1', 'TX-1');
    $check('a repeated confirmation changes nothing', $rental() === $moved && $leases() === 1, $rental());
    $pdo->exec("UPDATE vendor_store_rentals SET start_date = '{$first['start_date']}' WHERE rental_id = $id");
    $attempt('LEASE-2');
    $service->markRentPaymentAsPaidByOrderId('LEASE-2', 'TX-2');
    $second = $rental();
    $check('renewal keeps the start and adds a month', $second['start_date'] === $first['start_date'] && $second['end_date'] > $first['end_date'], $second);
} catch (Throwable $e) {
    $failed[] = 'stopped early';
    echo "\nSTOPPED: {$e->getMessage()} ({$e->getFile()}:{$e->getLine()})\n";
} finally {
    $admin->exec('DROP DATABASE ' . DB);
}

echo "\n$passed passed, " . count($failed) . " failed\n" . ($failed ? 'Failed: ' . implode('; ', $failed) . "\n" : '');
exit($failed ? 1 : 0);
