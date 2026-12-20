<?php
// Usage: sudo -u www-data php /var/www/xcitymall/server/cli/add_customer.php [--random-password] [--female|--male] <username> [first_name] [last_name]
// Adds a test customer login (same code as /api/auth/register/customer). Asks for the password without showing it,
// or with --random-password sets an unknown one (then set it with cli/set_password.php).
// --female / --male also saves the default avatar of that body (as the avatar editor does for a new customer).
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../vendor/autoload.php';
Dotenv\Dotenv::createImmutable(dirname(__DIR__))->safeLoad();

$args = array_values(array_filter(array_slice($argv, 1), fn($a) => !str_starts_with($a, '--')));
$body = in_array('--female', $argv, true) ? 'female' : (in_array('--male', $argv, true) ? 'male' : null);
$random = in_array('--random-password', $argv, true);
$user = trim($args[0] ?? '');
if ($user === '') { fwrite(STDERR, "usage: add_customer.php <username> [first_name] [last_name]\n"); exit(1); }

if (!(function_exists('posix_isatty') ? posix_isatty(STDIN) : stream_isatty(STDIN)) && !in_array('--random-password', $argv, true)) {
    fwrite(STDERR, "No terminal: the password would show on screen. Run it with ssh -t (e.g. ssh -t mall@... \"sudo -u www-data php ...\").\n"); exit(1);
}
$ask = function (string $label): string { fwrite(STDOUT, $label); shell_exec('stty -echo'); $v = rtrim((string) fgets(STDIN), "\r\n"); shell_exec('stty echo'); fwrite(STDOUT, "\n"); return $v; };
if ($random) { $p1 = $p2 = bin2hex(random_bytes(24)); } else {
    $p1 = $ask("Password for new customer $user: ");
    $p2 = $ask('Type it again: ');
}
if ($p1 === '' || $p1 !== $p2) { fwrite(STDERR, "Passwords empty or not the same. Nothing added.\n"); exit(1); }

try {
    $acc = (new App\Services\AuthService())->registerCustomer([
        'username' => $user,
        'password' => $p1,
        'first_name' => $args[1] ?? $user,
        'last_name' => $args[2] ?? null,
    ]);
    if ($body !== null) {
        // same defaults as the web editor's defaultProfile() (avatar/avatarApi.js)
        $f = $body === 'female';
        $doc = ['schema' => 1, 'bodyType' => $body, 'heightCm' => $f ? 163 : 175, 'weightKg' => $f ? 58 : 75,
            'chestCm' => 0, 'waistCm' => 0, 'hipsCm' => 0, 'beard' => !$f, 'hat' => false, 'outfit' => '', 'shoes' => '',
            'fitLoose' => 0, 'source' => 'manual', 'updatedAt' => (int) round(microtime(true) * 1000)];
        (new App\Services\AvatarProfileService())->put(['account_type' => 'customer', 'customer_id' => $acc['id']], json_encode($doc));
        echo "Avatar: default $body.\n";
    }
    echo "Customer added: {$acc['username']} (customer_id {$acc['id']}).\n";
    if ($random) echo "Set its password with: sudo -u www-data php " . __DIR__ . "/set_password.php {$acc['username']}\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Not added: ' . $e->getMessage() . "\n");
    exit(1);
}
