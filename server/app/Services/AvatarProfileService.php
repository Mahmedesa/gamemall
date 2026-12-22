<?php

namespace App\Services;

use App\Core\Database;
use App\Core\Schema;
use App\Models\PlayerProfile;
use RuntimeException;

/**
 * Server copy of the customer's avatar (parity doc, Part B).
 *
 * The document is the app's AvatarProfile (Unity) / xcity_avatar.json, so the
 * web and the phone load the same body, look and outfit on any device.
 * Rule between devices: newest updatedAt wins.
 */
class AvatarProfileService
{
    public const MIGRATION = 'server/database/migrations/2026_12_03_02_player_avatar_profile.up.sql';

    public const MAX_BYTES = 16384;

    /** -1..1 sliders, clamped on save. */
    private const SLIDERS = [
        'muscle', 'shoulders', 'belly', 'arms', 'thighs', 'buttocks', 'cup', 'hipShape',
        'headWidth', 'faceLength', 'jaw', 'chin', 'nose', 'cheeks',
    ];

    /** "#rrggbb" or "" (= keep the model's own colour). */
    private const COLOURS = ['skinColor', 'hairColor', 'shirtColor', 'pantsColor'];

    /** field => [min, max]; 0 or missing means "unknown". */
    private const MEASURES = [
        'heightCm' => [120, 220],
        'weightKg' => [30, 250],
        'chestCm' => [50, 200],
        'waistCm' => [40, 200],
        'hipsCm' => [50, 200],
    ];

    private PlayerProfile $profile;

    public function __construct()
    {
        $this->profile = new PlayerProfile();
    }

    /**
     * GET /api/customer/avatar → the document, or null for a new customer.
     */
    public function get(array $authUser): ?array
    {
        $this->requireMigration();

        $row = $this->profileRow($this->customerId($authUser), false);

        return $row ? $this->decode($row['avatar_profile'] ?? null) : null;
    }

    /**
     * Same starting avatar as defaultProfile() on the web (avatar/avatarApi.js).
     * updatedAt = 1: any avatar the customer already made on a device is newer and wins.
     */
    public static function defaultProfile(string $body): array
    {
        $female = $body === 'female';

        return ['schema' => 1, 'bodyType' => $body, 'heightCm' => $female ? 163 : 175, 'weightKg' => $female ? 58 : 75,
            'chestCm' => 0, 'waistCm' => 0, 'hipsCm' => 0, 'beard' => !$female, 'hat' => false, 'outfit' => '', 'shoes' => '',
            'fitLoose' => 0, 'source' => 'manual', 'updatedAt' => 1];
    }

    /**
     * PUT /api/customer/avatar
     *
     * Returns ['saved' => true, 'profile' => doc] or, when the stored copy is
     * as new or newer, ['saved' => false, 'profile' => stored] (→ 409).
     */
    public function put(array $authUser, string $rawBody): array
    {
        $this->requireMigration();

        if (strlen($rawBody) > self::MAX_BYTES) {
            throw new RuntimeException('Avatar profile must be under 16 KB', 422);
        }

        $doc = json_decode($rawBody, true);

        if (!is_array($doc) || array_is_list($doc)) {
            throw new RuntimeException('Body must be the avatar profile JSON object', 422);
        }

        $doc = $this->validate($doc);

        $json = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        if (strlen($json) > self::MAX_BYTES) {
            throw new RuntimeException('Avatar profile must be under 16 KB', 422);
        }

        $db = Database::connection();
        $customerId = $this->customerId($authUser);
        $row = $this->profileRow($customerId, true);

        // Conditional update: only a newer document replaces the stored one,
        // also when two devices save at the same moment.
        $stmt = $db->prepare(
            'UPDATE shop_player_profiles ' .
            'SET avatar_profile = :doc, avatar_updated_at = :at ' .
            'WHERE player_id = :id AND (avatar_updated_at IS NULL OR avatar_updated_at < :at2)'
        );
        $stmt->execute([
            'doc' => $json,
            'at' => $doc['updatedAt'],
            'at2' => $doc['updatedAt'],
            'id' => $row['player_id'],
        ]);

        if ($stmt->rowCount() === 1) {
            return ['saved' => true, 'profile' => $doc];
        }

        $stored = $this->profile->find($row['player_id']);

        return ['saved' => false, 'profile' => $this->decode($stored['avatar_profile'] ?? null)];
    }

