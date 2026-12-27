<?php

namespace App\Models;

use App\Core\Database;
use PDO;
use RuntimeException;

class VoicePresence
{
    private PDO $db;

    private const PROXIMITY_RANGE = 2.5;
    private const PRESENCE_TIMEOUT = 8;

    public function __construct()
    {
        $this->db = Database::connection();
    }

    /**
     * Validate authenticated customer identity.
     */
    private function validateCustomer(array $authUser): array
    {
        $authId = (int) ($authUser['auth_id'] ?? 0);
        $customerId = (int) ($authUser['customer_id'] ?? 0);
        $sessionId = (int) ($authUser['session_id'] ?? 0);

        if (
            ($authUser['account_type'] ?? '') !== 'customer' ||
            $authId <= 0 ||
            $customerId <= 0 ||
            $sessionId <= 0
        ) {
            throw new RuntimeException(
                'Only authenticated customers can use voice chat.',
                403
            );
        }

        return [
            'auth_id' => $authId,
            'customer_id' => $customerId,
            'session_id' => $sessionId,
        ];
    }

    /**
     * Validate client UUID.
     */
    private function validateClientKey(string $clientKey): void
    {
        if (
            !preg_match(
                '/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i',
                $clientKey
            )
        ) {
            throw new RuntimeException('Invalid voice client key.', 422);
        }
    }

    /**
     * Validate location data.
     */
    private function validateLocation(array $data): array
    {
        $scope = $data['scope'] ?? null;
        $storeId = isset($data['store_id'])
            ? (int) $data['store_id']
            : null;

        $floor = $data['floor'] ?? null;

        if (!in_array($scope, ['mall', 'store'], true)) {
            throw new RuntimeException('Invalid voice scope.', 422);
        }

        if (!in_array($floor, ['ground', 'second'], true)) {
            throw new RuntimeException('Invalid floor.', 422);
        }

        if ($scope === 'store' && (!$storeId || $storeId <= 0)) {
            throw new RuntimeException(
                'A valid store ID is required.',
                422
            );
        }

        if ($scope === 'mall') {
            $storeId = null;
        }

        $x = filter_var($data['pos_x'] ?? null, FILTER_VALIDATE_FLOAT);
        $y = filter_var($data['pos_y'] ?? null, FILTER_VALIDATE_FLOAT);
        $z = filter_var($data['pos_z'] ?? null, FILTER_VALIDATE_FLOAT);

        if ($x === false || $y === false || $z === false) {
            throw new RuntimeException('Invalid avatar position.', 422);
        }

        $x = (float) $x;
        $y = (float) $y;
        $z = (float) $z;

        if (!is_finite($x) || !is_finite($y) || !is_finite($z)) {
            throw new RuntimeException('Invalid avatar coordinates.', 422);
        }

        return [
            'scope' => $scope,
            'store_id' => $storeId,
            'floor' => $floor,
            'pos_x' => $x,
            'pos_y' => $y,
            'pos_z' => $z,
        ];
    }

