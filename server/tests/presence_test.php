<?php

/**
 * Mall presence: one account on two devices, the saved place, leaving and signing out.
 *
 *   php tests/presence_test.php --dump=path/to/schema.sql [--mysql=path/to/mysql] [--db-host=localhost --db-port=3306]
 *
 * Creates the scratch database xcity_presence_test and drops it at the end.
 */

use App\Core\Auth;
use App\Services\PresenceService;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const DB = 'xcity_presence_test';

$opt = getopt('', ['dump:', 'mysql::', 'db-host::', 'db-port::']);
$root = dirname(__DIR__);
$dump = $opt['dump'] ?? '';
$mysql = $opt['mysql'] ?? 'mysql';
$host = $opt['db-host'] ?? 'localhost';
$port = $opt['db-port'] ?? '3306';

if (!is_file($dump)) {
    exit("usage: php tests/presence_test.php --dump=<schema dump.sql>\n");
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

$import = function (string $file) use ($mysql, $host, $port): void {
    $p = proc_open([$mysql, '-uroot', "-h$host", "-P$port", '--default-character-set=utf8mb4', DB], [0 => ['file', $file, 'r'], 1 => STDOUT, 2 => STDERR], $pipes);
    if (proc_close($p) !== 0) {
        throw new RuntimeException("Could not import $file");
    }
};

try {
    $import($dump);
    $pdo = new PDO("mysql:host=$host;port=$port;charset=utf8mb4;dbname=" . DB, 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $pdo->exec('DROP TABLE IF EXISTS mall_player_presence');
    $dir = "$root/database/migrations";
    $import("$dir/2026_12_20_02_mall_player_presence.up.sql");
    $before = $pdo->query('SHOW COLUMNS FROM mall_player_presence')->fetchAll();
    $import("$dir/2026_12_27_01_presence_device.up.sql");
    $import("$dir/2026_12_27_01_presence_device.down.sql");
    $check('the down migration undoes the up migration', $pdo->query('SHOW COLUMNS FROM mall_player_presence')->fetchAll() === $before);
    $import("$dir/2026_12_27_01_presence_device.up.sql");

    $s = new PresenceService();
    $user = fn(int $n): array => ['account_type' => 'customer', 'customer_id' => 900000 + $n];
    $post = fn(int $n, string $device, float $x, bool $input, array $more = []): array =>
        $s->update($user($n), $more + ['scene' => 'mall', 'x' => $x, 'z' => 20, 'state' => $input ? 'walk' : 'idle', 'device' => $device, 'input' => $input]);
    $age = fn(int $sec) => $pdo->exec("UPDATE mall_player_presence SET updated_at = NOW(3) - INTERVAL $sec SECOND");
    $code = function (callable $f): int {
        try { $f(); return 0; } catch (RuntimeException $e) { return (int) $e->getCode(); }
    };
    $phone = 'phone-0000001'; $web = 'web-000000001';

    $check('no saved place at first', $s->position($user(1)) === ['position' => null]);
    $r = $post(1, $phone, 1, false);
    $check('the first device leads without moving', $r['me']['mine'] === true && $r['me']['x'] === 1.0, $r);
    $r = $post(1, $web, 9, false);
    $check('a second device that stands still gets the first one\'s place', $r['me']['mine'] === false && $r['me']['x'] === 1.0, $r);
    $r = $post(1, $phone, 3, true);
    $check('the phone walks', $r['me']['mine'] && $r['me']['x'] === 3.0, $r);
    $r = $post(1, $web, 1, false);
    $check('the web gets the new place and the walking state', !$r['me']['mine'] && $r['me']['x'] === 3.0 && $r['me']['state'] === 'walk', $r);
    $r = $post(1, $web, 5, true);
    $check('moving on the web takes the lead', $r['me']['mine'] && $r['me']['x'] === 5.0, $r);
    $r = $post(1, $phone, 3, false);
    $check('the phone now follows', !$r['me']['mine'] && $r['me']['x'] === 5.0, $r);
    $r = $post(1, $web, 5, true, ['scene' => 'store:12']);
    $r = $post(1, $phone, 3, false);
    $check('going into a shop is followed too', $r['me']['scene'] === 'store:12', $r);

    $r = $post(2, 'other-00000001', 0, false);
    $check('others do not see someone who is in a shop', $r['players'] === [], $r);
    $post(1, $web, 6, true);
    $r = $post(2, 'other-00000001', 0, false);
    $check('others see one avatar at the leader\'s place', count($r['players']) === 1 && $r['players'][0]['x'] === 6.0, $r);

    $s->update($user(1), ['leave' => true, 'device' => $phone]);
    $check('closing the device that follows changes nothing', count($post(2, 'other-00000001', 0, false)['players']) === 1);
    $s->update($user(1), ['leave' => true, 'device' => $web]);
    $check('closing the device that leads hides the avatar at once', $post(2, 'other-00000001', 0, false)['players'] === []);
    $p = $s->position($user(1))['position'];
    $check('the place is kept after closing', $p['x'] === 6.0 && $p['live'] === false, $p);
    $r = $post(1, $phone, 6.5, false);
    $check('the device that is still open keeps the avatar visible, at the same place', !$r['me']['mine'] && $r['me']['x'] === 6.0 && $r['me']['state'] === 'idle' && $s->position($user(1))['position']['live'], $r);
    $check('and the others see it', count($post(2, 'other-00000001', 0, false)['players']) === 1);
    $age(86400 * 30);
    $p = $s->position($user(1))['position'];
    $check('the place is still there a month later', $p['x'] === 6.0 && $p['live'] === false && $p['state'] === 'idle', $p);
    $r = $post(1, 'tab-0000000001', 0, false);
    $check('a page opened later does not overwrite the place by standing still', !$r['me']['mine'] && $r['me']['x'] === 6.0, $r);
    $r = $post(1, 'tab-0000000001', 7, true, ['view' => 1.25]);
    $check('its first step does, and the view is kept', $r['me']['mine'] && $r['me']['x'] === 7.0 && $r['me']['view'] === 1.25, $r);

    $old = fn(string $client, float $x, string $state): array => $s->update($user(3), ['scene' => 'mall', 'x' => $x, 'z' => 0, 'state' => $state, 'client' => $client]);
    $old('app', 1, 'walk');
    $r = $s->update($user(3), ['scene' => 'mall', 'x' => 9, 'z' => 0, 'state' => 'walk', 'device' => $web, 'input' => true]);
    $check('the new website takes the lead from an app without the new fields', $r['me']['mine'], $r);
    $r = $old('app', 1, 'idle');
    $check('that app standing still does not pull the avatar back', $r['me']['x'] === 9.0, $r);
    $r = $old('app', 2, 'walk');
    $check('that app walking does lead', $r['me']['x'] === 2.0, $r);
    $check('an old client sends no view', $r['me']['view'] === null, $r);
    $s->update($user(3), ['leave' => true, 'client' => 'app']);
    $check('leaving with that app keeps the place', $s->position($user(3))['position']['x'] === 2.0);

    $check('a wrong device text is refused', $code(fn() => $post(1, 'x y', 1, true)) === 422);
    $check('vendors are refused', $code(fn() => $s->position(['account_type' => 'vendor'])) === 403);

    // signing out through Auth::logout, as POST /api/auth/logout does
    $acc = $pdo->query("SELECT auth_id, customer_id FROM auth_accounts WHERE customer_id IS NOT NULL LIMIT 1")->fetch();
    if (!$acc) {
        $pdo->exec("SET FOREIGN_KEY_CHECKS = 0");
        $pdo->exec("INSERT INTO auth_accounts (username, password_hash, account_type, customer_id, status) VALUES ('presence_test', 'x', 'customer', 900009, 'active')");
        $acc = ['auth_id' => $pdo->lastInsertId(), 'customer_id' => 900009];
    }
    $q = $pdo->prepare('INSERT INTO auth_sessions (auth_id, session_token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 1 DAY)');
    $q->execute([$acc['auth_id'], hash('sha256', 'test-token')]);
    $me = ['account_type' => 'customer', 'customer_id' => (int) $acc['customer_id']];
    $s->update($me, ['x' => 4, 'z' => 4, 'device' => $web, 'input' => true]);
    $_SERVER['HTTP_AUTHORIZATION'] = 'Bearer test-token';
    $check('signing out clears the saved place', $s->position($me)['position'] !== null && Auth::logout() && $s->position($me)['position'] === null);
    $check('and nobody else\'s', $s->position($user(1))['position'] !== null);
} catch (Throwable $e) {
    $failed[] = 'stopped early';
    echo "\nSTOPPED: {$e->getMessage()} ({$e->getFile()}:{$e->getLine()})\n";
} finally {
    $admin->exec('DROP DATABASE ' . DB);
}

echo "\n$passed passed, " . count($failed) . " failed\n" . ($failed ? 'Failed: ' . implode('; ', $failed) . "\n" : '');
exit($failed ? 1 : 0);