    /**
     * Checks known fields, clamps sliders, keeps unknown fields as they are
     * so a newer client can add fields without a backend change.
     */
    private function validate(array $doc): array
    {
        $bodyType = strtolower((string) ($doc['bodyType'] ?? ''));

        if (!in_array($bodyType, ['male', 'female'], true)) {
            throw new RuntimeException('bodyType must be "male" or "female"', 422);
        }

        $doc['bodyType'] = $bodyType;

        foreach (self::MEASURES as $field => [$min, $max]) {
            if (!array_key_exists($field, $doc) || $doc[$field] === null) {
                continue;
            }

            if (!is_numeric($doc[$field])) {
                throw new RuntimeException("{$field} must be a number", 422);
            }

            $value = (float) $doc[$field];

            if ($value != 0 && ($value < $min || $value > $max)) {
                throw new RuntimeException("{$field} must be between {$min} and {$max} (or 0 for unknown)", 422);
            }

            $doc[$field] = $value;
        }

        foreach (self::SLIDERS as $field) {
            if (!array_key_exists($field, $doc) || $doc[$field] === null) {
                continue;
            }

            if (!is_numeric($doc[$field])) {
                throw new RuntimeException("{$field} must be a number", 422);
            }

            $doc[$field] = max(-1.0, min(1.0, (float) $doc[$field]));
        }

        if (array_key_exists('fitLoose', $doc) && is_numeric($doc['fitLoose'])) {
            $doc['fitLoose'] = max(0.0, min(1.0, (float) $doc['fitLoose']));
        }

        foreach (self::COLOURS as $field) {
            if (!array_key_exists($field, $doc) || $doc[$field] === null || $doc[$field] === '') {
                continue;
            }

            if (!is_string($doc[$field]) || !preg_match('/^#[0-9a-fA-F]{6}$/', $doc[$field])) {
                throw new RuntimeException("{$field} must be a #rrggbb colour or empty", 422);
            }

            $doc[$field] = strtolower($doc[$field]);
        }

        if (array_key_exists('outfit', $doc) && !is_string($doc['outfit'])) {
            throw new RuntimeException('outfit must be a string', 422);
        }

        $updatedAt = $doc['updatedAt'] ?? null;

        if ($updatedAt === null || $updatedAt === 0 || $updatedAt === '') {
            $doc['updatedAt'] = (int) floor(microtime(true) * 1000);
        } elseif (!is_numeric($updatedAt) || (int) $updatedAt <= 0) {
            throw new RuntimeException('updatedAt must be epoch milliseconds', 422);
        } else {
            $doc['updatedAt'] = (int) $updatedAt;
        }

        if (!isset($doc['schema'])) {
            $doc['schema'] = 1;
        }

        return $doc;
    }

    private function decode(?string $json): ?array
    {
        if ($json === null || $json === '') {
            return null;
        }

        $doc = json_decode($json, true);

        return is_array($doc) ? $doc : null;
    }

    private function profileRow(int $customerId, bool $create): ?array
    {
        $row = $this->profile->where('cus_id', '=', $customerId)->first();

        if ($row || !$create) {
            return $row;
        }

        // Same defaults as GameService::getOrCreateProfile.
        $this->profile->create([
            'cus_id' => $customerId,
            'player_level' => 1,
            'xp_id' => null,
            'coins' => 0,
            'gems' => 0,
            'avatar' => null,
        ]);

        return $this->profile->where('cus_id', '=', $customerId)->first();
    }

    private function customerId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'customer' || empty($authUser['customer_id'])) {
            throw new RuntimeException('Only customer accounts have an avatar profile', 403);
        }

        return (int) $authUser['customer_id'];
    }

    private function requireMigration(): void
    {
        Schema::requireColumn('shop_player_profiles', 'avatar_profile', self::MIGRATION);
    }
}
