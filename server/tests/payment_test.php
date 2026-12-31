<?php

/**
 * Payment results for orders, rentals and adverts, over HTTP, with a pretend Paymob on
 * this computer: nothing is sent to the real one.
 *
 *   php tests/payment_test.php --dump=path/to/gamemall_final.sql [--port=8181] [--mysql=path/to/mysql] [--db-host=127.0.0.1 --db-port=3399]
 *
 * Creates the scratch database xcity_payment_test, starts its own PHP servers on --port,
 * --port + 1 and --port + 2, and removes all of it at the end. It never uses another
 * database: it stops if server/.env exists.
 */

namespace App\Services {
    if (PHP_SAPI === 'cli-server') {
        /** PaymobService calls curl_init() from this namespace, so it gets this one: the pretend Paymob. */
        function curl_init(?string $url = null): \CurlHandle|false
        {
            return \curl_init(str_replace('https://accept.paymob.com', getenv('FAKE_PAYMOB') ?: 'http://127.0.0.1:1', (string) $url));
        }
    }
}

namespace {
    if (PHP_SAPI === 'cli-server') {
        if (getenv('FAKE_PAYMOB')) {
            require dirname(__DIR__) . '/public/index.php';
            return true;
        }

        // the pretend Paymob; what it knows is in one file
        $file = getenv('FAKE_STATE');
        $state = json_decode((string) @file_get_contents($file), true) ?: [];
        $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
        header('Content-Type: application/json');
        if (!empty($state['broken'])) {
            http_response_code(500);
            echo json_encode(['detail' => 'secret detail of Paymob']);
        } elseif ($path === '/v1/intention/') {
            $in = json_decode((string) file_get_contents('php://input'), true);
            $id = $state['next'] = ($state['next'] ?? 700000) + 1;
            $state['orders'][$in['special_reference']] = ['id' => $id, 'amount' => $in['amount']];
            file_put_contents($file, json_encode($state));
            http_response_code(201);
            echo json_encode(['id' => "pi_$id", 'client_secret' => "cs_$id", 'intention_order_id' => $id, 'special_reference' => $in['special_reference'], 'status' => 'intended']);
        } elseif ($path === '/api/auth/tokens') {
            http_response_code(201);
            echo json_encode(['token' => 'test-token']);
        } elseif (preg_match('~/transactions/(\d+)$~', $path, $m) && isset($state['transactions'][$m[1]])) {
            echo json_encode($state['transactions'][$m[1]]);
        } else {
            http_response_code(404);
            echo '{}';
        }
        return true;
    }
    if (PHP_SAPI !== 'cli') {
        http_response_code(404);
        exit;
    }

    const DB = 'xcity_payment_test';
    const PASS = 'Test-Pass-2026';
    const INTEGRATION = 4242;
    const HMAC = 'test-hmac';
    const ADDRESSES = ['/api/payment/paymob/webhook', '/api/paymob/callback/processed'];
    const SIGNED = ['amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id', 'is_3d_secure',
        'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan',
        'source_data.sub_type', 'source_data.type', 'success'];

    $opt = getopt('', ['dump:', 'port::', 'mysql::', 'db-host::', 'db-port::']);
    $root = dirname(__DIR__);
    $port = (int) ($opt['port'] ?? 8181);
    $mysql = $opt['mysql'] ?? 'mysql';
    $dump = $opt['dump'] ?? '';
    $dbHost = $opt['db-host'] ?? 'localhost';
    $dbPort = $opt['db-port'] ?? '3306';
    if (!is_file($dump)) {
        exit("usage: php tests/payment_test.php --dump=<schema dump.sql>\n");
    }
    if (is_file("$root/.env")) {
        exit("server/.env exists. Run the test in a checkout without one, so it cannot touch a real database.\n");
    }
    // Windows lets two PHP servers listen on one port, and two runs then answer each other
    foreach ([0, 1, 2] as $n) {
        if ($taken = @fsockopen('127.0.0.1', $port + $n, $e, $m, 1)) {
            fclose($taken);
            exit('Port ' . ($port + $n) . " is in use, maybe by another run of this test. Give another --port.\n");
        }
    }

