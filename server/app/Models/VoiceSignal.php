<?php

namespace App\Models;

use App\Core\Database;
use PDO;
use RuntimeException;
use Throwable;

class VoiceSignal
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::connection();
    }

    /**
     * Validate authenticated customer.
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
     * Get and validate an active presence owned by this customer.
     */
    private function getOwnedPresence(
        int $presenceId,
        array $identity
    ): array {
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

        $presence = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$presence) {
            throw new RuntimeException(
                'Active voice presence not found.',
                404
            );
        }

        return $presence;
    }

    /**
     * Check whether two presences are allowed to communicate.
     */
    private function validateNearby(
        array $sender,
        array $receiver
    ): void {
        if (
            $sender['scope'] !== $receiver['scope'] ||
            $sender['floor'] !== $receiver['floor'] ||
            (int) ($sender['store_id'] ?? 0) !==
                (int) ($receiver['store_id'] ?? 0)
        ) {
            throw new RuntimeException(
                'Customers are not in the same voice area.',
                403
            );
        }

        $dx = abs((float) $sender['pos_x'] - (float) $receiver['pos_x']);
        $dz = abs((float) $sender['pos_z'] - (float) $receiver['pos_z']);

        if ($dx > 2.5 || $dz > 2.5) {
            throw new RuntimeException(
                'Customer is outside the voice proximity area.',
                403
            );
        }
    }

    /**
     * Send a WebRTC signal to a nearby customer.
     *
     * Supported types: OFFER, ANSWER, ICE.
     */
    public function sendSignal(
        int $senderPresenceId,
        int $receiverPresenceId,
        array $authUser,
        string $signalType,
        array $signalData
    ): int {
        $identity = $this->validateCustomer($authUser);

        if ($senderPresenceId <= 0 || $receiverPresenceId <= 0) {
            throw new RuntimeException('Invalid presence IDs.', 422);
        }

        if ($senderPresenceId === $receiverPresenceId) {
            throw new RuntimeException(
                'Cannot send a signal to yourself.',
                422
            );
        }

        $signalType = strtoupper(trim($signalType));

        if (!in_array($signalType, ['OFFER', 'ANSWER', 'ICE'], true)) {
            throw new RuntimeException('Invalid signal type.', 422);
        }

        if (empty($signalData)) {
            throw new RuntimeException('Signal data is required.', 422);
        }

        $encodedData = json_encode(
            $signalData,
            JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
        );

        if (strlen($encodedData) > 65536) {
            throw new RuntimeException(
                'Signal data is too large.',
                422
            );
        }

        $sender = $this->getOwnedPresence(
            $senderPresenceId,
            $identity
        );

        // Receiver must also have an active presence.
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
            WHERE presence_id = :receiver_id
              AND customer_id != :my_customer_id
              AND mic_enabled = 1
              AND last_seen_at >=
                  UTC_TIMESTAMP(3) - INTERVAL 8 SECOND
            LIMIT 1
        ");

        $stmt->execute([
            ':receiver_id' => $receiverPresenceId,
            ':my_customer_id' => $identity['customer_id'], // the same customer on a second device
        ]);

        $receiver = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$receiver) {
            throw new RuntimeException(
                'Receiver is not currently available.',
                404
            );
        }

        $this->validateNearby($sender, $receiver);

        $stmt = $this->db->prepare("
            INSERT INTO voice_signals (
                sender_presence_id,
                receiver_presence_id,
                signal_type,
                signal_data,
                expires_at
            )
            VALUES (
                :sender_id,
                :receiver_id,
                :signal_type,
                :signal_data,
                UTC_TIMESTAMP(3) + INTERVAL 30 SECOND
            )
        ");

        $stmt->execute([
            ':sender_id' => $senderPresenceId,
            ':receiver_id' => $receiverPresenceId,
            ':signal_type' => $signalType,
            ':signal_data' => $encodedData,
        ]);

        return (int) $this->db->lastInsertId();
    }

    /**
     * Get pending signals addressed to the authenticated customer.
     * Signals are consumed once. No FOR UPDATE: it also locked both customers' presence rows,
     * and two customers asking at the same moment could deadlock. A client asks one at a time.
     */
    public function getPendingSignals(
        int $receiverPresenceId,
        array $authUser
    ): array {
        $identity = $this->validateCustomer($authUser);

        if ($receiverPresenceId <= 0) {
            throw new RuntimeException('Invalid presence ID.', 422);
        }

        $this->getOwnedPresence(
            $receiverPresenceId,
            $identity
        );

        try {
            $this->db->beginTransaction();

            $stmt = $this->db->prepare("
    SELECT
        s.signal_id,
        s.sender_presence_id,
        s.signal_type,
        s.signal_data
    FROM voice_signals s

    INNER JOIN voice_presence sender
        ON sender.presence_id = s.sender_presence_id

    INNER JOIN voice_presence receiver
        ON receiver.presence_id = s.receiver_presence_id

    WHERE s.receiver_presence_id = :receiver_id
      AND s.consumed_at IS NULL
      AND s.expires_at > UTC_TIMESTAMP(3)

      AND sender.mic_enabled = 1
      AND sender.last_seen_at >=
          UTC_TIMESTAMP(3) - INTERVAL 8 SECOND

      AND receiver.mic_enabled = 1
      AND receiver.last_seen_at >=
          UTC_TIMESTAMP(3) - INTERVAL 8 SECOND

      AND sender.scope = receiver.scope
      AND sender.floor = receiver.floor
      AND sender.store_id <=> receiver.store_id

      AND ABS(sender.pos_x - receiver.pos_x) <= 2.5
      AND ABS(sender.pos_z - receiver.pos_z) <= 2.5

    ORDER BY s.signal_id ASC
    LIMIT 100
");

$stmt->execute([
    ':receiver_id' => $receiverPresenceId,
]);

            $signals = $stmt->fetchAll(PDO::FETCH_ASSOC);

            if (empty($signals)) {
                $this->db->commit();
                return [];
            }

            $signalIds = array_map(
                static fn($signal) => (int) $signal['signal_id'],
                $signals
            );

            $placeholders = implode(
                ',',
                array_fill(0, count($signalIds), '?')
            );

            $update = $this->db->prepare("
                UPDATE voice_signals
                SET consumed_at = UTC_TIMESTAMP(3)
                WHERE signal_id IN ($placeholders)
                  AND receiver_presence_id = ?
                  AND consumed_at IS NULL
            ");

            $update->execute([
                ...$signalIds,
                $receiverPresenceId,
            ]);

            $this->db->commit();

            foreach ($signals as &$signal) {
                $decoded = json_decode(
                    $signal['signal_data'],
                    true
                );

                $signal['signal_data'] = $decoded;

                $signal['signal_id'] = (int) $signal['signal_id'];
                $signal['sender_presence_id'] =
                    (int) $signal['sender_presence_id'];
            }

            unset($signal);

            return $signals;

        } catch (Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw $e;
        }
    }

    /**
     * Delete expired and already consumed signals.
     */
    public function cleanupSignals(): int
    {
        $stmt = $this->db->prepare("
            DELETE FROM voice_signals
            WHERE expires_at <= UTC_TIMESTAMP(3)
               OR consumed_at IS NOT NULL
        ");

        $stmt->execute();

        return $stmt->rowCount();
    }
}
