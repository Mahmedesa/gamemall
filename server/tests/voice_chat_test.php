<?php

/**
 * Voice chat backend: microphone presence, who is near, and passing WebRTC messages.
 *
 *   php tests/voice_chat_test.php --dump=path/to/gamemall_final.sql [--mysql=path/to/mysql] [--db-host=localhost --db-port=3306]
 *
 * Creates the scratch database xcity_voice_chat_test and drops it at the end.
 */

use App\Services\VoiceService;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const DB = 'xcity_voice_chat_test';

$opt = getopt('', ['dump:', 'mysql::', 'db-host::', 'db-port::']);
$root = dirname(__DIR__);
$dump = $opt['dump'] ?? '';
$mysql = $opt['mysql'] ?? 'mysql';
$host = $opt['db-host'] ?? 'localhost';
$port = $opt['db-port'] ?? '3306';

if (!is_file($dump)) {
    exit("usage: php tests/voice_chat_test.php --dump=<schema dump.sql>\n");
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

    $voice = new VoiceService();
    $user = fn(int $n): array => ['account_type' => 'customer', 'auth_id' => 900 + $n, 'customer_id' => 800 + $n, 'session_id' => 700 + $n];
    $key = fn(int $n): string => sprintf('00000000-0000-4000-8000-%012d', $n);
    $at = fn(float $x, float $z, array $more = []): array => $more + ['scope' => 'mall', 'floor' => 'ground', 'pos_x' => $x, 'pos_y' => 0, 'pos_z' => $z];
    $start = fn(int $n, array $place): int => $voice->start($user($n), $place + ['client_key' => $key($n)])['presence_id'];
    $code = function (callable $f): int {
        try { $f(); return 0; } catch (RuntimeException $e) { return (int) $e->getCode(); }
    };

    $a = $start(1, $at(0, -50));
    $b = $start(2, $at(2, -49));
    $far = $start(3, $at(30, 0));
    $up = $start(4, $at(0, -50, ['floor' => 'second']));
    $shop = $start(5, $at(0, -50, ['scope' => 'store', 'store_id' => 12]));

    $check('five customers with the microphone on', (int) $one('SELECT COUNT(*) n FROM voice_presence')['n'] === 5);
    $check('starting again with the same key keeps one row', $start(1, $at(0, -50)) === $a && (int) $one('SELECT COUNT(*) n FROM voice_presence')['n'] === 5);
    $near = $voice->nearby($user(1), $a);
    $check('only the customer close by, on the same floor and outside stores, is near', $near['count'] === 1 && (int) $near['customers'][0]['presence_id'] === $b, $near);
    $check('nobody is near for a presence that belongs to someone else', $voice->nearby($user(2), $a)['count'] === 0);

    $twin = $voice->start(['session_id' => 799] + $user(1), $at(0, -50) + ['client_key' => $key(20)])['presence_id'];
    $check('the same customer on a second device is not near themself', !in_array($twin, array_map('intval', array_column($voice->nearby($user(1), $a)['customers'], 'presence_id')), true)
        && $code(fn() => $voice->sendSignal($user(1), $a, $twin, 'OFFER', ['x' => 1])) === 404);
    $voice->stop(['session_id' => 799] + $user(1), $twin);

    $voice->sendSignal($user(1), $a, $b, 'offer', ['sdp' => 'مرحبا']);
    $got = $voice->receiveSignals($user(2), $b);
    $check('a message reaches the customer close by', $got['count'] === 1 && $got['signals'][0]['signal_type'] === 'OFFER' && $got['signals'][0]['signal_data'] === ['sdp' => 'مرحبا'], $got);
    $check('it is delivered once', $voice->receiveSignals($user(2), $b)['count'] === 0);
    $check('no message to someone far away', $code(fn() => $voice->sendSignal($user(1), $a, $far, 'OFFER', ['x' => 1])) === 403);
    $check('no message to another floor', $code(fn() => $voice->sendSignal($user(1), $a, $up, 'OFFER', ['x' => 1])) === 403);
    $check('no message into a store', $code(fn() => $voice->sendSignal($user(1), $a, $shop, 'OFFER', ['x' => 1])) === 403);
    $check('nobody can send or read as someone else', $code(fn() => $voice->sendSignal($user(3), $a, $b, 'OFFER', ['x' => 1])) === 404 && $code(fn() => $voice->receiveSignals($user(3), $b)) === 404);
    $check('unknown message types are refused', $code(fn() => $voice->sendSignal($user(1), $a, $b, 'TEXT', ['x' => 1])) === 422);
    $check('vendors cannot use voice chat', $code(fn() => $voice->start(['account_type' => 'vendor'] + $user(6), $at(0, 0) + ['client_key' => $key(6)])) === 403);
    $check('a wrong place or key is refused', $code(fn() => $start(6, $at(0, 0, ['scope' => 'moon']))) === 422 && $code(fn() => $voice->start($user(6), $at(0, 0) + ['client_key' => 'x'])) === 422);

    $voice->sendSignal($user(1), $a, $b, 'OFFER', ['x' => 1]);
    $poll = $voice->updatePosition($user(2), $b, $at(2, -49, ['poll' => 1]));
    $check('one call updates the place and returns who is near and the messages', $poll['updated'] && count($poll['customers']) === 1 && (int) $poll['customers'][0]['presence_id'] === $a && count($poll['signals']) === 1, $poll);
    $check('a presence the server dropped answers updated = false', $voice->updatePosition($user(2), 999999, $at(2, -49, ['poll' => 1])) === ['updated' => false, 'presence_id' => 999999]);

    $setEnv = function (array $values): void { foreach ($values as $k => $v) { $_ENV[$k] = $v; } };
    $setEnv(['APP_ENV' => 'local', 'VOICE_TURN_URLS' => '', 'VOICE_TURN_SECRET' => '', 'VOICE_TURN_TTL' => '']);
    $check('without TURN: direct calls, on a local server only', $voice->iceServers($user(1)) === ['ice_servers' => [], 'relay_only' => false, 'ttl' => 3600]);
    $setEnv(['APP_ENV' => 'production']);
    $check('a real server without TURN refuses, so no IP address leaks', $code(fn() => $voice->iceServers($user(1))) === 503);
    $setEnv(['VOICE_TURN_URLS' => 'turn:a.test:3478?transport=udp, turn:a.test:3478?transport=tcp', 'VOICE_TURN_SECRET' => 'test-secret', 'VOICE_TURN_TTL' => '600']);
    $ice = $voice->iceServers($user(1));
    $turn = $ice['ice_servers'][0];
    [$expires, $who] = explode(':', $turn['username']);
    $check('TURN: relay only, both addresses, a password coturn accepts that ends in 10 minutes',
        $ice['relay_only'] && count($turn['urls']) === 2 && $turn['urls'][1] === 'turn:a.test:3478?transport=tcp' && $who === '901'
        && abs((int) $expires - time() - 600) <= 2 && $turn['credential'] === base64_encode(hash_hmac('sha1', $turn['username'], 'test-secret', true)), $ice);
    $check('the secret itself is never sent', !str_contains(json_encode($ice), 'test-secret'));

    $voice->updatePosition($user(2), $b, $at(20, -49));
    $check('walking away ends being near', $voice->nearby($user(1), $a)['count'] === 0);

    $voice->updatePosition($user(2), $b, $at(1, -50));
    $voice->sendSignal($user(1), $a, $b, 'ICE', ['c' => 1]);
    $check('switching the microphone off removes the customer and their messages', $voice->stop($user(2), $b)['stopped'] && $voice->nearby($user(1), $a)['count'] === 0 && (int) $one("SELECT COUNT(*) n FROM voice_signals WHERE receiver_presence_id = $b")['n'] === 0);
    $check('nobody can switch off someone else', $voice->stop($user(2), $a)['stopped'] === false);

    $pdo->exec('UPDATE voice_presence SET last_seen_at = UTC_TIMESTAMP(3) - INTERVAL 20 SECOND');
    $new = $start(7, $at(5, 5));
    $check('rows of customers who left are cleaned up at the next start', $one('SELECT COUNT(*) n, MAX(presence_id) id FROM voice_presence') == ['n' => 1, 'id' => $new]);
} catch (Throwable $e) {
    $failed[] = 'stopped early';
    echo "\nSTOPPED: {$e->getMessage()} ({$e->getFile()}:{$e->getLine()})\n";
} finally {
    $admin->exec('DROP DATABASE ' . DB);
}

echo "\n$passed passed, " . count($failed) . " failed\n" . ($failed ? 'Failed: ' . implode('; ', $failed) . "\n" : '');
exit($failed ? 1 : 0);
