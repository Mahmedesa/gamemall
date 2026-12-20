<?php
// Usage: sudo -u www-data php /var/www/xcitymall/server/cli/set_password.php <username>
// Sets a new password for one mall login (auth_accounts). Asks for the password without showing it.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../vendor/autoload.php';
Dotenv\Dotenv::createImmutable(dirname(__DIR__))->safeLoad();
$c = require __DIR__ . '/../config/Database.php';
$user = $argv[1] ?? '';
if ($user === '') { fwrite(STDERR, "usage: set_password.php <username>\n"); exit(1); }
$pdo = new PDO("mysql:host={$c['host']};port={$c['port']};dbname={$c['database']};charset=utf8mb4", $c['username'], $c['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$row = $pdo->prepare('SELECT auth_id, account_type FROM auth_accounts WHERE username = ?');
$row->execute([$user]);
$acc = $row->fetch(PDO::FETCH_ASSOC);
if (!$acc) { fwrite(STDERR, "No account named '$user'\n"); exit(1); }
if (!(function_exists('posix_isatty') ? posix_isatty(STDIN) : stream_isatty(STDIN)) && !in_array('--random-password', $argv, true)) {
    fwrite(STDERR, "No terminal: the password would show on screen. Run it with ssh -t (e.g. ssh -t mall@... \"sudo -u www-data php ...\").\n"); exit(1);
}
$ask = function (string $label): string { fwrite(STDOUT, $label); shell_exec('stty -echo'); $v = rtrim((string) fgets(STDIN), "\r\n"); shell_exec('stty echo'); fwrite(STDOUT, "\n"); return $v; };
$p1 = $ask("New password for $user ({$acc['account_type']}): ");
$p2 = $ask('Type it again: ');
if ($p1 === '' || $p1 !== $p2) { fwrite(STDERR, "Passwords empty or not the same. Nothing changed.\n"); exit(1); }
$pdo->prepare('UPDATE auth_accounts SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, last_password_change_at = NOW() WHERE auth_id = ?')
    ->execute([password_hash($p1, PASSWORD_DEFAULT), $acc['auth_id']]);
echo "Password changed for $user.\n";
