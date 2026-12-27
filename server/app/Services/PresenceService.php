<?php

namespace App\Services;

use App\Core\Database;
use App\Core\Schema;
use PDO;
use RuntimeException;

/**
 * Other customers in the mall (web and app see each other).
 *
 * Each client posts its own position about once a second and gets back everyone
 * else in the same scene (the mall, or the same store) seen in the last few seconds.
 * The avatar look is not sent every time: each player carries a profile version,
 * and a client fetches the look (avatars()) only for players it has not seen at
 * that version.
 *
 * One account can be open on two devices. The one the customer moved last leads
 * (column device); the other gets that place back as "me" and follows it. The row
 * stays when the customer leaves, so the next visit starts at the same spot;
 * signing out removes it.
 */
class PresenceService
{
    public const MIGRATION = 'server/database/migrations/2026_12_20_02_mall_player_presence.up.sql';
    public const DEVICE_MIGRATION = 'server/database/migrations/2026_12_27_01_presence_device.up.sql';

    /** A player not heard from for this long has left. */
    private const ALIVE_SECONDS = 8;

    /** The leading device posts at least every 3 seconds; later than this it is gone. */
    private const SILENT_SECONDS = 4;

    private const MAX_PLAYERS = 50;

    private const STATES = ['idle', 'walk', 'run'];

