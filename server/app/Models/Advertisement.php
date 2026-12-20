<?php

namespace App\Models;

use App\Core\Database;
use PDO;

class Advertisement
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::connection();
    }

    /**
     * Verify that the vendor has an active assignment
     * for the requested store.
     */
    public function vendorOwnsStore(
        int $storeId,
        int $vendorId
    ): bool {
        $stmt = $this->db->prepare("
            SELECT assignment_id
            FROM shop_store_vendor_assignments
            WHERE store_id = ?
              AND Vendors_com_id = ?
              AND assignment_status = 'ACTIVE'
              AND (
                  end_date IS NULL
                  OR end_date > NOW()
              )
            LIMIT 1
        ");

        $stmt->execute([$storeId, $vendorId]);

        return (bool) $stmt->fetch(PDO::FETCH_ASSOC);
    }

    /**
     * Get an active, valid advertisement subscription.
     */
    public function findActiveSubscription(
        int $subscriptionId,
        int $storeId,
        int $vendorId
    ): ?array {
        $stmt = $this->db->prepare("
            SELECT
                subscription_id,
                store_id,
                Vendors_com_id,
                rental_id,
                subscription_status,
                starts_at,
                ends_at
            FROM store_advertisement_subscriptions
            WHERE subscription_id = ?
              AND store_id = ?
              AND Vendors_com_id = ?
              AND subscription_status = 'ACTIVE'
              AND starts_at IS NOT NULL
              AND starts_at <= NOW()
              AND ends_at IS NOT NULL
              AND ends_at >= NOW()
            LIMIT 1
        ");

        $stmt->execute([
            $subscriptionId,
            $storeId,
            $vendorId
        ]);

        $subscription = $stmt->fetch(PDO::FETCH_ASSOC);

        return $subscription ?: null;
    }

    /**
     * Create a new advertisement awaiting admin review.
     */
    public function create(array $data): int
    {
        $stmt = $this->db->prepare("
            INSERT INTO store_advertisements (
                subscription_id,
                store_id,
                Vendors_com_id,
                title,
                description,
                media_type,
                media_path,
                thumbnail_path,
                content_month,
                moderation_status,
                is_active
            ) VALUES (
                :subscription_id,
                :store_id,
                :vendor_id,
                :title,
                :description,
                :media_type,
                :media_path,
                :thumbnail_path,
                :content_month,
                'PENDING',
                0
            )
        ");

        $stmt->execute([
            'subscription_id' => $data['subscription_id'],
            'store_id' => $data['store_id'],
            'vendor_id' => $data['vendor_id'],
            'title' => $data['title'],
            'description' => $data['description'],
            'media_type' => $data['media_type'],
            'media_path' => $data['media_path'],
            'thumbnail_path' => $data['thumbnail_path'],
            'content_month' => $data['content_month']
        ]);

        return (int) $this->db->lastInsertId();
    }

    /**
     * Get advertisement by ID.
     */
    public function find(int $advertisementId): ?array
    {
        $stmt = $this->db->prepare("
            SELECT *
            FROM store_advertisements
            WHERE advertisement_id = ?
            LIMIT 1
        ");

        $stmt->execute([$advertisementId]);

        $advertisement = $stmt->fetch(PDO::FETCH_ASSOC);

        return $advertisement ?: null;
    }

    /**
 * Get approved and active advertisements for the mall.
 */
public function getActiveMallAdvertisements(): array
{
    $stmt = $this->db->prepare("
        SELECT
            a.advertisement_id,
            a.subscription_id,
            a.store_id,
            a.title,
            a.description,
            a.media_type,
            a.media_path,
            a.thumbnail_path,
            a.content_month,
            a.created_at,
            s.starts_at AS subscription_starts_at,
            s.ends_at AS subscription_ends_at
        FROM store_advertisements a
        INNER JOIN store_advertisement_subscriptions s
            ON s.subscription_id = a.subscription_id
        WHERE a.moderation_status = 'APPROVED'
          AND a.is_active = 1
          AND s.subscription_status = 'ACTIVE'
          AND s.starts_at IS NOT NULL
          AND s.starts_at <= NOW()
          AND s.ends_at IS NOT NULL
          AND s.ends_at >= NOW()
          AND a.content_month = DATE_FORMAT(CURDATE(), '%Y-%m-01')
        ORDER BY a.created_at DESC
    ");

    $stmt->execute();

    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

/**
 * Get synchronized advertisement playback for all mall visitors.
 * The server is the single source of truth.
 */
public function getSynchronizedMallPlayback(): array
{
    try {
        $this->db->beginTransaction();

        // Initialize the shared playback state.
        $this->db->prepare("
            INSERT IGNORE INTO mall_advertisement_playback_states (
                playback_id,
                started_at
            ) VALUES (
                1,
                UTC_TIMESTAMP(3)
            )
        ")->execute();

        // Lock the shared state to prevent concurrent resets.
        $stateStmt = $this->db->prepare("
            SELECT
                playback_id,
                started_at,
                playlist_hash,
                current_advertisement_id,
                TIMESTAMPDIFF(
                    MICROSECOND,
                    started_at,
                    UTC_TIMESTAMP(3)
                ) / 1000000 AS elapsed_seconds,
                DATE_FORMAT(
                    UTC_TIMESTAMP(3),
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS server_time
            FROM mall_advertisement_playback_states
            WHERE playback_id = 1
            LIMIT 1
            FOR UPDATE
        ");

        $stateStmt->execute();
        $state = $stateStmt->fetch(PDO::FETCH_ASSOC);

        if (!$state) {
            throw new \RuntimeException(
                'Could not initialize advertisement playback state'
            );
        }

        // Get the currently eligible advertisements.
        $advertisements = $this->getActiveMallAdvertisements();

        if (empty($advertisements)) {
            $this->db->prepare("
                UPDATE mall_advertisement_playback_states
                SET current_advertisement_id = NULL
                WHERE playback_id = 1
            ")->execute();

            $this->db->commit();

            return [
                'scope' => 'mall',
                'advertisement' => null,
                'position' => 0,
                'playlist_position' => 0,
                'total_duration' => 0,
                'server_time' => $state['server_time']
            ];
        }

        // Assign a fixed playback duration to each media type.
        $totalDuration = 0;

        foreach ($advertisements as &$advertisement) {
            $mediaType = strtoupper(
                $advertisement['media_type'] ?? ''
            );

            if ($mediaType === 'IMAGE') {
                $duration = 3;
            } elseif ($mediaType === 'VIDEO') {
                $duration = 30;
            } else {
                throw new \RuntimeException(
                    'Unsupported advertisement media type'
                );
            }

            $advertisement['duration'] = $duration;
            $totalDuration += $duration;
        }

        unset($advertisement);

        // Generate a stable hash for the current playlist.
        $playlistData = [];

        foreach ($advertisements as $advertisement) {
            $playlistData[] = [
                'id' => (int) $advertisement['advertisement_id'],
                'media_type' => $advertisement['media_type'],
                'media_path' => $advertisement['media_path'],
                'duration' => $advertisement['duration']
            ];
        }

        $playlistHash = hash(
            'sha256',
            json_encode(
                $playlistData,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
            )
        );

        // Reset the shared timeline only when the playlist changes.
        if (
            empty($state['started_at']) ||
            $state['playlist_hash'] !== $playlistHash
        ) {
            $this->db->prepare("
                UPDATE mall_advertisement_playback_states
                SET
                    started_at = UTC_TIMESTAMP(3),
                    playlist_hash = ?,
                    current_advertisement_id = NULL
                WHERE playback_id = 1
            ")->execute([$playlistHash]);

            $elapsed = 0;

            $timeStmt = $this->db->query("
                SELECT DATE_FORMAT(
                    UTC_TIMESTAMP(3),
                    '%Y-%m-%d %H:%i:%s.%f'
                ) AS server_time
            ");

            $state['server_time'] = $timeStmt->fetchColumn();
        } else {
            $elapsed = max(
                0,
                (float) $state['elapsed_seconds']
            );
        }

        // Calculate the shared position in the playlist.
        $playlistPosition = fmod(
            $elapsed,
            $totalDuration
        );

        $remainingPosition = $playlistPosition;
        $currentAdvertisement = null;
        $advertisementPosition = 0;

        foreach ($advertisements as $advertisement) {
            if ($remainingPosition < $advertisement['duration']) {
                $currentAdvertisement = $advertisement;
                $advertisementPosition = $remainingPosition;
                break;
            }

            $remainingPosition -= $advertisement['duration'];
        }

        // Safety fallback.
        if (!$currentAdvertisement) {
            $currentAdvertisement = $advertisements[0];
            $advertisementPosition = 0;
        }

        // Save the currently playing advertisement ID.
        $this->db->prepare("
            UPDATE mall_advertisement_playback_states
            SET current_advertisement_id = ?
            WHERE playback_id = 1
        ")->execute([
            $currentAdvertisement['advertisement_id']
        ]);

        $this->db->commit();

        return [
            'scope' => 'mall',
            'advertisement' => $currentAdvertisement,
            'position' => round($advertisementPosition, 3),
            'playlist_position' => round($playlistPosition, 3),
            'total_duration' => $totalDuration,
            'server_time' => $state['server_time']
        ];

    } catch (\Throwable $e) {
        if ($this->db->inTransaction()) {
            $this->db->rollBack();
        }

        throw $e;
    }
}

/**
 * Get advertisements waiting for admin review.
 */
public function getPendingAdvertisements(): array
{
    $stmt = $this->db->prepare("
        SELECT
            a.advertisement_id,
            a.subscription_id,
            a.store_id,
            a.Vendors_com_id,
            a.title,
            a.description,
            a.media_type,
            a.media_path,
            a.created_at
        FROM store_advertisements a
        WHERE a.moderation_status = 'PENDING'
        ORDER BY a.created_at ASC
    ");

    $stmt->execute();

    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

/**
 * Update moderation status only when advertisement is pending.
 */
public function updateModerationStatus(
    int $advertisementId,
    string $status
): bool {
    if (!in_array($status, ['APPROVED', 'REJECTED'], true)) {
        throw new \RuntimeException('Invalid moderation status', 422);
    }

    $stmt = $this->db->prepare("
        UPDATE store_advertisements
        SET
            moderation_status = ?,
            is_active = ?
        WHERE advertisement_id = ?
          AND moderation_status = 'PENDING'
    ");

    $stmt->execute([
        $status,
        $status === 'APPROVED' ? 1 : 0,
        $advertisementId
    ]);

    return $stmt->rowCount() === 1;
}
}
