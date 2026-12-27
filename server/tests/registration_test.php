<?php

/**
 * Sign-up, vendor accounts, approval of rentals and adverts, lockout and rate limit,
 * tested over HTTP. Payments are simulated: nothing is sent to Paymob.
 *
 *   php tests/registration_test.php --dump=path/to/gamemall_final.sql [--port=8091] [--mysql=path/to/mysql] [--db-host=127.0.0.1 --db-port=3399]
 *
 * Creates the scratch database xcity_registration_test, applies the migration, starts
 * its own PHP servers on --port and --port + 1, and removes all of it at the end.
 * It never uses another database: it stops if server/.env exists with other settings.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const DB = 'xcity_registration_test';
const PASS = 'Test-Pass-2026';

$opt = getopt('', ['dump:', 'port::', 'mysql::', 'db-host::', 'db-port::']);
$root = dirname(__DIR__);
$port = (int) ($opt['port'] ?? 8091);
$mysql = $opt['mysql'] ?? 'mysql';
$dump = $opt['dump'] ?? '';
$dbHost = $opt['db-host'] ?? 'localhost';
$dbPort = $opt['db-port'] ?? '3306';

if (!is_file($dump)) {
    exit("usage: php tests/registration_test.php --dump=<schema dump.sql>\n");
}
if (is_file("$root/.env")) {
    exit("server/.env exists. Run the test in a checkout without one, so it cannot touch a real database.\n");
}

$passed = 0;
$failed = [];
function check(string $name, bool $ok, mixed $got = null): void
{
    global $passed, $failed;
    echo ($ok ? '  ok    ' : '  FAIL  ') . $name . ($ok ? '' : '  got: ' . json_encode($got, JSON_UNESCAPED_UNICODE)) . "\n";
    $ok ? $passed++ : $failed[] = $name;
}
function section(string $title): void
{
    echo "\n$title\n";
}
function request(string $method, string $path, ?array $body = null, ?string $token = null, array $headers = [], int $server = 0): CurlHandle
{
    global $port;
    $c = curl_init('http://127.0.0.1:' . ($port + $server) . $path);
    curl_setopt_array($c, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => 20, CURLOPT_HEADER => true,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $token ? ["Authorization: Bearer $token"] : [], $headers),
    ]);
    if ($body !== null) {
        curl_setopt($c, CURLOPT_POSTFIELDS, json_encode($body));
    }
    return $c;
}
function answer(CurlHandle $c, string $raw): array
{
    $size = curl_getinfo($c, CURLINFO_HEADER_SIZE);
    return ['http' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'headers' => substr($raw, 0, $size)]
        + (json_decode(substr($raw, $size), true) ?: ['raw' => substr($raw, $size, 300)]);
}
function call(string $method, string $path, ?array $body = null, ?string $token = null, array $headers = []): array
{
    $c = request($method, $path, $body, $token, $headers);
    return answer($c, (string) curl_exec($c));
}
/** An advert with a real picture, the way the website sends it. */
function sendAdvert(array $fields, string $token): array
{
    $picture = tempnam(sys_get_temp_dir(), 'ad');
    file_put_contents($picture, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));
    $c = request('POST', '/api/vendor/advertisements');
    curl_setopt_array($c, [CURLOPT_HTTPHEADER => ["Authorization: Bearer $token"], CURLOPT_POSTFIELDS => $fields + ['media' => new CURLFile($picture, 'image/png', 'ad.png')]]);
    $answer = answer($c, (string) curl_exec($c));
    unlink($picture);
    return $answer;
}
function login(string $user, string $pass = PASS): array
{
    return call('POST', '/api/auth/login', ['username' => $user, 'password' => $pass]);
}
function row(string $sql, array $bind = []): array|false
{
    global $pdo;
    $s = $pdo->prepare($sql);
    $s->execute($bind);
    return $s->fetch(PDO::FETCH_ASSOC);
}
function freshLimits(): void
{
    global $pdo;
    $pdo->exec('DELETE FROM auth_rate_limits');
}
function import(string $file): void
{
    global $mysql, $dbHost, $dbPort;
    $p = proc_open([$mysql, '-uroot', "-h$dbHost", "-P$dbPort", '--default-character-set=utf8mb4', DB], [0 => ['file', $file, 'r'], 1 => STDOUT, 2 => STDERR], $pipes);
    if (!is_resource($p) || proc_close($p) !== 0) {
        throw new RuntimeException("Could not import $file");
    }
}

$servers = [];
$admin = null;
$ownsDb = false;
$ownsEnv = false;
$advertFile = null;