    public function update(array $authUser, array $body): array
    {
        $this->requireMigration();
        $me = $this->customerId($authUser);
        $db = Database::connection();

        $client = ($body['client'] ?? '') === 'app' ? 'app' : 'web';
        $device = $this->device($body['device'] ?? null, $client);

        if (!empty($body['leave'])) {
            // hidden from the others at once; the place is kept for the next visit
            $db->prepare('UPDATE mall_player_presence SET present = 0 WHERE customer_id = ? AND device = ?')
                ->execute([$me, $device]);
            return ['players' => []];
        }

        $scene = $this->scene($body['scene'] ?? 'mall');
        $num = static function ($v, float $lim): float {
            $f = is_numeric($v) ? (float) $v : 0.0;
            return max(-$lim, min($lim, $f));
        };
        $state = in_array($body['state'] ?? '', self::STATES, true) ? $body['state'] : 'idle';
        // apps from before the two-device rule do not send "input": walking is input
        $input = array_key_exists('input', $body) ? !empty($body['input']) : $state !== 'idle';

        $view = is_numeric($body['view'] ?? null) ? round($num($body['view'], 100), 3) : null;

        $place = [
            $scene,
            round($num($body['x'] ?? 0, 9999), 2), round($num($body['y'] ?? 0, 9999), 2), round($num($body['z'] ?? 0, 9999), 2),
            round($num($body['rot_y'] ?? 0, 100), 3), $state, $client, $device, $view,
        ];

        // in one statement, so two devices posting together cannot undo each other
        $write = $db->prepare(
            'UPDATE mall_player_presence
                SET scene = ?, x = ?, y = ?, z = ?, rot_y = ?, state = ?, client = ?, device = ?, view = ?,
                    present = 1, updated_at = CURRENT_TIMESTAMP(3)
              WHERE customer_id = ?
                AND (? = 1 OR device = ?)'
        );
        $write->execute([...$place, $me, $input ? 1 : 0, $device]);

        if ($write->rowCount() === 0) {
            $db->prepare(
                'INSERT IGNORE INTO mall_player_presence (scene, x, y, z, rot_y, state, client, device, view, customer_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([...$place, $me]);

            // the leader is gone but this device still stands there: stay visible to the others
            $db->prepare(
                'UPDATE mall_player_presence SET present = 1, state = \'idle\', updated_at = CURRENT_TIMESTAMP(3)
                  WHERE customer_id = ? AND device <> ?
                    AND (present = 0 OR updated_at <= NOW(3) - INTERVAL ' . self::SILENT_SECONDS . ' SECOND)'
            )->execute([$me, $device]);
        }

        $q = $db->prepare(
            'SELECT p.customer_id, p.x, p.y, p.z, p.rot_y, p.state, p.client,
                    TRIM(CONCAT(COALESCE(c.first_name, \'\'), \' \', COALESCE(c.last_name, \'\'))) AS name,
                    a.username, COALESCE(pp.avatar_updated_at, 0) AS profile_version
               FROM mall_player_presence p
               LEFT JOIN shop_customer c ON c.cus_id = p.customer_id
               LEFT JOIN auth_accounts a ON a.customer_id = p.customer_id AND a.account_type = \'customer\'
               LEFT JOIN shop_player_profiles pp ON pp.cus_id = p.customer_id
              WHERE p.scene = ? AND p.customer_id <> ? AND p.present = 1
                AND p.updated_at > NOW(3) - INTERVAL ' . self::ALIVE_SECONDS . ' SECOND
              ORDER BY p.updated_at DESC
              LIMIT ' . self::MAX_PLAYERS
        );
        $q->execute([$scene, $me]);

        $players = [];
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $players[] = [
                'id' => (int) $r['customer_id'],
                'name' => $r['name'] !== '' ? $r['name'] : (string) $r['username'],
                'x' => (float) $r['x'], 'y' => (float) $r['y'], 'z' => (float) $r['z'],
                'rot_y' => (float) $r['rot_y'],
                'state' => $r['state'],
                'client' => $r['client'],
                'v' => (int) $r['profile_version'],
            ];
        }

        $row = $this->row($me);

        return [
            'players' => $players,
            'me' => $row ? $this->place($row) + ['mine' => $row['device'] === $device] : null,
        ];
    }

    /** Where the customer is, or was when they left; null after signing out. */
    public function position(array $authUser): array
    {
        $this->requireMigration();
        $row = $this->row($this->customerId($authUser));

        return ['position' => $row ? $this->place($row) + ['live' => (bool) $row['live']] : null];
    }

    /** Signing out: the next visit starts at the main door. */
    public static function forget(int $customerId): void
    {
        if (Schema::hasTable('mall_player_presence')) {
            Database::connection()->prepare('DELETE FROM mall_player_presence WHERE customer_id = ?')->execute([$customerId]);
        }
    }

    private function row(int $customerId): ?array
    {
        $q = Database::connection()->prepare(
            'SELECT scene, x, y, z, rot_y, view, state, client, device,
                    (present = 1 AND updated_at > NOW(3) - INTERVAL ' . self::ALIVE_SECONDS . ' SECOND) AS live
               FROM mall_player_presence WHERE customer_id = ?'
        );
        $q->execute([$customerId]);

        return $q->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    private function place(array $row): array
    {
        return [
            'scene' => $row['scene'],
            'x' => (float) $row['x'], 'y' => (float) $row['y'], 'z' => (float) $row['z'],
            'rot_y' => (float) $row['rot_y'],
            'view' => $row['view'] === null ? null : (float) $row['view'],
            'state' => $row['live'] ? $row['state'] : 'idle',
            'client' => $row['client'],
        ];
    }

    private function device($raw, string $client): string
    {
        if ($raw === null || $raw === '') {
            return "old-$client";
        }
        if (!is_string($raw) || !preg_match('/^[A-Za-z0-9-]{8,40}$/', $raw)) {
            throw new RuntimeException('device must be 8 to 40 letters, digits or dashes', 422);
        }

        return $raw;
    }

    /** Avatar looks of up to 20 customers: {id: profile document or null}. */
    public function avatars(array $authUser, string $ids): array
    {
        $this->customerId($authUser);
        $list = array_slice(array_values(array_unique(array_filter(array_map('intval', explode(',', $ids))))), 0, 20);
        if (!$list) {
            return [];
        }

        $in = implode(',', array_fill(0, count($list), '?'));
        $q = Database::connection()->prepare("SELECT cus_id, avatar_profile FROM shop_player_profiles WHERE cus_id IN ($in)");
        $q->execute($list);

        $out = array_fill_keys(array_map('strval', $list), null);
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $doc = json_decode((string) $r['avatar_profile'], true);
            $out[(string) $r['cus_id']] = is_array($doc) ? $doc : null;
        }

        return $out;
    }

    private function scene($raw): string
    {
        $raw = (string) $raw;
        if ($raw === 'mall') {
            return 'mall';
        }
        if (preg_match('/^store:(\d{1,9})$/', $raw, $m)) {
            return 'store:' . (int) $m[1];
        }
        throw new RuntimeException('scene must be "mall" or "store:<id>"', 422);
    }

    private function customerId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'customer' || empty($authUser['customer_id'])) {
            throw new RuntimeException('Only customers walk in the mall', 403);
        }

        return (int) $authUser['customer_id'];
    }

    private function requireMigration(): void
    {
        Schema::requireTable('mall_player_presence', self::MIGRATION);
        Schema::requireColumn('mall_player_presence', 'device', self::DEVICE_MIGRATION);
    }
}