    /**
     * Start or refresh voice presence.
     * Called only after the customer enables the microphone.
     */
    public function startPresence(
        array $authUser,
        array $data
    ): int {
        $identity = $this->validateCustomer($authUser);

        $clientKey = trim((string) ($data['client_key'] ?? ''));

        $this->validateClientKey($clientKey);

        $location = $this->validateLocation($data);

        $sql = "
            INSERT INTO voice_presence (
                auth_id,
                customer_id,
                session_id,
                client_key,
                scope,
                store_id,
                floor,
                pos_x,
                pos_y,
                pos_z,
                mic_enabled,
                last_seen_at
            )
            VALUES (
                :auth_id,
                :customer_id,
                :session_id,
                :client_key,
                :scope,
                :store_id,
                :floor,
                :pos_x,
                :pos_y,
                :pos_z,
                1,
                UTC_TIMESTAMP(3)
            )
            ON DUPLICATE KEY UPDATE
                auth_id = VALUES(auth_id),
                customer_id = VALUES(customer_id),
                scope = VALUES(scope),
                store_id = VALUES(store_id),
                floor = VALUES(floor),
                pos_x = VALUES(pos_x),
                pos_y = VALUES(pos_y),
                pos_z = VALUES(pos_z),
                mic_enabled = 1,
                last_seen_at = UTC_TIMESTAMP(3)
        ";

        $stmt = $this->db->prepare($sql);

        $stmt->execute([
            ':auth_id' => $identity['auth_id'],
            ':customer_id' => $identity['customer_id'],
            ':session_id' => $identity['session_id'],
            ':client_key' => $clientKey,
            ':scope' => $location['scope'],
            ':store_id' => $location['store_id'],
            ':floor' => $location['floor'],
            ':pos_x' => $location['pos_x'],
            ':pos_y' => $location['pos_y'],
            ':pos_z' => $location['pos_z'],
        ]);

        $stmt = $this->db->prepare("
            SELECT presence_id
            FROM voice_presence
            WHERE session_id = :session_id
              AND client_key = :client_key
            LIMIT 1
        ");

        $stmt->execute([
            ':session_id' => $identity['session_id'],
            ':client_key' => $clientKey,
        ]);

        $presenceId = $stmt->fetchColumn();

        if (!$presenceId) {
            throw new RuntimeException(
                'Failed to create voice presence.',
                500
            );
        }

        return (int) $presenceId;
    }

    /**
     * Update an existing voice presence location.
     */
    public function updatePosition(
        int $presenceId,
        array $authUser,
        array $data
    ): bool {
        $identity = $this->validateCustomer($authUser);

        if ($presenceId <= 0) {
            throw new RuntimeException('Invalid presence ID.', 422);
        }

        $location = $this->validateLocation($data);

        $sql = "
            UPDATE voice_presence
            SET
                scope = :scope,
                store_id = :store_id,
                floor = :floor,
                pos_x = :pos_x,
                pos_y = :pos_y,
                pos_z = :pos_z,
                last_seen_at = UTC_TIMESTAMP(3)
            WHERE presence_id = :presence_id
              AND auth_id = :auth_id
              AND customer_id = :customer_id
              AND session_id = :session_id
              AND mic_enabled = 1
        ";

        $stmt = $this->db->prepare($sql);

        $stmt->execute([
            ':scope' => $location['scope'],
            ':store_id' => $location['store_id'],
            ':floor' => $location['floor'],
            ':pos_x' => $location['pos_x'],
            ':pos_y' => $location['pos_y'],
            ':pos_z' => $location['pos_z'],
            ':presence_id' => $presenceId,
            ':auth_id' => $identity['auth_id'],
            ':customer_id' => $identity['customer_id'],
            ':session_id' => $identity['session_id'],
        ]);

        return $stmt->rowCount() > 0;
    }

    /**
     * Get nearby customers in the same square 5x5 area,
     * same floor, and same scope/store.
     */
    public function getNearby(
        int $presenceId,
        array $authUser
    ): array {
        $identity = $this->validateCustomer($authUser);

        if ($presenceId <= 0) {
            throw new RuntimeException('Invalid presence ID.', 422);
        }

        // Get the caller's current presence.
        $stmt = $this->db->prepare("
            SELECT
                presence_id,
                scope,
                store_id,
                floor,
                pos_x,
                pos_y,
                pos_z
            FROM voice_presence
            WHERE presence_id = :presence_id
              AND auth_id = :auth_id
              AND customer_id = :customer_id
              AND session_id = :session_id
              AND mic_enabled = 1
              AND last_seen_at >=
                  UTC_TIMESTAMP(3) - INTERVAL 8 SECOND
            LIMIT 1
        ");

        $stmt->execute([
            ':presence_id' => $presenceId,
            ':auth_id' => $identity['auth_id'],
            ':customer_id' => $identity['customer_id'],
            ':session_id' => $identity['session_id'],
        ]);

        $myPresence = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$myPresence) {
            return [];
        }

        // Find other active customers in the same square area.
        $sql = "
            SELECT
                presence_id,
                pos_x,
                pos_y,
                pos_z
            FROM voice_presence
            WHERE presence_id != :my_presence_id
              AND customer_id != :my_customer_id
              AND mic_enabled = 1
              AND scope = :scope
              AND floor = :floor
              AND store_id <=> :store_id
              AND last_seen_at >=
                  UTC_TIMESTAMP(3) - INTERVAL 8 SECOND
              AND ABS(pos_x - :my_x) <= 2.5
              AND ABS(pos_z - :my_z) <= 2.5
        ";

        $stmt = $this->db->prepare($sql);

        $stmt->execute([
            ':my_presence_id' => $presenceId,
            ':my_customer_id' => $identity['customer_id'], // the same customer on a second device
            ':scope' => $myPresence['scope'],
            ':floor' => $myPresence['floor'],
            ':store_id' => $myPresence['store_id'],
            ':my_x' => $myPresence['pos_x'],
            ':my_z' => $myPresence['pos_z'],
        ]);

        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    /**
     * Disable microphone and remove this client's presence.
     */
    public function stopPresence(
        int $presenceId,
        array $authUser
    ): bool {
        $identity = $this->validateCustomer($authUser);

        if ($presenceId <= 0) {
            throw new RuntimeException('Invalid presence ID.', 422);
        }

        $stmt = $this->db->prepare("
            DELETE FROM voice_presence
            WHERE presence_id = :presence_id
              AND auth_id = :auth_id
              AND customer_id = :customer_id
              AND session_id = :session_id
        ");

        $stmt->execute([
            ':presence_id' => $presenceId,
            ':auth_id' => $identity['auth_id'],
            ':customer_id' => $identity['customer_id'],
            ':session_id' => $identity['session_id'],
        ]);

        return $stmt->rowCount() > 0;
    }

    /**
     * Remove stale presence records.
     */
    public function cleanupStalePresence(): int
    {
        $stmt = $this->db->prepare("
            DELETE FROM voice_presence
            WHERE last_seen_at <
                UTC_TIMESTAMP(3) - INTERVAL 8 SECOND
        ");

        $stmt->execute();

        return $stmt->rowCount();
    }
}
