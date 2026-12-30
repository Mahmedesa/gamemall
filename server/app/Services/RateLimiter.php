<?php

namespace App\Services;

use App\Core\ApiException;
use App\Core\Database;
use App\Core\Schema;

/**
 * Counts requests per IP address in fixed time windows (table auth_rate_limits).
 *
 * The address is REMOTE_ADDR, which nginx fills from the real connection.
 * X-Forwarded-For and similar headers are ignored: a client can write anything there.
 * Limits are generous because many phones share one mobile-network address.
 */
class RateLimiter
{
    /** action => [most requests, window in seconds] */
    private const LIMITS = [
        'login' => [30, 900],      // failed sign-ins only: a successful one is given back
        'register' => [20, 3600],  // every sign-up attempt
        'forgot' => [10, 3600],    // every "forgotten password"
        'reset' => [20, 3600],     // every use of a link from the email
    ];

    public function hit(string $action): void
    {
        // Before the migration runs, sign-in must keep working.
        if (!Schema::hasTable('auth_rate_limits')) {
            error_log('auth_rate_limits is missing: sign-in rate limit is off');
            return;
        }

        [$max, $window] = self::LIMITS[$action];
        $now = time();
        $start = $now - ($now % $window);
        $db = Database::connection();

        // hits is set first, so it still sees the old window_start
        $db->prepare(
            'INSERT INTO auth_rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)
             ON DUPLICATE KEY UPDATE
                hits = IF(window_start = VALUES(window_start), hits + 1, 1),
                window_start = VALUES(window_start)'
        )->execute([$this->bucket($action), $start]);

        $stmt = $db->prepare('SELECT hits FROM auth_rate_limits WHERE bucket = ?');
        $stmt->execute([$this->bucket($action)]);

        if (random_int(1, 200) === 1) {
            $db->prepare('DELETE FROM auth_rate_limits WHERE window_start < ?')->execute([$now - 86400]);
        }

        if ((int) $stmt->fetchColumn() > $max) {
            throw new ApiException(
                'TOO_MANY_REQUESTS',
                'محاولات كثيرة جدًا. انتظر قليلًا ثم حاول مرة أخرى.',
                'Too many attempts. Please wait a while and try again.',
                429,
                [],
                $start + $window - $now
            );
        }
    }

    public function giveBack(string $action): void
    {
        if (Schema::hasTable('auth_rate_limits')) {
            Database::connection()->prepare(
                'UPDATE auth_rate_limits SET hits = IF(hits > 0, hits - 1, 0) WHERE bucket = ?'
            )->execute([$this->bucket($action)]);
        }
    }

    private function bucket(string $action): string
    {
        $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
        $packed = @inet_pton($ip);

        // one home or phone owns a whole IPv6 /64
        if ($packed !== false && strlen($packed) === 16) {
            $ip = inet_ntop(substr($packed, 0, 8) . str_repeat("\0", 8)) . '/64';
        }

        return $action . ':' . $ip;
    }
}
