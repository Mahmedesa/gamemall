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
 */
class PresenceService
{
    public const MIGRATION = 'server/database/migrations/2026_12_20_02_mall_player_presence.up.sql';

    /** A player not heard from for this long has left. */
    private const ALIVE_SECONDS = 8;

    private const MAX_PLAYERS = 50;

    private const STATES = ['idle', 'walk', 'run'];

    public function update(array $authUser, array $body): array
    {
        $this->requireMigration();
        $me = $this->customerId($authUser);
        $db = Database::connection();

        if (!empty($body['leave'])) {
            $db->prepare('DELETE FROM mall_player_presence WHERE customer_id = ?')->execute([$me]);
            return ['players' => []];
        }

        $scene = $this->scene($body['scene'] ?? 'mall');
        $num = static function ($v, float $lim): float {
            $f = is_numeric($v) ? (float) $v : 0.0;
            return max(-$lim, min($lim, $f));
        };
        $state = in_array($body['state'] ?? '', self::STATES, true) ? $body['state'] : 'idle';
        $client = ($body['client'] ?? '') === 'app' ? 'app' : 'web';

        $db->prepare(
            'INSERT INTO mall_player_presence (customer_id, scene, x, y, z, rot_y, state, client)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE scene = VALUES(scene), x = VALUES(x), y = VALUES(y), z = VALUES(z),
                 rot_y = VALUES(rot_y), state = VALUES(state), client = VALUES(client), updated_at = CURRENT_TIMESTAMP(3)'
        )->execute([
            $me, $scene,
            round($num($body['x'] ?? 0, 9999), 2), round($num($body['y'] ?? 0, 9999), 2), round($num($body['z'] ?? 0, 9999), 2),
            round($num($body['rot_y'] ?? 0, 100), 3), $state, $client,
        ]);

        $q = $db->prepare(
            'SELECT p.customer_id, p.x, p.y, p.z, p.rot_y, p.state, p.client,
                    TRIM(CONCAT(COALESCE(c.first_name, \'\'), \' \', COALESCE(c.last_name, \'\'))) AS name,
                    a.username, COALESCE(pp.avatar_updated_at, 0) AS profile_version
               FROM mall_player_presence p
               LEFT JOIN shop_customer c ON c.cus_id = p.customer_id
               LEFT JOIN auth_accounts a ON a.customer_id = p.customer_id AND a.account_type = \'customer\'
               LEFT JOIN shop_player_profiles pp ON pp.cus_id = p.customer_id
              WHERE p.scene = ? AND p.customer_id <> ?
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

        return ['players' => $players];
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
    }
}