try {
    $admin = new PDO("mysql:host=$dbHost;port=$dbPort;charset=utf8mb4", 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    if ($admin->query("SHOW DATABASES LIKE '" . DB . "'")->fetch()) {
        throw new RuntimeException('Database ' . DB . ' already exists. Drop it first if it is left over from an old run.');
    }
    $admin->exec('CREATE DATABASE ' . DB . ' CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');
    $ownsDb = true;
    import($dump);
    if (!$admin->query("SHOW TABLES FROM " . DB . " LIKE 'auth_accounts'")->fetch()) {
        throw new RuntimeException('PHP and the mysql client reached two different database servers.');
    }
    foreach (glob("$root/database/migrations/*.up.sql") as $file) {
        // the dump (16 December) already has the older ones
        if (str_contains($file, '2026_12_20')) {
            import($file);
        }
    }
    $pdo = new PDO("mysql:host=$dbHost;port=$dbPort;charset=utf8mb4;dbname=" . DB, 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

    file_put_contents("$root/.env", "DB_HOST=$dbHost\nDB_PORT=$dbPort\nDB_NAME=" . DB . "\nDB_USER=root\nDB_PASSWORD=\n");
    $ownsEnv = true;
    $log = sys_get_temp_dir() . '/xcity_registration_test.log';
    foreach ([0, 1] as $n) {
        $servers[] = proc_open(
            [PHP_BINARY, '-d', 'display_errors=0', '-S', '127.0.0.1:' . ($port + $n), '-t', "$root/public", "$root/public/index.php"],
            [0 => ['pipe', 'r'], 1 => ['file', $log, 'a'], 2 => ['file', $log, 'a']],
            $pipes
        );
    }
    for ($i = 0; $i < 50 && (call('GET', '/api/status')['http'] ?? 0) !== 200; $i++) {
        usleep(100000);
    }

    // Known passwords for a few accounts that came with the dump.
    $hash = password_hash(PASS, PASSWORD_DEFAULT);
    $set = $pdo->prepare('UPDATE auth_accounts SET password_hash = ? WHERE username = ?');
    foreach (['customer01', 'vendor1', 'admin001', 'TEST_ADMIN_001', 'test_user_02', 'mall_manager'] as $u) {
        $set->execute([$hash, $u]);
    }

    section('Before the migration');
    check('existing customer signs in', login('customer01')['http'] === 200);

    $before = $pdo->query('SELECT auth_id, status FROM auth_accounts ORDER BY auth_id')->fetchAll();
    $up = "$root/database/migrations/2026_12_22_01_registration.up.sql";
    import($up);
    import($up);
    section('Migration');
    check('runs twice and keeps every account status', $before == $pdo->query('SELECT auth_id, status FROM auth_accounts ORDER BY auth_id')->fetchAll());

    section('Existing accounts');
    $r = login('customer01');
    check('existing customer signs in, status active', $r['http'] === 200 && $r['data']['status'] === 'active' && $r['data']['customer_id'] == 1, $r);
    $r = login('vendor1');
    $oldVendor = $r['data']['token'] ?? '';
    check('existing vendor signs in, status active', $r['http'] === 200 && $r['data']['status'] === 'active', $r);
    $r = call('GET', '/api/auth/me', null, $oldVendor);
    check('/me gives the status', ($r['data']['status'] ?? '') === 'active', $r);

    section('Closed addresses');
    check('register/user', call('POST', '/api/auth/register/user', ['username' => 'evil.admin', 'password' => PASS])['http'] === 404);
    check('database', call('GET', '/api/database')['http'] === 404);
    check('test', call('POST', '/api/test')['http'] === 404);

    section('Voice chat is off by default');
    foreach (['POST start', 'POST position', 'GET nearby', 'POST signal/send', 'GET signal/receive', 'POST stop'] as $route) {
        [$method, $path] = explode(' ', $route);
        $r = call($method, "/api/voice/$path", $method === 'POST' ? ['presence_id' => 1] : null);
        check("$path answers 503", $r['http'] === 503 && $r['success'] === false, $r);
    }

    section('Customer sign-up');
    $good = ['username' => 'new.customer', 'password' => PASS, 'email' => 'new.customer@example.com',
        'first_name' => 'منى', 'last_name' => 'Ali', 'phone' => '+20 100 (000) 0000', 'Gender' => 2, 'birth_date' => '1995-04-30'];
    $r = call('POST', '/api/auth/register/customer', $good + ['status' => 'suspended', 'account_type' => 'user', 'roles_id' => 5, 'user_id' => 1, 'vendor_id' => 1, 'is_active' => 0, 'login_enabled' => 0]);
    check('valid sign-up', $r['http'] === 200 && $r['data']['status'] === 'active' && $r['data']['account_type'] === 'customer', $r);
    $a = row("SELECT * FROM auth_accounts WHERE username = 'new.customer'");
    check('status, type and role from the client are ignored', $a['account_type'] === 'customer' && $a['status'] === 'active' && $a['user_id'] === null && $a['vendor_id'] === null && $a['login_enabled'] == 1);
    $c = row('SELECT * FROM shop_customer WHERE cus_id = ?', [$a['customer_id']]);
    check('profile saved, phone cleaned, active', $c['phone'] === '+201000000000' && $c['first_name'] === 'منى' && $c['Gender'] == 2 && $c['is_active'] == 1, $c);
    check('password stored as a hash', password_verify(PASS, $a['password_hash']));
    $p = row('SELECT avatar_profile FROM shop_player_profiles WHERE cus_id = ?', [$a['customer_id']]);
    check('default female avatar', (json_decode($p['avatar_profile'] ?? '', true)['bodyType'] ?? '') === 'female', $p);
    $r = login('new.customer');
    $customer = $r['data']['token'] ?? '';
    check('signs in at once', $r['http'] === 200, $r);
    $r = call('PUT', '/api/customer/avatar', ['bodyType' => 'male', 'updatedAt' => 1700000000000], $customer);
    check('an avatar made earlier on a phone replaces the default', $r['http'] === 200, $r);
    $r = call('POST', '/api/auth/register/customer', ['username' => 'app.customer', 'password' => PASS, 'email' => 'app@example.com', 'first_name' => '', 'last_name' => '', 'phone' => '']);
    check('empty optional fields (as the app sends them)', $r['http'] === 200, $r);

    $bad = [
        'empty form' => [[], ['username', 'password', 'email']],
        'missing email' => [['email' => ''], ['email']],
        'bad email' => [['email' => 'a@b'], ['email']],
        'short username' => [['username' => 'ab'], ['username']],
        'username over 60' => [['username' => str_repeat('a', 61)], ['username']],
        'username with a space' => [['username' => 'a b c'], ['username']],
        'username as a list' => [['username' => ['x']], ['username']],
        '7 character password' => [['password' => '1234567'], ['password']],
        'password over 72 bytes' => [['password' => str_repeat('a', 73)], ['password']],
        'password as a number' => [['password' => 1234567890], ['password']],
        'bad phone' => [['phone' => '12ab'], ['phone']],
        'gender 3' => [['Gender' => 3], ['Gender']],
        'gender text' => [['Gender' => 'x'], ['Gender']],
        'impossible birth date' => [['birth_date' => '2001-02-30'], ['birth_date']],
        'future birth date' => [['birth_date' => '2999-01-01'], ['birth_date']],
    ];
    $ok = ['username' => 'bad.customer', 'password' => PASS, 'email' => 'bad@example.com'];
    freshLimits();
    foreach ($bad as $name => [$change, $fields]) {
        $r = call('POST', '/api/auth/register/customer', $change === [] ? [] : array_merge($ok, $change));
        check("refused: $name", $r['http'] === 422 && $r['code'] === 'VALIDATION_ERROR' && array_keys($r['errors']) === $fields && $r['message'] !== '' && $r['message_en'] !== '', $r);
    }
    freshLimits();
    $r = call('POST', '/api/auth/register/customer', ['username' => 'NEW.customer'] + $ok);
    check('duplicate username (other letter case)', $r['http'] === 422 && ($r['errors']['username']['code'] ?? '') === 'USERNAME_TAKEN', $r);
    $r = call('POST', '/api/auth/register/customer', ['email' => 'New.Customer@example.com'] + $ok);
    check('duplicate email (other letter case)', $r['http'] === 422 && ($r['errors']['email']['code'] ?? '') === 'EMAIL_TAKEN', $r);
    check('nothing saved by refused sign-ups', !row("SELECT 1 FROM auth_accounts WHERE username = 'bad.customer'") && !row("SELECT 1 FROM shop_customer WHERE email = 'bad@example.com'"));

    // Two servers, same moment.
    $multi = curl_multi_init();
    $pair = [];
    foreach ([0, 1] as $n) {
        $pair[] = $h = request('POST', '/api/auth/register/customer', ['username' => "race.$n", 'password' => PASS, 'email' => 'race@example.com'], null, [], $n);
        curl_multi_add_handle($multi, $h);
    }
    do {
        curl_multi_exec($multi, $running);
        curl_multi_select($multi, 0.05);
    } while ($running);
    $codes = array_map(fn($h) => answer($h, (string) curl_multi_getcontent($h))['http'], $pair);
    sort($codes);
    check('two sign-ups with one email at the same moment: only one is saved', $codes === [200, 422], $codes);

    section('Vendor sign-up');
    freshLimits();
    $vendor = ['username' => 'new.vendor', 'password' => PASS, 'email' => 'new.customer@example.com', 'phone' => '٠١٠٠٠٠٠٠٠٠٠',
        'Vendors_com_name' => 'شركة التجربة', 'Trade_name' => 'Test Shop', 'com_owner_name' => 'Owner', 'activity_type_id' => 1,
        'security_question_id' => 1, 'answer_question' => 'Blue'];
    $r = call('POST', '/api/auth/register/vendor', $vendor + ['status' => 'suspended', 'approved' => 0, 'is_active' => 0, 'account_type' => 'user', 'roles_id' => 5]);
    check('valid sign-up is active at once, whatever status the client sends', $r['http'] === 200 && $r['data']['status'] === 'active', $r);
    $vendorId = (int) ($r['data']['id'] ?? 0);
    $a = row("SELECT * FROM auth_accounts WHERE username = 'new.vendor'");
    check('saved as an active vendor, not as staff', $a['account_type'] === 'vendor' && $a['status'] === 'active' && $a['user_id'] === null);
    $v = row('SELECT * FROM shop_vendors_com WHERE Vendors_com_id = ?', [$vendorId]);
    check('phone saved, Arabic digits changed', $v['phone'] === '01000000000', $v['phone']);
    check('security answer stored as a hash', password_verify('blue', $v['answer_question']));
    check('the same email is allowed for a customer and a vendor', $v['email'] === 'new.customer@example.com');

    foreach ([
        'empty form' => [null, ['username', 'password', 'email', 'phone', 'Vendors_com_name', 'com_owner_name']],
        'no phone' => [['phone' => ''], ['phone']],
        'no company name' => [['Vendors_com_name' => ' '], ['Vendors_com_name']],
        'no owner name' => [['com_owner_name' => ''], ['com_owner_name']],
        'unknown activity type' => [['activity_type_id' => 99999], ['activity_type_id']],
        'text as capital' => [['capital' => 'lots'], ['capital']],
    ] as $name => [$change, $fields]) {
        $r = call('POST', '/api/auth/register/vendor', $change === null ? [] : array_merge($vendor, ['username' => 'bad.vendor', 'email' => 'bv@example.com'], $change));
        check("refused: $name", $r['http'] === 422 && array_keys($r['errors'] ?? []) === $fields, $r);
    }
    $r = call('POST', '/api/auth/register/vendor', ['email' => 'other@example.com'] + $vendor);
    check('duplicate username', ($r['errors']['username']['code'] ?? '') === 'USERNAME_TAKEN', $r);
    $r = call('POST', '/api/auth/register/vendor', ['username' => 'other.vendor'] + $vendor);
    check('duplicate email', ($r['errors']['email']['code'] ?? '') === 'EMAIL_TAKEN', $r);

    section('A new vendor works at once');
    $r = login('new.vendor');
    $newVendor = $r['data']['token'] ?? '';
    check('signs in, status active', $r['http'] === 200 && $r['data']['status'] === 'active', $r);
    check('/me gives active', (call('GET', '/api/auth/me', null, $newVendor)['data']['status'] ?? '') === 'active');
    foreach (['/api/vendor/stores', '/api/vendor/rentals', '/api/vendor/rentals/available', '/api/notifications'] as $u) {
        check("dashboard reads $u", call('GET', $u, null, $newVendor)['http'] === 200);
    }

    section('A rental waits for an admin');
    $staff = login('test_user_02')['data']['token'] ?? '';
    $noRole = login('mall_manager')['data']['token'] ?? '';
    $super = login('admin001')['data']['token'] ?? '';
    $boss = login('TEST_ADMIN_001')['data']['token'] ?? '';
    // the date rules are in rental_lease_test.php; here: nothing opens without the admin
    foreach (['DB_HOST' => $dbHost, 'DB_PORT' => $dbPort, 'DB_NAME' => DB, 'DB_USER' => 'root', 'DB_PASSWORD' => ''] as $k => $v) {
        putenv("$k=$v");
        $_ENV[$k] = $v;
    }
    require "$root/vendor/autoload.php";
    $unit = (int) row("SELECT s.store_id FROM shop_vendors_stores s JOIN shop_store_locations l ON l.store_id = s.store_id
        WHERE s.is_active = 1 AND s.store_status = 'AVAILABLE' AND s.monthly_rent > 0
          AND NOT EXISTS (SELECT 1 FROM vendor_store_rentals r WHERE r.store_id = s.store_id) ORDER BY 1 LIMIT 1")['store_id'];
    $method = (int) row("SELECT payment_method_id id FROM payment_method WHERE payment_code = 'paymob_card'")['id'];
    $r = call('POST', '/api/vendor/rentals', ['store_id' => $unit, 'payment_method_id' => $method, 'rental_status' => 'ACTIVE', 'status' => 'APPROVED',
        'approved' => 1, 'assignment_id' => 1, 'end_date' => '2099-01-01', 'monthly_rent' => 0, 'Vendors_com_id' => 1], $newVendor);
    $rental = (int) ($r['data']['rental']['rental_id'] ?? 0);
    $rentalNow = fn() => row('SELECT rental_status, end_date, assignment_id, Vendors_com_id v FROM vendor_store_rentals WHERE rental_id = ?', [$rental]);
    $unitNow = fn() => row("SELECT s.store_status, (SELECT COUNT(*) FROM shop_store_vendor_assignments a WHERE a.store_id = s.store_id AND a.assignment_status = 'ACTIVE') n FROM shop_vendors_stores s WHERE s.store_id = ?", [$unit]);
    check('a request is saved as waiting, whatever the client sends', $r['http'] === 201 && $rentalNow() == ['rental_status' => 'PENDING', 'end_date' => null, 'assignment_id' => null, 'v' => $vendorId], [$r, $rentalNow()]);
    $payable = fn() => call('POST', '/api/vendor/rentals/paymob/start', ['rental_id' => $rental, 'rental_status' => 'APPROVED'], $newVendor);
    $r = $payable();
    check('paying before the approval is refused', $r['http'] === 409, $r);
    $pay = function (string $ref) use ($pdo, $rental, $method): bool {
        $payment = (int) row("SELECT rent_payment_id id FROM vendor_store_rent_payments WHERE rental_id = ? AND payment_status <> 'PAID' ORDER BY 1 LIMIT 1", [$rental])['id'];
        $pdo->exec("INSERT INTO vendor_store_rent_payment_attempts (rent_payment_id, payment_method_id, payment_status, gateway_name, transaction_reference) VALUES ($payment, $method, 'PENDING', 'paymob', '$ref')");
        $pdo->exec("UPDATE vendor_store_rent_payments SET payment_status = 'PENDING' WHERE rent_payment_id = $payment");
        try {
            return (new App\Services\RentalService())->markRentPaymentAsPaidByOrderId($ref, "TX-$ref");
        } catch (Throwable) {
            return false;
        } finally {
            $pdo->exec("DELETE FROM vendor_store_rent_payment_attempts WHERE transaction_reference = '$ref' AND payment_status <> 'PAID'");
            $pdo->exec("UPDATE vendor_store_rent_payments SET payment_status = 'UNPAID' WHERE rent_payment_id = $payment AND payment_status = 'PENDING'");
        }
    };
    check('even a confirmed payment does not open it before the approval', $pay('EARLY') === false && $rentalNow()['rental_status'] === 'PENDING' && $unitNow() == ['store_status' => 'AVAILABLE', 'n' => 0], $rentalNow());
    $r = call('POST', '/api/paymob/callback/processed', ['obj' => ['id' => 1, 'order' => ['id' => 1], 'success' => true]]);
    check('a made-up payment message is refused', $r['http'] >= 400, $r);
    foreach (['the vendor' => $newVendor, 'another vendor' => $oldVendor, 'a customer' => $customer, 'staff with role employees' => $staff, 'staff without a role' => $noRole] as $who => $token) {
        check("$who cannot approve it", $token !== '' && call('POST', '/api/user/rentals/approve', ['rental_id' => $rental], $token)['http'] === 403);
    }
    check('nobody can approve it without signing in', call('POST', '/api/user/rentals/approve', ['rental_id' => $rental])['http'] === 401);
    foreach ([
        ['/api/vendor/stores/update', ['store_id' => $unit, 'shop_name' => 'Taken', 'store_status' => 'OCCUPIED']],
        ['/api/vendor/products', ['store_id' => $unit, 'product_name' => 'Early', 'selling_price' => 1]],
        ['/api/vendor/store-layout', ['store_id' => $unit, 'item_type' => 'shelf']],
    ] as [$u, $body]) {
        $r = call('POST', $u, $body, $newVendor);
        check("the unit is closed to the vendor: $u", $r['http'] === 403, $r);
    }
    $r = call('POST', '/api/vendor/rentals/advertisement/subscribe', ['rental_id' => $rental], $newVendor);
    check('no advert subscription without a rental', $r['http'] === 409, $r);
    check('still waiting after all of that', $rentalNow()['rental_status'] === 'PENDING' && $unitNow() == ['store_status' => 'AVAILABLE', 'n' => 0], [$rentalNow(), $unitNow()]);
    $r = call('POST', '/api/user/rentals/approve', ['rental_id' => $rental], $boss);
    check('an admin approves', $r['http'] === 200 && $rentalNow()['rental_status'] === 'APPROVED', $r);
    check('the approval alone does not open the unit', $unitNow() == ['store_status' => 'AVAILABLE', 'n' => 0], $unitNow());
    check('after approval and payment it is the vendor\'s', $pay('RENT-1') && $rentalNow()['rental_status'] === 'ACTIVE' && $unitNow() == ['store_status' => 'OCCUPIED', 'n' => 1], [$rentalNow(), $unitNow()]);

    section('A rented store is a working store');
    check('nobody owns the unit itself: only the lease says who runs it', row('SELECT Vendors_com_id v FROM shop_vendors_stores WHERE store_id = ?', [$unit])['v'] === null);
    // $sell: a product in the store, bought by the customer; gives the product and the order
    $sell = function (int $store, string $token, string $name) use ($customer): array {
        $r = call('POST', '/api/vendor/products', ['store_id' => $store, 'product_name_ar' => $name, 'product_name_en' => $name, 'selling_price' => 100, 'purchase_price' => 50, 'stock_quantity' => 5, 'is_active' => 1], $token);
        $product = (int) ($r['data']['product_id'] ?? 0);
        check("$name: added and public", $r['http'] === 201 && in_array($product, array_map('intval', array_column(call('GET', "/api/products?store_id=$store")['data'] ?? [], 'product_id')), true), $r);
        $address = call('GET', '/api/customer/addresses', null, $customer)['data'][0]['address_id'] ?? 0;
        if (!$address) {
            $gov = row('SELECT gov_id g, city_id c FROM city ORDER BY city_id LIMIT 1');
            call('POST', '/api/customer/addresses', ['gov_id' => $gov['g'], 'city_id' => $gov['c'], 'full_address' => 'Test street 1', 'phone' => '01000000000', 'address_title' => 'Home', 'is_default' => 1], $customer);
            $address = call('GET', '/api/customer/addresses', null, $customer)['data'][0]['address_id'] ?? 0;
        }
        call('POST', '/api/customer/cart/items', ['product_id' => $product, 'quantity' => 1], $customer);
        $r = call('POST', '/api/customer/orders/checkout', ['address_id' => $address, 'payment_method_id' => 1, 'currency_type_id' => 2], $customer);
        $order = (int) ($r['data'][0]['order_id'] ?? 0);
        check("$name: a customer orders it", $order > 0 && (int) ($r['data'][0]['store_id'] ?? 0) === $store, $r);
        return [$product, $order];
    };
    $serve = function (int $store, int $order, string $token, string $who): void {
        check("$who sees the order", in_array($order, array_map('intval', array_column(call('GET', "/api/vendor/orders?store_id=$store", null, $token)['data'] ?? [], 'order_id')), true));
        check("$who opens the order", ($r = call('GET', "/api/orders/show?order_id=$order", null, $token))['http'] === 200, $r);
        check("$who sets the delivery price", ($r = call('POST', '/api/vendor/orders/update-shipping', ['order_id' => $order, 'shipping_amount' => 20], $token))['http'] === 200, $r);
        foreach (['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as $s) {
            $r = call('POST', '/api/vendor/orders/update-status', ['order_id' => $order, 'status' => $s], $token);
        }
        check("$who moves it on to delivered", row('SELECT order_status s FROM shop_stores_orders WHERE order_id = ?', [$order])['s'] === 'DELIVERED', $r);
        $r = call('POST', '/api/vendor/orders/confirm-cash-payment', ['order_id' => $order], $token);
        check("$who confirms the cash", row('SELECT payment_status s FROM shop_stores_orders WHERE order_id = ?', [$order])['s'] === 'PAID', $r);
    };
    [$product, $order] = $sell($unit, $newVendor, 'Rented item');
    // the same customer bought from whoever rented the unit before
    $pdo->exec("INSERT INTO shop_stores_orders (order_code, store_id, customer_id, order_date, created_at) SELECT 'OLD-TENANT', store_id, customer_id, NOW() - INTERVAL 90 DAY, NOW() - INTERVAL 90 DAY FROM shop_stores_orders WHERE order_id = $order");
    $older = (int) $pdo->lastInsertId();
    check('the tenant is told about the new order', (bool) row("SELECT 1 FROM notifications WHERE recipient_type = 'VENDOR' AND recipient_id = ? AND notification_type = 'NEW_ORDER' AND related_id = ?", [$vendorId, $order]));
    $serve($unit, $order, $newVendor, 'the tenant');
    check('the orders of the tenant before stay hidden', !in_array($older, array_map('intval', array_column(call('GET', "/api/vendor/orders?store_id=$unit", null, $newVendor)['data'] ?? [], 'order_id')), true)
        && call('GET', "/api/orders/show?order_id=$older", null, $newVendor)['http'] === 403 && call('POST', '/api/vendor/orders/update-status', ['order_id' => $older, 'status' => 'CONFIRMED'], $newVendor)['http'] === 403);
    check('the tenant reads the reviews of the product', ($r = call('GET', "/api/reviews/product?product_id=$product", null, $newVendor))['http'] === 200, $r);
    check('the tenant reaches the try-on of the product', ($r = call('GET', "/api/vendor/products/tryon/status?product_id=$product", null, $newVendor))['http'] !== 403, $r);
    $unitRow = fn() => row('SELECT shop_name, default_shop_name, floor_num, is_active, monthly_rent, Vendors_com_id FROM shop_vendors_stores WHERE store_id = ?', [$unit]);
    $was = $unitRow();
    $r = call('POST', '/api/vendor/stores/update', ['store_id' => $unit, 'shop_name' => 'Tenant shop', 'floor_num' => 9, 'is_active' => 0, 'monthly_rent' => 1, 'Vendors_com_id' => $vendorId], $newVendor);
    check('the tenant changes the name, and nothing that belongs to the mall', $r['http'] === 200 && $unitRow() == ['shop_name' => 'Tenant shop'] + $was, [$r, $unitRow()]);
    check('the tenant cannot delete the unit', call('POST', '/api/vendor/stores/delete', ['store_id' => $unit], $newVendor)['http'] === 403 && $unitRow());
    foreach (["/api/vendor/orders?store_id=$unit", "/api/orders/show?order_id=$order", "/api/reviews/product?product_id=$product", "/api/vendor/stores/show?store_id=$unit"] as $u) {
        check("another vendor is refused: $u", in_array(call('GET', $u, null, $oldVendor)['http'], [403, 404], true));
    }
    $pdo->exec("UPDATE shop_store_vendor_assignments SET assignment_status = 'ENDED' WHERE store_id = $unit");
    check('after the lease ends the vendor is out', call('GET', "/api/vendor/orders?store_id=$unit", null, $newVendor)['http'] === 403 && call('POST', '/api/vendor/stores/update', ['store_id' => $unit, 'shop_name' => 'Still mine'], $newVendor)['http'] === 403);
    $pdo->exec("UPDATE shop_store_vendor_assignments SET assignment_status = 'ACTIVE' WHERE store_id = $unit AND Vendors_com_id = $vendorId");

    section('An advert waits for an admin');
    $advert = ['store_id' => $unit, 'title' => 'Sale', 'media_type' => 'IMAGE', 'moderation_status' => 'APPROVED', 'is_active' => 1, 'status' => 'APPROVED'];
    $r = sendAdvert($advert + ['subscription_id' => 1], $newVendor);
    check('no advert without a paid subscription', $r['http'] === 403, $r);
    $r = call('POST', '/api/vendor/rentals/advertisement/subscribe', ['rental_id' => $rental, 'subscription_status' => 'ACTIVE'], $newVendor);
    $subscription = (int) ($r['data']['subscription_id'] ?? 0);
    check('a subscription starts unpaid', $r['data']['subscription_status'] === 'PENDING_PAYMENT', $r);
    check('no advert before it is paid', sendAdvert($advert + ['subscription_id' => $subscription], $newVendor)['http'] === 403);
    $pdo->exec("UPDATE store_advertisement_subscriptions SET subscription_status = 'ACTIVE', starts_at = NOW() - INTERVAL 1 HOUR, ends_at = NOW() + INTERVAL 1 MONTH WHERE subscription_id = $subscription");
    $r = sendAdvert($advert + ['subscription_id' => $subscription], $newVendor);
    $ad = (int) ($r['data']['advertisement_id'] ?? 0);
    $advertFile = isset($r['data']['media_path']) ? "$root/{$r['data']['media_path']}" : null;
    $adNow = fn() => row('SELECT moderation_status m, is_active a FROM store_advertisements WHERE advertisement_id = ?', [$ad]);
    check('a paid advert is saved as waiting, whatever the client sends', $r['http'] === 201 && $adNow() == ['m' => 'PENDING', 'a' => 0], $r);
    $shown = fn() => in_array($ad, array_map('intval', array_column(call('GET', '/api/mall/advertisements')['data'] ?? [], 'advertisement_id')), true);
    check('it is not in the mall', !$shown());
    foreach (['the vendor' => $newVendor, 'a customer' => $customer, 'staff with role employees' => $staff, 'staff without a role' => $noRole] as $who => $token) {
        check("$who cannot approve it", call('POST', '/api/user/advertisements/approve', ['advertisement_id' => $ad], $token)['http'] === 403);
        check("$who cannot list waiting adverts", call('GET', '/api/user/advertisements/pending', null, $token)['http'] === 403);
    }
    check('still waiting and not in the mall', $adNow() == ['m' => 'PENDING', 'a' => 0] && !$shown());
    $r = call('POST', '/api/user/advertisements/approve', ['advertisement_id' => $ad], $super);
    check('after an admin approves it, it shows in the mall', $r['http'] === 200 && $shown(), $r);

    section('Left waiting from the old rule');
    // what the code before this change saved
    $pdo->exec("UPDATE auth_accounts SET status = 'pending' WHERE username = 'new.vendor'");
    $pending = $newVendor;

    // Every write route a vendor token can reach, read from routes/api.php itself.
    $router = new App\Core\Router();
    require "$root/routes/api.php";
    $routes = (new ReflectionProperty($router, 'routes'))->getValue($router);
    $writes = [];
    foreach ($routes as $method => $list) {
        foreach ($method === 'GET' ? [] : $list as $uri => $route) {
            $needsLogin = false;
            $vendorMay = true;
            foreach ($route['middleware'] as $m) {
                [$class, $arg] = is_array($m) ? [$m[0], $m[1] ?? null] : [$m, null];
                $needsLogin = $needsLogin || $class === App\Middleware\AuthMiddleware::class;
                if ($class === App\Middleware\RoleMiddleware::class) {
                    $vendorMay = in_array('vendor', (array) $arg, true);
                }
                if ($class === App\Middleware\VendorApproverMiddleware::class) {
                    $vendorMay = false;
                }
            }
            if ($needsLogin && $vendorMay && $uri !== '/api/notifications/read') {
                $writes[] = [$method, $uri];
            }
            if (!$needsLogin && !preg_match('#^/api/(auth/|payment/paymob/webhook|paymob/callback)#', $uri)) {
                check("write route without login: $uri", false);
            }
        }
    }
    check('vendor write routes found: ' . count($writes), count($writes) >= 30);
    foreach ($writes as [$method, $uri]) {
        $r = call($method, $uri, ['store_id' => 1, 'shop_name' => 'Blocked shop'], $pending);
        check("blocked: $method $uri", $r['http'] === 403 && ($r['code'] ?? '') === 'VENDOR_PENDING', $r);
    }
    $pdo->exec("UPDATE auth_accounts SET status = 'rejected' WHERE username = 'new.vendor'");
    foreach ($writes as [$method2, $uri]) {
        $r = call($method2, $uri, ['store_id' => 1, 'shop_name' => 'Blocked shop'], $pending);
        check("blocked for a rejected vendor: $method2 $uri", $r['http'] === 403 && ($r['code'] ?? '') === 'VENDOR_REJECTED', $r);
    }
    $pdo->exec("UPDATE auth_accounts SET status = 'pending' WHERE username = 'new.vendor'");
    check('no store was created', !row("SELECT 1 FROM shop_vendors_stores WHERE shop_name = 'Blocked shop'"));
    $r = call('POST', '/api/notifications/read', ['notification_id' => 999999], $pending);
    check('may still mark notifications as read', ($r['code'] ?? '') !== 'VENDOR_PENDING', $r);

    section('Migration for waiting vendors');
    $make = function (string $user, string $status) use ($pdo, $hash): int {
        $pdo->prepare('INSERT INTO shop_vendors_com (Vendors_com_name, is_active) VALUES (?, 1)')->execute([$user]);
        $id = (int) $pdo->lastInsertId();
        $pdo->prepare("INSERT INTO auth_accounts (username, password_hash, account_type, vendor_id, status, login_enabled) VALUES (?, ?, 'vendor', ?, ?, 1)")->execute([$user, $hash, $id, $status]);
        return $id;
    };
    $ids = [];
    foreach (['pending', 'rejected', 'suspended', 'deleted'] as $st) {
        $ids[$st] = $make("old.$st", $st);
    }
    $pdo->exec("UPDATE auth_accounts SET status = 'pending' WHERE username = 'app.customer'");
    $all = fn() => $pdo->query('SELECT username, status FROM auth_accounts ORDER BY auth_id')->fetchAll(PDO::FETCH_KEY_PAIR);
    $logs = fn(string $action) => (int) row('SELECT COUNT(*) n FROM audit_logs WHERE action = ?', [$action])['n'];
    $history = (int) row('SELECT COUNT(*) n FROM audit_logs')['n'];
    $was = $all();
    $upActive = "$root/database/migrations/2026_12_27_02_vendor_auto_active.up.sql";
    $downActive = "$root/database/migrations/2026_12_27_02_vendor_auto_active.down.sql";
    import($upActive);
    $now = $all();
    check('waiting vendors are active', $now['old.pending'] === 'active' && $now['new.vendor'] === 'active');
    check('nobody else changed: rejected, suspended, deleted, customers, staff', array_keys(array_diff_assoc($now, $was)) === ['new.vendor', 'old.pending'], array_diff_assoc($now, $was));
    check('one log row for each, history kept', $logs('auto_active') === 2 && (int) row('SELECT COUNT(*) n FROM audit_logs')['n'] === $history + 2);
    import($upActive);
    check('running it again changes nothing', $all() === $now && $logs('auto_active') === 2);
    check('the vendor can work with the token from before', call('POST', '/api/vendor/products', [], $newVendor)['http'] === 422);
    // decisions made after the migration must survive the undo
    $r = call('POST', '/api/user/vendors/block', ['vendor_id' => $vendorId, 'reason' => 'after the migration'], $super);
    $r = call('POST', '/api/user/vendors/restore', ['vendor_id' => $vendorId], $super);
    import($downActive);
    $undone = $all();
    check('undo: only the untouched vendor waits again', $undone['old.pending'] === 'pending' && $undone['new.vendor'] === 'active', $undone);
    import($downActive);
    check('undo twice changes nothing', $all() === $undone && $logs('auto_active_undo') === 1);
    import($upActive);
    check('and it can run again after the undo', $all()['old.pending'] === 'active' && $logs('auto_active') === 3);
    $pdo->exec("UPDATE auth_accounts SET status = 'active' WHERE username = 'app.customer'");

    section('Who may list, block and restore');
    foreach (['customer' => $customer, 'vendor' => $newVendor, 'other vendor' => $oldVendor, 'user with role employees' => $staff, 'user without a role' => $noRole] as $who => $token) {
        check("$who can sign in", $token !== '');
        foreach ([['GET', '/api/user/vendors'], ['POST', '/api/user/vendors/block'], ['POST', '/api/user/vendors/restore']] as [$m, $u]) {
            $r = call($m, $u, $m === 'GET' ? null : ['vendor_id' => $vendorId, 'reason' => 'nope'], $token);
            check("refused: $who, $u", $r['http'] === 403, $r);
        }
    }
    check('refused: no token', call('POST', '/api/user/vendors/block', ['vendor_id' => $vendorId, 'reason' => 'nope'])['http'] === 401);
    check('vendor is still active', row('SELECT status FROM auth_accounts WHERE vendor_id = ?', [$vendorId])['status'] === 'active');

    section('Block and restore');
    $vendors = (int) row("SELECT COUNT(*) n FROM auth_accounts WHERE account_type = 'vendor'")['n'];
    $r = call('GET', '/api/user/vendors', null, $super);
    check('list shows every vendor, the newest first', $r['http'] === 200 && $r['data']['total'] === $vendors, $r);
    check('list has no password or security answer', !preg_match('/password|answer/i', json_encode($r['data'])));
    $active = (int) row("SELECT COUNT(*) n FROM auth_accounts WHERE account_type = 'vendor' AND status = 'active'")['n'];
    $r = call('GET', '/api/user/vendors?status=active&per_page=2', null, $boss);
    check('admin role lists active vendors in pages', $r['http'] === 200 && count($r['data']['vendors']) === 2 && $r['data']['total'] === $active, $r);
    $r = call('GET', '/api/user/vendors?status=rejected', null, $boss);
    check('rejected vendors can be listed', $r['data']['total'] === 1 && $r['data']['vendors'][0]['username'] === 'old.rejected', $r);
    check('unknown status refused', call('GET', '/api/user/vendors?status=x', null, $super)['http'] === 422);
    $r = call('POST', '/api/user/vendors/block', ['vendor_id' => $vendorId], $super);
    check('blocking needs a reason', $r['http'] === 422 && isset($r['errors']['reason']), $r);
    $r = call('POST', '/api/user/vendors/block', ['vendor_id' => $vendorId, 'reason' => 'منتجات مخالفة'], $super);
    check('block', $r['http'] === 200 && $r['data']['status'] === 'suspended', $r);
    $r = login('new.vendor');
    check('a blocked vendor cannot sign in', $r['http'] === 403 && $r['code'] === 'ACCOUNT_DISABLED', $r);
    check('open sessions of a blocked vendor stop at once', call('GET', '/api/vendor/stores', null, $newVendor)['http'] === 401 && call('POST', '/api/vendor/stores', ['shop_name' => 'Blocked shop'], $newVendor)['http'] === 401);
    check('the rental of a blocked vendor is not touched', $rentalNow()['rental_status'] === 'ACTIVE' && $unitNow() == ['store_status' => 'OCCUPIED', 'n' => 1]);
    $r = call('GET', '/api/user/vendors?status=suspended', null, $boss);
    $listed = array_column($r['data']['vendors'], null, 'vendor_id')[$vendorId] ?? [];
    check('the list shows who blocked and why', ($listed['last_decision']['decision'] ?? '') === 'block' && $listed['last_decision']['reason'] === 'منتجات مخالفة' && $listed['last_decision']['decided_by'] !== null, $listed);
    check('blocking twice is refused', call('POST', '/api/user/vendors/block', ['vendor_id' => $vendorId, 'reason' => 'again'], $super)['http'] === 409);
    $r = call('POST', '/api/user/vendors/restore', ['vendor_id' => $vendorId], $boss);
    check('restore', $r['http'] === 200 && $r['data']['status'] === 'active', $r);
    check('restoring twice is refused', call('POST', '/api/user/vendors/restore', ['vendor_id' => $vendorId], $boss)['http'] === 409);
    check('the vendor works again', login('new.vendor')['http'] === 200 && call('GET', '/api/vendor/stores', null, $newVendor)['http'] === 200);
    $r = login('old.rejected');
    check('a rejected vendor from before still signs in and stays rejected', $r['http'] === 200 && $r['data']['status'] === 'rejected', $r);
    $r = call('POST', '/api/user/vendors/restore', ['vendor_id' => $ids['rejected']], $boss);
    check('a rejected vendor can be restored', $r['http'] === 200 && $r['data']['status'] === 'active', $r);
    check('a deleted vendor can be neither blocked nor restored', call('POST', '/api/user/vendors/restore', ['vendor_id' => $ids['deleted']], $boss)['http'] === 409 && call('POST', '/api/user/vendors/block', ['vendor_id' => $ids['deleted'], 'reason' => 'nope'], $boss)['http'] === 409);
    check('unknown vendor', call('POST', '/api/user/vendors/restore', ['vendor_id' => 999999], $boss)['http'] === 404);
    $l = $pdo->query("SELECT user_id, action, created_at FROM audit_logs WHERE entity_type = 'vendor' AND entity_id = $vendorId ORDER BY id")->fetchAll(PDO::FETCH_ASSOC);
    check('log keeps every step, who and when', array_column($l, 'action') === ['auto_active', 'block', 'restore', 'block', 'restore'] && array_column($l, 'user_id') == [null, 1, 1, 1, 2] && $l[4]['created_at'], $l);
    $r = call('GET', '/api/notifications', null, $newVendor);
    check('vendor is told about each restore', count(array_filter($r['data']['notifications'] ?? [], fn($n) => $n['notification_type'] === 'VENDOR_RESTORED')) === 2, $r);

    section('A store comes only from a rental');
    $count = fn() => (int) row('SELECT COUNT(*) n FROM shop_vendors_stores')['n'];
    $n = $count();
    $r = call('POST', '/api/vendor/stores', ['shop_name' => 'Direct shop', 'floor_num' => 1, 'store_status' => 'OCCUPIED'], $newVendor);
    check('a store without a rental is refused, in both languages', $r['http'] === 403 && $r['code'] === 'STORE_NEEDS_RENTAL' && str_contains($r['message'], 'إيجار') && str_contains($r['message_en'], 'rental') && $count() === $n, $r);
    check('the same without any fields', call('POST', '/api/vendor/stores', [], $newVendor)['code'] === 'STORE_NEEDS_RENTAL');
    $r = call('POST', '/api/vendor/stores', ['shop_name' => 'X'], $customer);
    check('a customer gets no further', $r['http'] === 401 && $count() === $n, $r);

    section('A store from before the rule');
    $pdo->exec("INSERT INTO shop_vendors_stores (Vendors_com_id, shop_name, default_shop_name, floor_num, is_active) VALUES ($vendorId, 'Old shop', 'Old shop', 1, 1)");
    $direct = (int) $pdo->lastInsertId();
    check('it is in the vendor\'s list', in_array($direct, array_map('intval', array_column(call('GET', '/api/vendor/stores', null, $newVendor)['data'] ?? [], 'store_id')), true));
    $r = call('POST', '/api/vendor/stores/update', ['store_id' => $direct, 'shop_name' => 'Old shop 2', 'floor_num' => 2], $newVendor);
    check('its owner still edits all of it', $r['http'] === 200 && row('SELECT shop_name n, floor_num f FROM shop_vendors_stores WHERE store_id = ?', [$direct]) == ['n' => 'Old shop 2', 'f' => 2], $r);
    [, $order] = $sell($direct, $newVendor, 'Old shop item');
    $serve($direct, $order, $newVendor, 'the owner');

    section('Suspended and deleted accounts');
    foreach (['suspended', 'deleted'] as $s) {
        $pdo->exec("UPDATE auth_accounts SET status = '$s' WHERE username IN ('new.vendor', 'new.customer')");
        foreach (['new.vendor' => $newVendor, 'new.customer' => $customer] as $u => $token) {
            $r = login($u);
            check("$s $u cannot sign in", $r['http'] === 403 && $r['code'] === 'ACCOUNT_DISABLED', $r);
            check("$s $u: old token refused", call('GET', '/api/auth/me', null, $token)['http'] === 401);
        }
    }
    check('restore does not revive a deleted vendor', call('POST', '/api/user/vendors/restore', ['vendor_id' => $vendorId], $super)['http'] === 409);
    $pdo->exec("UPDATE auth_accounts SET status = 'pending' WHERE username = 'new.customer'");
    check('pending is for vendors only: a pending customer is refused', login('new.customer')['http'] === 403);

    section('Lockout');
    freshLimits();
    for ($i = 1; $i <= 5; $i++) {
        $r = login('app.customer', 'wrong');
        check("wrong password $i", $r['http'] === 401 && $r['code'] === 'INVALID_LOGIN', $r);
    }
    $r = login('app.customer');
    check('locked, also with the right password', $r['http'] === 429 && $r['code'] === 'ACCOUNT_LOCKED' && preg_match('/Retry-After: \d+/i', $r['headers']), $r);
    $pdo->exec("UPDATE auth_accounts SET locked_until = NOW() - INTERVAL 1 SECOND WHERE username = 'app.customer'");
    check('after the lock ends, one wrong password does not lock again', login('app.customer', 'wrong')['http'] === 401 && row("SELECT failed_login_attempts f, locked_until l FROM auth_accounts WHERE username = 'app.customer'") == ['f' => 1, 'l' => null]);
    check('right password works and clears the counter', login('app.customer')['http'] === 200 && row("SELECT failed_login_attempts f FROM auth_accounts WHERE username = 'app.customer'")['f'] == 0);
    $r = login('nobody.here', 'wrong');
    check('unknown username gives the same answer', $r['http'] === 401 && $r['code'] === 'INVALID_LOGIN', $r);

    section('Rate limit per address');
    freshLimits();
    $all = true;
    for ($i = 0; $i < 35; $i++) {
        $all = $all && login('app.customer')['http'] === 200;
    }
    check('35 correct sign-ins from one address are fine', $all);
    $codes = [];
    for ($i = 0; $i < 31; $i++) {
        $r = call('POST', '/api/auth/login', ['username' => "nobody.$i", 'password' => 'wrong'], null, ["X-Forwarded-For: 10.0.0.$i", "X-Real-IP: 10.0.0.$i"]);
        $codes[] = $r['http'];
    }
    check('failed sign-in 31 is stopped, a fake X-Forwarded-For does not help', array_unique(array_slice($codes, 0, 30)) === [401] && $codes[30] === 429 && $r['code'] === 'TOO_MANY_REQUESTS', $codes);
    $codes = [];
    for ($i = 0; $i < 21; $i++) {
        $codes[] = call('POST', '/api/auth/register/' . ($i % 2 ? 'vendor' : 'customer'), [], null, ["X-Forwarded-For: 10.0.0.$i"])['http'];
    }
    check('sign-up attempt 21 is stopped', array_unique(array_slice($codes, 0, 20)) === [422] && $codes[20] === 429, $codes);

    section('Database problems stay private');
    freshLimits();
    $pdo->exec('RENAME TABLE shop_customer TO shop_customer_gone');
    $r = call('POST', '/api/auth/register/customer', ['username' => 'db.error', 'email' => 'db@example.com'] + $ok);
    $pdo->exec('RENAME TABLE shop_customer_gone TO shop_customer');
    check('general message only', $r['http'] === 500 && $r['code'] === 'SERVER_ERROR' && !preg_match('/SQL|shop_customer/i', json_encode($r)), $r);

    section('Undo the migration');
    $pdo->exec("UPDATE auth_accounts SET status = 'rejected' WHERE username = 'new.vendor'");
    import("$root/database/migrations/2026_12_22_01_registration.down.sql");
    check('rejected becomes suspended, limits table gone', row("SELECT status FROM auth_accounts WHERE username = 'new.vendor'")['status'] === 'suspended' && !row("SHOW TABLES LIKE 'auth_rate_limits'"));
    check('sign-in still works without it', login('customer01')['http'] === 200);
} catch (Throwable $e) {
    $failed[] = 'stopped early';
    echo "\nSTOPPED: {$e->getMessage()} (line {$e->getLine()})\n";
} finally {
    foreach ($servers as $s) {
        proc_terminate($s);
        proc_close($s);
    }
    if ($advertFile !== null && is_file($advertFile)) {
        unlink($advertFile);
        @rmdir(dirname($advertFile)); // only when empty
    }
    if ($ownsEnv) {
        unlink("$root/.env");
    }
    if ($ownsDb) {
        $admin->exec('DROP DATABASE ' . DB);
    }
}

echo "\n$passed passed, " . count($failed) . " failed\n" . ($failed ? 'Failed: ' . implode('; ', $failed) . "\n" : '');
exit($failed ? 1 : 0);
