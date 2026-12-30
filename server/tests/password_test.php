<?php

/**
 * Changing the password, a new one by email, and the age and weight of a size, tested
 * over HTTP with a small mail server of its own: no real email is sent.
 *
 *   php tests/password_test.php --dump=path/to/gamemall_final.sql [--port=8096] [--mysql=path/to/mysql] [--db-host=127.0.0.1 --db-port=3399]
 *
 * Creates the scratch database xcity_password_test and removes it at the end. It stops if
 * server/.env exists with other settings.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const DB = 'xcity_password_test';
const PASS = 'Test-Pass-2026';

$opt = getopt('', ['dump:', 'port::', 'mysql::', 'db-host::', 'db-port::']);
$root = dirname(__DIR__);
$port = (int) ($opt['port'] ?? 8096);
$mysql = $opt['mysql'] ?? 'mysql';
$dump = $opt['dump'] ?? '';
$dbHost = $opt['db-host'] ?? 'localhost';
$dbPort = $opt['db-port'] ?? '3306';

if (!is_file($dump)) {
    exit("usage: php tests/password_test.php --dump=<schema dump.sql>\n");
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
$inbox = tempnam(sys_get_temp_dir(), 'inbox');
$smtp = null;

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
        if ($file > "$root/database/migrations/2026_12_20") {
            import($file);
        }
    }
    $pdo = new PDO("mysql:host=$dbHost;port=$dbPort;charset=utf8mb4;dbname=" . DB, 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

    file_put_contents("$root/.env", "DB_HOST=$dbHost\nDB_PORT=$dbPort\nDB_NAME=" . DB . "\nDB_USER=root\nDB_PASSWORD=\n");
    $ownsEnv = true;
    $log = sys_get_temp_dir() . '/xcity_password_test.log';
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

    $env = file_get_contents("$root/.env");
    $change = fn(string $token, string $current, string $new, ?string $again = null) => call('POST', '/api/auth/password/change',
        ['current_password' => $current, 'new_password' => $new, 'new_password_confirmation' => $again ?? $new], $token);

    section('Change password');
    $here = login('customer01')['data']['token'];
    $other = login('customer01')['data']['token'];
    $r = call('POST', '/api/auth/password/change', ['current_password' => PASS, 'new_password' => 'Another-1', 'new_password_confirmation' => 'Another-1']);
    check('not signed in: refused', $r['http'] === 401, $r);
    foreach ([
        'no current password' => ['', 'Another-1', null, 'current_password'],
        'new password too short' => [PASS, '1234567', null, 'new_password'],
        'new password too long' => [PASS, str_repeat('a', 73), null, 'new_password'],
        'the two new ones differ' => [PASS, 'Another-1', 'Another-2', 'new_password_confirmation'],
        'the same as now' => [PASS, PASS, null, 'new_password'],
        'wrong current password' => ['wrong', 'Another-1', null, 'current_password'],
    ] as $name => [$cur, $new, $again, $field]) {
        $r = $change($here, $cur, $new, $again);
        check("refused: $name", $r['http'] === 422 && array_keys($r['errors']) === [$field] && $r['message_en'] !== '', $r);
    }
    check('nothing changed yet, the other device is still signed in', call('GET', '/api/auth/me', null, $other)['http'] === 200);
    $r = $change($here, PASS, 'كلمة سر 1');
    check('changed (Arabic letters and spaces)', $r['http'] === 200, $r);
    check('this device stays signed in', call('GET', '/api/auth/me', null, $here)['http'] === 200);
    check('the other device is signed out', call('GET', '/api/auth/me', null, $other)['http'] === 401);
    check('the old password no longer works, the new one does', login('customer01')['http'] === 401 && login('customer01', 'كلمة سر 1')['http'] === 200);
    $codes = [];
    for ($i = 0; $i < 6; $i++) {
        $codes[] = $change($here, "guess $i", 'Another-1')['http'];
    }
    check('guessing the current password is stopped', $codes === [422, 422, 422, 422, 429, 429], $codes);
    check('then also the right one has to wait', $change($here, 'كلمة سر 1', 'Another-1')['http'] === 429);
    $pdo->exec('UPDATE auth_accounts SET locked_until = NULL, failed_login_attempts = 0');
    $v = login('vendor1')['data']['token'];
    check('a vendor too', $change($v, PASS, 'Vendor-new-1')['http'] === 200 && login('vendor1', 'Vendor-new-1')['http'] === 200);
    $pdo->exec("UPDATE auth_accounts SET status = 'pending' WHERE username = 'vendor1'");
    check('a vendor on hold too', $change($v, 'Vendor-new-1', PASS)['http'] === 200);
    $pdo->exec("UPDATE auth_accounts SET status = 'active' WHERE username = 'vendor1'");

    section('Forgotten password while no email account is set');
    freshLimits();
    check('not offered', call('GET', '/api/auth/password/options')['data'] === ['reset_by_email' => false]);
    check('asking is refused, the same for every email', call('POST', '/api/auth/password/forgot', ['email' => 'nobody@example.com'])['http'] === 503);
    check('a link is refused', call('POST', '/api/auth/password/reset', ['token' => 'x', 'new_password' => 'Another-1', 'new_password_confirmation' => 'Another-1'])['http'] === 503);

    section('Forgotten password by email');
    $mailPort = $port + 3;
    $smtp = proc_open([PHP_BINARY, '-r', <<<'PHP'
        [, $port, $file] = $argv;
        $s = stream_socket_server("tcp://127.0.0.1:$port");
        while (true) {
            if (!$c = @stream_socket_accept($s, 60)) { continue; }
            $data = false;
            fwrite($c, "220 test\r\n");
            while (($l = fgets($c)) !== false) {
                file_put_contents($file, $l, FILE_APPEND);
                if ($data) { if (rtrim($l) === '.') { $data = false; fwrite($c, "250 ok\r\n"); } continue; }
                $w = strtoupper(substr($l, 0, 4));
                if ($w === 'DATA') { $data = true; }
                if ($w === 'QUIT') { break; }
                fwrite($c, match (true) { $w === 'EHLO' => "250-test\r\n250 AUTH LOGIN\r\n", $w === 'AUTH', rtrim($l) === base64_encode('mall@example.com') => "334 x\r\n",
                    rtrim($l) === base64_encode('mail secret') => "235 ok\r\n", $w === 'DATA' => "354 go\r\n", default => "250 ok\r\n" });
            }
            fclose($c);
        }
        PHP, '--', (string) $mailPort, $inbox], [0 => ['pipe', 'r'], 1 => STDOUT, 2 => STDERR], $pipes);
    file_put_contents("$root/.env", $env . "MAIL_HOST=127.0.0.1\nMAIL_PORT=$mailPort\nMAIL_USER=mall@example.com\nMAIL_PASSWORD=\"mail secret\"\nMAIL_FROM=mall@example.com\nAPP_URL=https://mall.example/\n");
    usleep(400000);
    /** The emails sent since the last call: [text, address, username => token]. */
    $mails = function () use ($inbox): array {
        usleep(500000);
        clearstatcache();
        $raw = file_get_contents($inbox);
        file_put_contents($inbox, '');
        $text = preg_match('/base64\r\n\r\n(.*?)\r\n\.\r\n/s', $raw, $m) ? base64_decode($m[1]) : '';
        preg_match('/RCPT TO:<(.*?)>/', $raw, $to);
        preg_match_all('~^(\S+):\nhttps://mall\.example/reset-password#([0-9a-f]{64})$~m', $text, $links);
        return ['count' => substr_count($raw, 'RCPT TO'), 'to' => $to[1] ?? null, 'links' => array_combine($links[1], $links[2]), 'text' => $text];
    };
    $forgot = fn(string $email) => call('POST', '/api/auth/password/forgot', ['email' => $email]);
    $reset = fn(string $token, string $new = 'Fresh-Pass-1') => call('POST', '/api/auth/password/reset', ['token' => $token, 'new_password' => $new, 'new_password_confirmation' => $new]);
    check('now offered', call('GET', '/api/auth/password/options')['data'] === ['reset_by_email' => true]);
    $pdo->exec("UPDATE shop_customer c JOIN auth_accounts a ON a.customer_id = c.cus_id SET c.email = 'both@example.com' WHERE a.username = 'customer01'");
    $pdo->exec("UPDATE shop_vendors_com v JOIN auth_accounts a ON a.vendor_id = v.Vendors_com_id SET v.email = 'Both@example.com' WHERE a.username = 'vendor1'");
    $known = $forgot('BOTH@example.com');
    $m = $mails();
    $names = array_keys($m['links']);
    sort($names);
    check('one email with a link for the customer and one for the vendor', $m['count'] === 1 && $names === ['customer01', 'vendor1'] && strtolower($m['to']) === 'both@example.com', $m);
    $unknown = $forgot('nobody@example.com');
    unset($known['headers'], $unknown['headers']);
    check('an unknown email gets the same answer and no email', $known === $unknown && $known['http'] === 200 && $mails()['count'] === 0, [$known, $unknown]);
    check('a second address in the field is not used', $forgot("both@example.com\r\nRCPT TO:<x@example.com>")['http'] === 200 && $mails()['count'] === 0);
    check('only a hash is saved', !row('SELECT 1 FROM auth_password_resets WHERE token_hash IN (?, ?)', array_values($m['links'])));
    $token = $m['links']['customer01'];
    $open = login('customer01', 'كلمة سر 1')['data']['token'];
    check('a made-up link is refused', $reset(str_repeat('0', 64))['http'] === 410 && $reset('')['http'] === 410);
    $r = $reset($token, 'short');
    check('a bad new password does not use the link up', $r['http'] === 422, $r);
    $r = $reset($token);
    check('the link sets the new password', $r['http'] === 200 && login('customer01', 'Fresh-Pass-1')['http'] === 200, $r);
    check('every device is signed out', call('GET', '/api/auth/me', null, $open)['http'] === 401);
    check('it works only once', $reset($token, 'Fresh-Pass-2')['http'] === 410);
    check('the vendor account did not change', login('vendor1')['http'] === 200);
    $pdo->exec("UPDATE auth_password_resets SET expires_at = NOW() - INTERVAL 1 SECOND WHERE used_at IS NULL");
    check('after 30 minutes the link is refused', $reset($m['links']['vendor1'])['http'] === 410);
    freshLimits();
    $forgot('both@example.com');
    $old = $mails()['links']['vendor1'] ?? '';
    $v = login('vendor1')['data']['token'];
    $change($v, PASS, 'Vendor-new-2');
    check('changing the password ends a link that was still open', $old !== '' && $reset($old)['http'] === 410);
    $forgot('both@example.com');
    $mails();
    $forgot('both@example.com');
    check('at most 3 emails an hour for one account', $mails()['count'] === 0);
    $pdo->exec('DELETE FROM auth_password_resets');
    $pdo->exec("UPDATE auth_accounts SET status = 'suspended' WHERE username IN ('customer01', 'vendor1')");
    $forgot('both@example.com');
    check('a blocked account gets no link', $mails()['count'] === 0);
    freshLimits();
    $codes = [];
    for ($i = 0; $i < 11; $i++) {
        $codes[] = $forgot("nobody$i@example.com")['http'];
    }
    check('asking again and again is stopped', $codes === [...array_fill(0, 10, 200), 429], $codes);

    section('Age and weight of a size');
    $pdo->exec("UPDATE auth_accounts SET status = 'active' WHERE username IN ('customer01', 'vendor1')");
    $v = login('vendor1', 'Vendor-new-2')['data']['token'];
    $product = (int) (row("SELECT p.product_id id FROM shop_vendors_products p JOIN shop_vendors_stores s USING (store_id) JOIN auth_accounts a ON a.vendor_id = s.Vendors_com_id WHERE a.username = 'vendor1' AND p.is_active = 1 LIMIT 1")['id'] ?? 0);
    $save = fn(array $row) => call('POST', '/api/vendor/products/size-chart/save', ['product_id' => $product, 'rows' => [$row]], $v);
    $r = $save(['size_label' => 'M', 'chest_cm' => 100, 'age_from' => 16, 'age_to' => '40', 'weight_from' => 60, 'weight_to' => 75.5]);
    check('saved', $r['http'] === 200, $r);
    $r = call('GET', "/api/products/size-chart?product_id=$product");
    $s = $r['data'][0] ?? $r['data']['rows'][0] ?? $r['data']['size_chart'][0] ?? [];
    check('and shown to everyone', $s && [$s['age_from'], $s['age_to'], $s['weight_from'], $s['weight_to']] == [16, 40, 60, 75.5], $r);
    check('only a weight is enough', $save(['size_label' => 'L', 'weight_from' => 75])['http'] === 200);
    check('from more than to is refused', $save(['size_label' => 'L', 'weight_from' => 80, 'weight_to' => 70])['http'] === 422);
    check('an impossible age is refused', $save(['size_label' => 'L', 'age_to' => 500])['http'] === 422);
    check('an empty size is refused', $save(['size_label' => 'L'])['http'] === 422);

    section('Undo the migrations');
    import("$root/database/migrations/2026_12_31_02_size_age_weight.down.sql");
    import("$root/database/migrations/2026_12_31_01_password_reset.down.sql");
    check('the table is gone and changing the password still works', !row("SHOW TABLES LIKE 'auth_password_resets'") && $change($v, 'Vendor-new-2', PASS)['http'] === 200);
} catch (Throwable $e) {
    $failed[] = 'stopped early';
    echo "\nSTOPPED: {$e->getMessage()} (line {$e->getLine()})\n";
} finally {
    foreach ($servers as $s) {
        proc_terminate($s);
        proc_close($s);
    }
    if ($smtp) {
        proc_terminate($smtp);
        proc_close($smtp);
    }
    @unlink($inbox);
    if ($ownsEnv) {
        unlink("$root/.env");
    }
    if ($ownsDb) {
        $admin->exec('DROP DATABASE ' . DB);
    }
}

echo "\n$passed passed, " . count($failed) . " failed\n" . ($failed ? 'Failed: ' . implode('; ', $failed) . "\n" : '');
exit($failed ? 1 : 0);