    $passed = 0;
    $failed = [];
    function check(string $name, bool $ok, mixed $got = null): void
    {
        global $passed, $failed;
        echo ($ok ? '  ok    ' : '  FAIL  ') . $name . ($ok ? '' : '  got: ' . json_encode($got, JSON_UNESCAPED_UNICODE)) . "\n";
        $ok ? $passed++ : $failed[] = $name;
    }
    function request(string $method, string $path, ?array $body = null, ?string $token = null, array $headers = [], int $server = 0): CurlHandle
    {
        global $port;
        $c = curl_init('http://127.0.0.1:' . ($port + $server) . $path);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => 30,
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $token ? ["Authorization: Bearer $token"] : [], $headers)]);
        if ($body !== null) {
            curl_setopt($c, CURLOPT_POSTFIELDS, json_encode($body));
        }
        return $c;
    }
    function answer(CurlHandle $c, string $raw): array
    {
        return ['http' => curl_getinfo($c, CURLINFO_RESPONSE_CODE)] + (json_decode($raw, true) ?: ['raw' => substr($raw, 0, 300)]);
    }
    function call(string $method, string $path, ?array $body = null, ?string $token = null, array $headers = []): array
    {
        $c = request($method, $path, $body, $token, $headers);
        return answer($c, (string) curl_exec($c));
    }
    function login(string $user): string
    {
        return call('POST', '/api/auth/login', ['username' => $user, 'password' => PASS])['data']['token'] ?? '';
    }
    function row(string $sql, array $bind = []): array|false
    {
        global $pdo;
        $s = $pdo->prepare($sql);
        $s->execute($bind);
        return $s->fetch(PDO::FETCH_ASSOC);
    }
    function import(string $file): void
    {
        global $mysql, $dbHost, $dbPort;
        $p = proc_open([$mysql, '-uroot', "-h$dbHost", "-P$dbPort", '--default-character-set=utf8mb4', DB], [0 => ['file', $file, 'r'], 1 => STDOUT, 2 => STDERR], $pipes);
        if (!is_resource($p) || proc_close($p) !== 0) {
            throw new RuntimeException("Could not import $file");
        }
    }
    /** Every row of the whole database, so that "changes nothing" means nothing anywhere. */
    function snapshot(array $except = []): string
    {
        global $pdo;
        $all = [];
        foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $t) {
            if (!in_array($t, array_merge(['auth_sessions', 'auth_rate_limits'], $except), true)) {
                $rows = array_map('json_encode', $pdo->query("SELECT * FROM `$t`")->fetchAll(PDO::FETCH_NUM));
                sort($rows);
                $all[] = $t . md5(implode($rows));
            }
        }
        return md5(implode($all));
    }
    function settings(array $change = []): void
    {
        global $root, $dbHost, $dbPort;
        $all = array_merge(['DB_HOST' => $dbHost, 'DB_PORT' => $dbPort, 'DB_NAME' => DB, 'DB_USER' => 'root', 'DB_PASSWORD' => '',
            'PAYMOB_API_KEY' => 'k', 'PAYMOB_PUBLIC_KEY' => 'p', 'PAYMOB_SECRET_KEY' => 's', 'PAYMOB_INTEGRATION_ID' => INTEGRATION,
            'PAYMOB_HMAC_SECRET' => HMAC, 'PAYMOB_NOTIFICATION_URL' => 'http://x.test/n', 'PAYMOB_REDIRECTION_URL' => 'http://x.test/r'], $change);
        file_put_contents("$root/.env", implode('', array_map(fn ($k, $v) => "$k=$v\n", array_keys($all), $all)));
    }
    function paymob(callable $change): void
    {
        global $stateFile;
        $state = json_decode((string) @file_get_contents($stateFile), true) ?: [];
        $change($state);
        file_put_contents($stateFile, json_encode($state));
    }
    /** What Paymob knows about a payment; it is saved there, and returned to be sent as a message. */
    function transaction(array $start, array $change = []): array
    {
        static $id = 900000;
        $t = array_merge(['id' => ++$id, 'amount_cents' => $start['cents'], 'currency' => 'EGP', 'created_at' => '2026-12-28T01:00:00', 'error_occured' => false,
            'has_parent_transaction' => false, 'integration_id' => INTEGRATION, 'is_3d_secure' => true, 'is_auth' => false, 'is_capture' => false,
            'is_refunded' => false, 'is_standalone_payment' => true, 'is_voided' => false, 'owner' => 1, 'pending' => false, 'success' => true,
            'source_data' => ['pan' => '2346', 'sub_type' => 'MasterCard', 'type' => 'card'],
            'order' => ['id' => $start['paymob_order'], 'merchant_order_id' => $start['reference']]], $change);
        paymob(function (&$s) use ($t) {
            $s['transactions'][$t['id']] = $t;
        });
        return $t;
    }
    function message(string $address, array $t, ?string $hmac = null, bool $header = false, int $server = 0): CurlHandle
    {
        if ($hmac === null) {
            $text = '';
            foreach (SIGNED as $f) {
                [$a, $b] = array_pad(explode('.', $f), 2, null);
                $v = $b === null ? $t[$a] : $t[$a][$b];
                $text .= is_bool($v) ? ($v ? 'true' : 'false') : $v;
            }
            $hmac = hash_hmac('sha512', $text, HMAC);
        }
        return request('POST', $address . ($hmac !== '' && !$header ? "?hmac=$hmac" : ''), ['type' => 'TRANSACTION', 'obj' => $t], null, $header ? ["HMAC: $hmac"] : [], $server);
    }
    function send(string $address, array $t, ?string $hmac = null, bool $header = false): array
    {
        $c = message($address, $t, $hmac, $header);
        return answer($c, (string) curl_exec($c));
    }

    $servers = [];
    $ownsDb = $ownsEnv = false;
    $stateFile = tempnam(sys_get_temp_dir(), 'paymob');
    $log = tempnam(sys_get_temp_dir(), 'paylog');

    try {
        $admin = new PDO("mysql:host=$dbHost;port=$dbPort;charset=utf8mb4", 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        if ($admin->query("SHOW DATABASES LIKE '" . DB . "'")->fetch()) {
            throw new RuntimeException('Database ' . DB . ' already exists. Drop it first if it is left over from an old run.');
        }
        $admin->exec('CREATE DATABASE ' . DB . ' CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');
        $ownsDb = true;
        import($dump);
        foreach (glob("$root/database/migrations/*.up.sql") as $file) {
            if (basename($file) >= '2026_12_20') { // the dump (16 December) already has the older ones
                import($file);
            }
        }
        $pdo = new PDO("mysql:host=$dbHost;port=$dbPort;charset=utf8mb4;dbname=" . DB, 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        settings();
        $ownsEnv = true;
        foreach ([0, 1, 2] as $n) {
            $env = array_merge(getenv(), $n === 2 ? ['FAKE_STATE' => $stateFile] : ['FAKE_PAYMOB' => 'http://127.0.0.1:' . ($port + 2)]);
            $servers[] = proc_open([PHP_BINARY, '-d', 'display_errors=0', '-S', '127.0.0.1:' . ($port + $n), '-t', "$root/public", __FILE__],
                [0 => ['pipe', 'r'], 1 => ['file', $log . $n, 'a'], 2 => ['file', $log . $n, 'a']], $pipes, null, $env);
        }
        for ($i = 0; $i < 50 && (call('GET', '/api/status')['http'] ?? 0) !== 200; $i++) {
            usleep(100000);
        }

        $set = $pdo->prepare('UPDATE auth_accounts SET password_hash = ? WHERE username = ?');
        foreach (['customer01', 'TEST_ADMIN_001'] as $u) {
            $set->execute([password_hash(PASS, PASSWORD_DEFAULT), $u]);
        }
        $boss = login('TEST_ADMIN_001');
        $customer = login('customer01');
        $pdo->exec("UPDATE shop_customer SET email = 'c@example.com', phone = '01000000000' WHERE cus_id = 1");
        $method = (int) row("SELECT payment_method_id id FROM payment_method WHERE payment_code = 'paymob_card'")['id'];
        $gov = row('SELECT gov_id g, city_id c FROM city ORDER BY city_id LIMIT 1');
        call('POST', '/api/customer/addresses', ['gov_id' => $gov['g'], 'city_id' => $gov['c'], 'full_address' => 'Test street 1', 'phone' => '01000000000', 'address_title' => 'Home', 'is_default' => 1], $customer);
        $address = (int) (call('GET', '/api/customer/addresses', null, $customer)['data'][0]['address_id'] ?? 0);
        // the postcode is optional: the app sends "" for an empty one
        $new = fn (mixed $zip) => call('POST', '/api/customer/addresses', ['full_address' => 'Test street 2', 'zip_code' => $zip], $customer);
        $r = $new('');
        check('address without a postcode is saved', $r['http'] < 300 && array_key_exists('zip_code', $r['data'] ?? []) && $r['data']['zip_code'] === null, $r);
        $r = $new('١١٤٣١');
        check('postcode in Arabic digits', (int) ($r['data']['zip_code'] ?? 0) === 11431, $r);
        $r = $new('abc');
        check('postcode with letters: a clear answer', $r['http'] === 422 && !str_contains(json_encode($r), 'SQLSTATE'), $r);
        $r = call('POST', '/api/customer/addresses', ['full_address' => 'Test street 3', 'gov_id' => 999999], $customer);
        check('database errors are not shown', $r['http'] >= 400 && !str_contains(json_encode($r), 'SQLSTATE'), $r);

        $admins = (int) row("SELECT COUNT(*) n FROM users u JOIN roles r ON r.roles_id = u.roles_id WHERE u.status = 'active' AND u.login_enabled = 1 AND LOWER(r.roles_name_EN) IN ('admin', 'super admin')")['n'];
        check('there are admins to tell', $admins > 0);

        // One vendor per round, with an approved rental that is not paid yet.
        $newVendor = function (string $name) use ($boss, $method, $pdo): array {
            $pdo->exec('DELETE FROM auth_rate_limits');
            $steps = [call('POST', '/api/auth/register/vendor', ['username' => $name, 'password' => PASS, 'email' => "$name@example.com", 'phone' => '01000000000', 'Vendors_com_name' => $name,
                'com_owner_name' => 'Owner Test', 'security_question_id' => 1, 'answer_question' => 'Blue'])];
            $token = login($name);
            $unit = (int) row("SELECT s.store_id FROM shop_vendors_stores s JOIN shop_store_locations l ON l.store_id = s.store_id
                WHERE s.is_active = 1 AND s.store_status = 'AVAILABLE' AND s.monthly_rent > 0
                  AND NOT EXISTS (SELECT 1 FROM vendor_store_rentals r WHERE r.store_id = s.store_id) ORDER BY 1 LIMIT 1")['store_id'];
            $r = call('POST', '/api/vendor/rentals', ['store_id' => $unit, 'payment_method_id' => $method], $token);
            $steps[] = $r;
            $rental = (int) ($r['data']['rental']['rental_id'] ?? 0);
            $r = call('POST', '/api/user/rentals/approve', ['rental_id' => $rental], $boss);
            check("$name: rental approved, waiting for its payment", $rental > 0 && $r['http'] === 200, [...$steps, $r]);
            return compact('token', 'unit', 'rental');
        };

        // The three kinds: prepare it, press pay, and is it paid?
        $prepare = [
            'rent' => fn (array $v): int => $v['rental'],
            'advert' => function (array $v): int {
                call('POST', '/api/vendor/rentals/advertisement/subscribe', ['rental_id' => $v['rental']], $v['token']);
                return $v['rental'];
            },
            'order' => function (array $v) use ($customer, $address, $method): int {
                $r = call('POST', '/api/vendor/products', ['store_id' => $v['unit'], 'product_name_ar' => 'Shirt', 'product_name_en' => 'Shirt', 'selling_price' => 100, 'purchase_price' => 50, 'stock_quantity' => 5, 'is_active' => 1], $v['token']);
                call('POST', '/api/customer/cart/items', ['product_id' => (int) ($r['data']['product_id'] ?? 0), 'quantity' => 1], $customer);
                $seen = (float) (call('GET', '/api/customer/cart', null, $customer)['data']['total_with_tax'] ?? -1);
                $r = call('POST', '/api/customer/orders/checkout', ['address_id' => $address, 'payment_method_id' => $method, 'currency_type_id' => 1], $customer); // as the app up to 1.1 does
                check('the basket showed what the order costs', $seen > 0 && abs($seen - (float) ($r['data'][0]['total_amount'] ?? 0)) < 0.001, [$seen, $r['data'][0]['total_amount'] ?? $r]);
                $saved = (int) (row('SELECT currency_type_id FROM shop_payment_transactions WHERE order_id = ?', [(int) ($r['data'][0]['order_id'] ?? 0)])['currency_type_id'] ?? 0);
                check('the order is in Egyptian pounds', $saved === 2, $saved);
                return (int) ($r['data'][0]['order_id'] ?? 0);
            },
        ];
        $press = fn (string $kind, array $v, int $id, array $headers = []) => match ($kind) {
            'rent' => call('POST', '/api/vendor/rentals/paymob/start', ['rental_id' => $id], $v['token'], $headers),
            'advert' => call('POST', '/api/vendor/rentals/advertisement/paymob/start', ['rental_id' => $id], $v['token'], $headers),
            'order' => call('POST', '/api/payment/paymob/start', ['order_id' => $id], $customer, $headers),
        };
        $state = fn (string $kind, int $id): array => array_values(match ($kind) {
            'rent' => row("SELECT r.rental_status, s.store_status, (SELECT COUNT(*) FROM shop_store_vendor_assignments a WHERE a.store_id = r.store_id AND a.assignment_status = 'ACTIVE') n,
                (SELECT COUNT(*) FROM vendor_store_rent_payment_attempts t JOIN vendor_store_rent_payments p ON p.rent_payment_id = t.rent_payment_id WHERE p.rental_id = r.rental_id AND t.payment_status = 'PAID') paid
                FROM vendor_store_rentals r JOIN shop_vendors_stores s ON s.store_id = r.store_id WHERE r.rental_id = ?", [$id]),
            'advert' => row("SELECT s.subscription_status, p.payment_status, (SELECT COUNT(*) FROM store_advertisement_payment_attempts t WHERE t.ad_payment_id = p.ad_payment_id AND t.payment_status = 'PAID') paid
                FROM store_advertisement_subscriptions s JOIN store_advertisement_payments p ON p.subscription_id = s.subscription_id WHERE s.rental_id = ? ORDER BY p.ad_payment_id DESC LIMIT 1", [$id]),
            'order' => row("SELECT o.payment_status, (SELECT COUNT(*) FROM shop_payment_transactions t JOIN st_payment_statuses s ON s.payment_statuses_id = t.payment_statuses_id
                WHERE t.order_id = o.order_id AND s.payment_status_code = 'PAID') paid FROM shop_stores_orders o WHERE o.order_id = ?", [$id]),
        } ?: []);
        $paid = ['rent' => ['ACTIVE', 'OCCUPIED', 1, 1], 'advert' => ['ACTIVE', 'PAID', 1], 'order' => ['PAID', 1]];
        // what Paymob got when "pay" was pressed
        $started = function (array $r) use ($stateFile): array {
            $orders = json_decode(file_get_contents($stateFile), true)['orders'] ?? [];
            $reference = (string) array_key_last($orders);
            return ['reference' => $reference, 'paymob_order' => $orders[$reference]['id'] ?? 0, 'cents' => $orders[$reference]['amount'] ?? 0];
        };
        $nothing = function (string $name, callable $do, ?array $codes = null): void {
            $before = snapshot();
            $r = $do();
            check($name, ($codes === null ? $r['http'] >= 400 && $r['http'] < 500 : in_array($r['http'], $codes, true)) && snapshot() === $before, $r + ['changed' => snapshot() !== $before]);
        };

        // money that opens nothing: only the two places for the admins change, and only once
        $listed = []; // transaction => [kind, reason], for the admins' list
        $kept = function (string $name, array $t, int $n = 0, string $reason = 'paid_twice') use ($admins, &$listed): void {
            $listed[$t['id']] = [strstr($name, ':', true), $reason];
            $rows = fn () => [(int) row("SELECT COUNT(*) n FROM audit_logs WHERE action = 'payment_review' AND entity_id = ?", [$t['id']])['n'],
                (int) row("SELECT COUNT(*) n FROM notifications WHERE notification_type = 'PAYMENT_REVIEW' AND recipient_type = 'ADMIN' AND related_id = ?", [$t['id']])['n']];
            $before = snapshot(['audit_logs', 'notifications']);
            $r = send(ADDRESSES[$n], $t);
            check("$name: nothing opens, kept for the admins", $r['http'] === 200 && snapshot(['audit_logs', 'notifications']) === $before && $rows() === [1, $admins], [$r, $rows()]);
            $before = snapshot();
            $codes = [send(ADDRESSES[1 - $n], $t)['http'], send(ADDRESSES[$n], $t)['http']];
            check("$name: kept once, also when repeated", $codes === [200, 200] && snapshot() === $before, $codes);
        };
        $together = function (array ...$list): array {
            $m = curl_multi_init();
            $calls = [];
            foreach ($list as $i => [$address, $t]) {
                curl_multi_add_handle($m, $calls[] = message($address, $t, null, false, $i % 2));
            }
            do {
                curl_multi_exec($m, $running);
                curl_multi_select($m, 0.1);
            } while ($running);
            return array_map(fn ($c) => curl_getinfo($c, CURLINFO_RESPONSE_CODE), $calls);
        };

        $names = ['PAYMOB_API_KEY', 'PAYMOB_PUBLIC_KEY', 'PAYMOB_SECRET_KEY', 'PAYMOB_INTEGRATION_ID', 'PAYMOB_HMAC_SECRET', 'PAYMOB_NOTIFICATION_URL', 'PAYMOB_REDIRECTION_URL'];
        $clear = fn (array $r, string $lang): bool => $r['http'] === 503 && ($r['success'] ?? null) === false && ($r['code'] ?? '') === 'PAYMENT_UNAVAILABLE'
            && $r['message'] === ($lang === 'ar' ? 'الدفع غير متاح حاليًا. طلبك محفوظ، ويمكنك الدفع لاحقًا.' : $r['message_en'])
            && $r['message_en'] === 'Payment is not available yet. Your request is saved, and you can pay later.'
            && !preg_match('/paymob|key|secret|setting|config|http/i', json_encode($r['message'] . $r['message_en'] . json_encode($r['errors'] ?? '')));

        foreach (['first' => 0, 'second' => 1] as $round => $n) {
            $at = ADDRESSES[$n];
            $other = ADDRESSES[1 - $n];
            echo "\nMain address: $at\n";
            $v = $newVendor("pay.$round");
            foreach (['rent', 'order', 'advert'] as $kind) {
                $id = $prepare[$kind]($v);
                echo " $kind\n";
                check("$kind: ready to be paid", $id > 0 && $state($kind, $id) !== [] && $state($kind, $id) != $paid[$kind], $state($kind, $id));

                if ($n === 0) {
                    foreach ($names as $i => $name) {
                        settings([$name => '']);
                        $r = call('GET', '/api/payment/availability');
                        check("no $name: the pages are told that cards are closed, and not why", $r['http'] === 200 && ($r['data'] ?? null) === ['card' => false], $r);
                        $lang = $i % 2 ? 'en' : 'ar';
                        $nothing("$kind: no $name: clear message ($lang), nothing saved", function () use ($press, $kind, $v, $id, $lang, $clear) {
                            $r = $press($kind, $v, $id, ["Cookie: xcity_lang=$lang"]);
                            return ['http' => $clear($r, $lang) ? 200 : 999] + $r;
                        }, [200]);
                    }
                    settings();
                    paymob(function (&$s) {
                        $s['broken'] = true;
                    });
                    $r = $press($kind, $v, $id);
                    check("$kind: Paymob answers with an error: the same message, nothing of its answer", $clear($r, 'ar') || $clear($r, 'en'), $r);
                    paymob(function (&$s) {
                        unset($s['broken']);
                    });
                }

                $r = call('GET', '/api/payment/availability');
                check("$kind: the pages are told that cards are open", ($r['data'] ?? null) === ['card' => true], $r);
                $r = $press($kind, $v, $id);
                check("$kind: the request was kept: pay works now", $r['http'] === 200 && !empty($r['data']['checkout_url']), $r);
                $start = $started($r);
                check("$kind: Paymob got the reference and the amount", $start['paymob_order'] > 0 && $start['cents'] > 0, $start);
                $ok = transaction($start);

                foreach (ADDRESSES as $a) {
                    $s = $a === ADDRESSES[0] ? 'webhook' : 'callback';
                    $nothing("$kind, $s: wrong signature", fn () => send($a, $ok, str_repeat('0', 128)), [401]);
                    $nothing("$kind, $s: no signature", fn () => send($a, $ok, ''), [401]);
                    $nothing("$kind, $s: amount changed after signing", fn () => send($a, ['amount_cents' => 1] + $ok, hash_hmac('sha512', 'x', HMAC)), [401]);
                    $nothing("$kind, $s: signed, but Paymob's record has another amount", function () use ($a, $start) {
                        $t = transaction($start);
                        return send($a, ['amount_cents' => $t['amount_cents'] - 1] + $t);
                    });
                    foreach (['wrong amount' => ['amount_cents' => $start['cents'] - 1], 'wrong currency' => ['currency' => 'USD'], 'another integration' => ['integration_id' => 1],
                        'refunded' => ['is_refunded' => true], 'cancelled' => ['is_voided' => true], 'with an error' => ['error_occured' => true],
                        'unknown payment' => ['order' => ['id' => 5, 'merchant_order_id' => 'RENT-000001-000001-FFFFFFFF']],
                        'unknown advert' => ['order' => ['id' => 5, 'merchant_order_id' => 'AD-000001-000001-FFFFFFFF']],
                        'no reference' => ['order' => ['id' => 5, 'merchant_order_id' => '']]] as $what => $change) {
                        $nothing("$kind, $s: $what", fn () => send($a, transaction($start, $change)));
                    }
                    $nothing("$kind, $s: Paymob does not know it", fn () => send($a, ['id' => 5] + $ok), [503]);
                    $nothing("$kind, $s: no clear result", function () use ($a, $start) {
                        $t = transaction($start);
                        $id = $t['id'];
                        paymob(function (&$s) use ($id) {
                            unset($s['transactions'][$id]['success']);
                        });
                        return send($a, $t);
                    });
                    $nothing("$kind, $s: still pending", fn () => send($a, transaction($start, ['pending' => true, 'success' => false])), [200]);
                }
                if ($kind === 'order') {
                    $nothing('order: the right Paymob order with another reference', fn () => send($at, transaction($start, ['order' => ['id' => $start['paymob_order'], 'merchant_order_id' => 'OTHER-1']])));
                }

                // refused by the bank, twice at each address; then paid with a new try
                $no = transaction($start, ['success' => false]);
                check("$kind: a refused card is recorded", send($at, $no)['http'] === 200 && $state($kind, $id) != $paid[$kind], $state($kind, $id));
                foreach ([$at, $other] as $a) {
                    $nothing("$kind: the refusal repeated at $a", fn () => send($a, $no), [200]);
                }
                $r = $press($kind, $v, $id);
                $start = $started($r);
                $ok = transaction($start);
                check("$kind: pay again after the refusal", $r['http'] === 200, $r);

                if ($n === 0 && $kind === 'rent') {
                    settings(['PAYMOB_HMAC_SECRET' => '']);
                    $nothing('a result while payment is not set up', fn () => send($at, $ok), [503]);
                    settings();
                }
                $r = send($at, $ok, null, $n === 1);
                check("$kind: paid", $r['http'] === 200 && $state($kind, $id) == $paid[$kind], [$r, $state($kind, $id)]);
                foreach ([$at, $other, $at, $other] as $i => $a) {
                    $nothing("$kind: paid, repeated (" . ($i + 1) . ") at $a", fn () => send($a, $ok), [200]);
                }
                $kept("$kind: a second payment for the same thing", transaction($start), $n);
                $nothing("$kind: a late refusal does not undo it", fn () => send($other, transaction($start, ['success' => false])), [200]);
                $nothing("$kind: the old refusal again", fn () => send($other, $no), [200]);
            }
        }

        echo "\nBoth addresses at the same moment\n";
        $v = $newVendor('pay.both');
        foreach (['rent', 'order', 'advert'] as $kind) {
            $id = $prepare[$kind]($v);
            $ok = transaction($started($press($kind, $v, $id)));
            $notes = fn () => (int) row('SELECT COUNT(*) n FROM notifications')['n'];
            $before = $notes();
            $m = curl_multi_init();
            $calls = [];
            for ($i = 0; $i < 6; $i++) {
                curl_multi_add_handle($m, $calls[] = message(ADDRESSES[$i % 2], $ok, null, false, $i % 2));
            }
            do {
                curl_multi_exec($m, $running);
                curl_multi_select($m, 0.1);
            } while ($running);
            $codes = array_map(fn ($c) => curl_getinfo($c, CURLINFO_RESPONSE_CODE), $calls);
            check("$kind: applied once, all answered", $state($kind, $id) == $paid[$kind] && $codes === array_fill(0, 6, 200), [$codes, $state($kind, $id), $notes() - $before]);
            $nothing("$kind: and nothing after it", fn () => send(ADDRESSES[0], $ok), [200]);
        }

        foreach (ADDRESSES as $n => $at) {
            $other = ADDRESSES[1 - $n];
            echo "\nA second card on the same Paymob page: $at\n";
            $a = $newVendor("pay.card$n");
            $b = $newVendor("pay.old$n");
            $d = $newVendor("pay.same$n");
            $e = $newVendor("pay.twice$n");
            foreach (['rent', 'order', 'advert'] as $kind) {
                $id = $prepare[$kind]($a);
                $start = $started($press($kind, $a, $id));
                $no = transaction($start, ['success' => false]);
                $ok = transaction($start);
                check("$kind: first card refused", send($at, $no)['http'] === 200 && $state($kind, $id) != $paid[$kind]);
                $nothing("$kind: another card refused", fn () => send($other, transaction($start, ['success' => false])), [200]);
                check("$kind: the next card is good: paid", ($r = send($at, $ok))['http'] === 200 && $state($kind, $id) == $paid[$kind], [$r, $state($kind, $id)]);
                foreach ([[$other, $ok], [$at, $ok], [$at, $no], [$other, $no], [$at, transaction($start, ['success' => false])]] as $i => [$where, $t]) {
                    $nothing("$kind: repeated or late (" . ($i + 1) . '): stays paid', fn () => send($where, $t), [200]);
                }

                // the refusal of the first card arrives only after the success; and an old page is paid while a new one is open
                $id = $prepare[$kind]($b);
                $old = $started($press($kind, $b, $id));
                send($at, transaction($old, ['success' => false]));
                $new = $started($press($kind, $b, $id));
                check("$kind: a new page was opened", $new['reference'] !== '' && $new['paymob_order'] !== $old['paymob_order'], [$old, $new]);
                check("$kind: paid on the old page: it counts", send($at, transaction($old))['http'] === 200 && $state($kind, $id) == $paid[$kind], $state($kind, $id));
                if ($kind === 'order') {
                    $r = call('GET', "/api/payment/status?order_id=$id", null, $customer);
                    check('order: the customer sees it as paid', strtoupper($r['data']['status']['payment_status_code'] ?? '') === 'PAID', $r);
                }
                check("$kind: the new page is refused later: stays paid", send($other, transaction($new, ['success' => false]))['http'] === 200 && $state($kind, $id) == $paid[$kind], $state($kind, $id));
                $kept("$kind: the new page is paid too", transaction($new), $n);

                $id = $prepare[$kind]($d);
                $start = $started($press($kind, $d, $id));
                $no = transaction($start, ['success' => false]);
                $ok = transaction($start);
                $codes = $together([$at, $no], [$other, $ok], [$other, $no], [$at, $ok]);
                check("$kind: refusal and success at the same moment: paid", $state($kind, $id) == $paid[$kind] && $codes === [200, 200, 200, 200], [$codes, $state($kind, $id)]);

                $id = $prepare[$kind]($e);
                $start = $started($press($kind, $e, $id));
                $two = [transaction($start), transaction($start)];
                $codes = $together([$at, $two[0]], [$other, $two[1]], [$other, $two[0]], [$at, $two[1]]);
                $reviews = (int) row("SELECT COUNT(*) n FROM audit_logs WHERE action = 'payment_review' AND entity_id IN (?, ?)", [$two[0]['id'], $two[1]['id']])['n'];
                $extra = (int) (row("SELECT entity_id n FROM audit_logs WHERE action = 'payment_review' AND entity_id IN (?, ?)", [$two[0]['id'], $two[1]['id']])['n'] ?? 0);
                $listed[$extra] = [$kind, 'paid_twice'];
                check("$kind: two successes at the same moment: one applied, one kept", $state($kind, $id) == $paid[$kind] && $reviews === 1 && $codes === [200, 200, 200, 200], [$codes, $state($kind, $id), $reviews]);
            }
        }

        echo "\nPaid, but there is nothing left to open\n";
        foreach (ADDRESSES as $n => $at) {
            $v = $newVendor("pay.gone$n");
            // first rent: the unit went to somebody else, or the rental was cancelled
            $start = $started($press('rent', $v, $v['rental']));
            if ($n === 0) {
                $pdo->exec("INSERT INTO shop_store_vendor_assignments (store_id, Vendors_com_id, assignment_status, start_date) VALUES ({$v['unit']}, 1, 'ACTIVE', NOW())");
            } else {
                $pdo->exec("UPDATE vendor_store_rentals SET rental_status = 'CANCELLED' WHERE rental_id = {$v['rental']}");
            }
            send($at, transaction($start, ['success' => false]));
            $kept($n === 0 ? 'rent: the unit has another tenant' : 'rent: cancelled rental', transaction($start), $n, $n === 0 ? 'unit_taken' : 'rental_ended');

            $v = $newVendor("pay.end$n");
            send($at, transaction($started($press('rent', $v, $v['rental']))));
            $order = $prepare['order']($v);
            $orderStart = $started($press('order', $v, $order));
            send($at, transaction($orderStart, ['success' => false]));
            $r = call('POST', '/api/customer/orders/cancel', ['order_id' => $order], $customer);
            check('the customer cancels the order after the refusal', row('SELECT order_status s FROM shop_stores_orders WHERE order_id = ?', [$order])['s'] === 'CANCELLED', $r);
            $kept('order: cancelled', transaction($orderStart), $n, 'order_cancelled');
            $prepare['advert']($v);
            $adStart = $started($press('advert', $v, $v['rental']));
            $rentStart = $started($r = $press('rent', $v, $v['rental']));
            check('the next month can be paid', $r['http'] === 200, $r);
            send($at, transaction($rentStart, ['success' => false]));
            send($at, transaction($adStart, ['success' => false]));
            $pdo->exec("UPDATE vendor_store_rentals SET rental_status = 'EXPIRED' WHERE rental_id = {$v['rental']}");
            $kept('rent: expired rental', transaction($rentStart), $n, 'rental_ended');
            $kept('advert: expired rental', transaction($adStart), $n, 'rental_ended');
        }
        foreach (['ar' => 'دفعة تحتاج إلى مراجعة', 'en' => 'A payment needs a check'] as $lang => $title) {
            $mine = call('GET', '/api/notifications', null, $boss, ["Cookie: xcity_lang=$lang"])['data']['notifications'] ?? [];
            check("an admin can read it ($lang)", ($mine[0]['title'] ?? '') === $title && str_contains($mine[0]['message'], 'RENT-') + str_contains($mine[0]['message'], 'AD-') === 1 && ($lang === 'ar' || !preg_match('/\p{Arabic}/u', $mine[0]['message'])), $mine[0] ?? null);
        }

        echo "\nThe admins' list of payments to check\n";
        $list = fn (string $query = '', ?string $token = null) => call('GET', "/api/user/payments/review$query", null, $token);
        $all = [];
        $page = 0;
        do {
            $r = $list('?per_page=7&page=' . ++$page, $boss);
            $all = array_merge($all, $r['data']['payments'] ?? []);
        } while (($r['data']['payments'] ?? []) !== [] && $page < 50);
        $got = [];
        foreach ($all as $p) {
            $got[$p['paymob_transaction_id']] = [$p['kind'], $p['reason_code']];
        }
        $want = $listed;
        ksort($got);
        ksort($want);
        check('every kept payment is there once, over ' . ($page - 1) . ' pages, with its kind and reason; no normal one', count($all) === count($listed) && $r['data']['total'] === count($listed) && $got === $want, [count($all), count($listed), array_diff_key($want, $got), array_diff_key($got, $want)]);
        check('all reasons were seen', count(array_unique(array_column($all, 'reason_code'))) === 4);
        check('newest first', array_column($all, 'id') === (function ($x) { rsort($x); return $x; })(array_column($all, 'id')));
        $sent = json_decode(file_get_contents($stateFile), true)['transactions'];
        $wrong = array_filter($all, fn ($p) => $p['reference'] !== $sent[$p['paymob_transaction_id']]['order']['merchant_order_id'] || (int) round((float) str_replace(',', '', $p['amount']) * 100) !== $sent[$p['paymob_transaction_id']]['amount_cents']
            || $p['currency'] !== 'EGP' || !$p['created_at'] || !$p['store'] || !$p['reason_AR'] || !$p['reason_EN'] || ($p['kind'] === 'order' ? !$p['payer'] : !str_starts_with((string) $p['payer'], 'pay.')));
        check('reference, amount, currency, date, store and name are right', $wrong === [], array_slice($wrong, 0, 2));
        check('nothing else goes out: no card, no signature, no technical reason', array_keys($all[0]) === ['id', 'kind', 'reason_code', 'reason_AR', 'reason_EN', 'amount', 'currency', 'reference', 'paymob_transaction_id', 'payer', 'store', 'created_at']
            && !preg_match('/2346|MasterCard|hmac|attempt|source_data/i', json_encode($all)));
        foreach (['order', 'rent', 'advert'] as $kind) {
            $r = $list("?kind=$kind&per_page=100", $boss);
            check("only $kind", array_unique(array_column($r['data']['payments'] ?? [], 'kind')) === [$kind] && $r['data']['total'] === count(array_filter($listed, fn ($l) => $l[0] === $kind)), $r['data']['total'] ?? $r);
        }
        check('an unknown type is refused', ($r = $list('?kind=x', $boss))['http'] === 422, $r);
        check('odd page numbers do no harm', $list('?page=-5&per_page=99999', $boss)['http'] === 200 && $list('?page=999999', $boss)['data']['payments'] === []);
        $set = $pdo->prepare('UPDATE auth_accounts SET password_hash = ? WHERE username = ?');
        foreach (['test_user_02', 'mall_manager', 'admin001'] as $u) {
            $set->execute([password_hash(PASS, PASSWORD_DEFAULT), $u]);
        }
        $pdo->exec('DELETE FROM auth_rate_limits');
        check('a super admin can read it', $list('', login('admin001'))['http'] === 200);
        foreach (['a vendor' => $v['token'], 'a customer' => $customer, 'staff with role employees' => login('test_user_02'), 'staff without a role' => login('mall_manager')] as $who => $token) {
            $r = $list('', $token);
            check("$who is refused", $token !== '' && $r['http'] === 403 && !isset($r['data']['payments']), $r);
        }
        check('a guest is refused', ($r = $list())['http'] === 401 && !isset($r['data']['payments']), $r);
        check('reading only: other methods do not exist', !in_array(call('POST', '/api/user/payments/review', [], $boss)['http'], [200, 201], true) && !in_array(call('DELETE', '/api/user/payments/review', [], $boss)['http'], [200, 201], true));

        echo "\nPaymob cannot be reached\n";
        proc_terminate($servers[2]);
        proc_close($servers[2]);
        unset($servers[2]);
        $v = $newVendor('pay.down');
        $r = $press('rent', $v, $v['rental']);
        check('clear message', $clear($r, 'ar') || $clear($r, 'en'), $r);
        check('the rental still waits for its payment', row("SELECT r.rental_status s, p.payment_status p FROM vendor_store_rentals r JOIN vendor_store_rent_payments p ON p.rental_id = r.rental_id WHERE r.rental_id = ?", [$v['rental']]) == ['s' => 'APPROVED', 'p' => 'UNPAID']);

        $text = file_get_contents($log . '0') . file_get_contents($log . '1');
        check('the reason is in the server\'s log', str_contains($text, 'Paymob: settings missing: api_key') && str_contains($text, 'Paymob: no connection') && str_contains($text, 'Paymob: REFUND CHECK transaction') && str_contains($text, 'Paymob: HTTP 500'), array_values(array_unique(preg_match_all('~Paymob: .{0,60}~', $text, $y) ? $y[0] : [strlen($text), substr($text, -300)])));
        check('no PHP errors in the log', !preg_match('/PHP (Warning|Notice|Deprecated|Fatal|Parse)/', $text), preg_match('/PHP (Warning|Notice|Deprecated|Fatal|Parse).{0,200}/', $text, $x) ? $x[0] : '');
    } catch (Throwable $e) {
        $failed[] = 'stopped early';
        echo "\nSTOPPED: {$e->getMessage()} (line {$e->getLine()})\n";
    } finally {
        foreach ($servers as $s) {
            proc_terminate($s);
            proc_close($s);
        }
        if ($ownsEnv) {
            unlink("$root/.env");
        }
        if ($ownsDb) {
            $admin->exec('DROP DATABASE ' . DB);
        }
        @unlink($stateFile);
        array_map(fn ($f) => @unlink($f), [$log, $log . '0', $log . '1', $log . '2']);
    }

    echo "\n$passed passed, " . count($failed) . " failed\n" . ($failed ? 'Failed: ' . implode('; ', $failed) . "\n" : '');
    exit($failed ? 1 : 0);
}
