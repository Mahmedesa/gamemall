<?php

namespace App\Models;

use App\Core\Database;
use PDO;
use RuntimeException;
use Throwable;

class AudioTrack
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::connection();
    }

    public function allByScope(string $scope, ?int $storeId = null): array
    {
        $sql = "
            SELECT
                track_id,
                scope,
                store_id,
                title,
                file_path,
                duration,
                sort_order,
                is_active,
                created_at,
                updated_at
            FROM audio_tracks
            WHERE scope = :scope
        ";

        $params = ['scope' => $scope];

        if ($scope === 'store') {
            $sql .= " AND store_id = :store_id";
            $params['store_id'] = $storeId;
        } else {
            $sql .= " AND store_id IS NULL";
        }

        $sql .= " ORDER BY sort_order ASC, track_id ASC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);

        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    public function find(int $trackId): ?array
    {
        $stmt = $this->db->prepare("
            SELECT *
            FROM audio_tracks
            WHERE track_id = ?
            LIMIT 1
        ");

        $stmt->execute([$trackId]);

        $track = $stmt->fetch(PDO::FETCH_ASSOC);

        return $track ?: null;
    }


/**
 * Update only the extracted duration of an audio track.
 */
public function updateDuration(int $trackId, int $duration): bool
{
    if ($trackId <= 0 || $duration <= 0) {
        throw new RuntimeException('Invalid track ID or duration', 422);
    }

    $stmt = $this->db->prepare("
        UPDATE audio_tracks
        SET duration = ?
        WHERE track_id = ?
    ");

    return $stmt->execute([$duration, $trackId]);
}


    public function create(array $data): int
    {
        $stmt = $this->db->prepare("
            INSERT INTO audio_tracks (
                scope,
                store_id,
                title,
                file_path,
                duration,
                sort_order,
                is_active
            ) VALUES (
                :scope,
                :store_id,
                :title,
                :file_path,
                :duration,
                :sort_order,
                :is_active
            )
        ");

        $stmt->execute([
            'scope' => $data['scope'],
            'store_id' => $data['store_id'],
            'title' => $data['title'],
            'file_path' => $data['file_path'],
            'duration' => $data['duration'],
            'sort_order' => $data['sort_order'],
            'is_active' => $data['is_active'],
        ]);

        return (int) $this->db->lastInsertId();
    }

    public function update(int $trackId, array $data): bool
    {
        $allowed = ['title', 'sort_order', 'is_active'];

        $sets = [];
        $params = ['track_id' => $trackId];

        foreach ($allowed as $field) {
            if (array_key_exists($field, $data)) {
                $sets[] = "{$field} = :{$field}";
                $params[$field] = $data[$field];
            }
        }

        if (!$sets) {
            return false;
        }

        $sql = "
            UPDATE audio_tracks
            SET " . implode(', ', $sets) . "
            WHERE track_id = :track_id
        ";

        $stmt = $this->db->prepare($sql);

        return $stmt->execute($params);
    }

    public function delete(int $trackId): bool
    {
        $stmt = $this->db->prepare("
            DELETE FROM audio_tracks
            WHERE track_id = ?
        ");

        return $stmt->execute([$trackId]);
    }

    public function vendorOwnsStore(int $storeId, int $vendorId): bool
    {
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
     * Get synchronized playback state.
     *
     * The server is the single source of truth.
     * All clients in the same scope receive the same track and position.
     */
    public function getSynchronizedPlayback(
        string $scope,
        ?int $storeId = null
    ): array {
        if (!in_array($scope, ['mall', 'store'], true)) {
            throw new RuntimeException(
                'Invalid audio scope',
                422
            );
        }

        if ($scope === 'store' && (!$storeId || $storeId <= 0)) {
            throw new RuntimeException(
                'A valid store_id is required',
                422
            );
        }

        if ($scope === 'mall') {
            $storeId = null;
        }

        try {
            $this->db->beginTransaction();

            /*
             * Create the shared playback row if it does not exist.
             * The unique key on (scope, store_key) prevents duplicates.
             */
            $insert = $this->db->prepare("
                INSERT IGNORE INTO audio_playback_states (
                    scope,
                    store_id,
                    started_at
                ) VALUES (
                    :scope,
                    :store_id,
                    UTC_TIMESTAMP(3)
                )
            ");

            $insert->execute([
                'scope' => $scope,
                'store_id' => $storeId,
            ]);

            /*
             * Lock this scope's playback row.
             * Concurrent requests wait for the same row.
             */
            $stateStmt = $this->db->prepare("
                SELECT
                    playback_id,
                    scope,
                    store_id,
                    current_track_id,
                    started_at,
                    TIMESTAMPDIFF(
                        MICROSECOND,
                        started_at,
                        UTC_TIMESTAMP(3)
                    ) / 1000000 AS elapsed_seconds,
                    DATE_FORMAT(
                        UTC_TIMESTAMP(3),
                        '%Y-%m-%d %H:%i:%s.%f'
                    ) AS server_time
                FROM audio_playback_states
                WHERE scope = :scope
                  AND store_key = :store_key
                LIMIT 1
                FOR UPDATE
            ");

            $stateStmt->execute([
                'scope' => $scope,
                'store_key' => $storeId ?? 0,
            ]);

            $state = $stateStmt->fetch(PDO::FETCH_ASSOC);

            if (!$state) {
                throw new RuntimeException(
                    'Could not initialize playback state',
                    500
                );
            }

            /*
             * Initialize started_at if this is an old empty state.
             */
            if (empty($state['started_at'])) {
                $this->db->prepare("
                    UPDATE audio_playback_states
                    SET started_at = UTC_TIMESTAMP(3)
                    WHERE playback_id = ?
                ")->execute([
                    $state['playback_id']
                ]);

                $state['elapsed_seconds'] = 0;
            }

            /*
             * Get the active playlist in its configured order.
             */
            $tracksStmt = $this->db->prepare("
                SELECT
                    track_id,
                    scope,
                    store_id,
                    title,
                    file_path,
                    duration,
                    sort_order
                FROM audio_tracks
                WHERE scope = :scope
                  AND is_active = 1
                  AND (
                      (:scope = 'mall' AND store_id IS NULL)
                      OR
                      (:scope = 'store' AND store_id = :store_id)
                  )
                ORDER BY sort_order ASC, track_id ASC
            ");

            $tracksStmt->execute([
                'scope' => $scope,
                'store_id' => $storeId,
            ]);

            $tracks = $tracksStmt->fetchAll(PDO::FETCH_ASSOC);

            if (empty($tracks)) {
                $this->db->prepare("
                    UPDATE audio_playback_states
                    SET current_track_id = NULL
                    WHERE playback_id = ?
                ")->execute([
                    $state['playback_id']
                ]);

                $this->db->commit();

                return [
                    'scope' => $scope,
                    'store_id' => $storeId,
                    'track' => null,
                    'position' => 0,
                    'server_time' => $state['server_time'],
                ];
            }

            /*
             * Every active track must have a valid duration.
             * Without durations, automatic synchronization is impossible.
             */
            $totalDuration = 0;

            foreach ($tracks as &$track) {
                $duration = (int) ($track['duration'] ?? 0);

                if ($duration <= 0) {
                    throw new RuntimeException(
                        'Track "' . $track['title'] .
                        '" has no valid duration. Please update its duration.',
                        422
                    );
                }

                $track['duration'] = $duration;
                $totalDuration += $duration;
            }

            unset($track);

            /*
             * Calculate the shared timeline.
             *
             * Example:
             * Total playlist duration = 600 seconds
             * Elapsed server time = 725 seconds
             * Current playlist position = 125 seconds
             */
            $elapsed = max(
                0,
                (float) ($state['elapsed_seconds'] ?? 0)
            );

            $playlistPosition = fmod(
                $elapsed,
                $totalDuration
            );

            $remainingPosition = $playlistPosition;
            $currentTrack = null;
            $trackPosition = 0;

            foreach ($tracks as $track) {
                if ($remainingPosition < $track['duration']) {
                    $currentTrack = $track;
                    $trackPosition = $remainingPosition;
                    break;
                }

                $remainingPosition -= $track['duration'];
            }

            /*
             * Safety fallback.
             */
            if (!$currentTrack) {
                $currentTrack = $tracks[0];
                $trackPosition = 0;
            }

            /*
             * Keep current_track_id updated for reference.
             */
            if (
                (int) ($state['current_track_id'] ?? 0) !==
                (int) $currentTrack['track_id']
            ) {
                $updateState = $this->db->prepare("
                    UPDATE audio_playback_states
                    SET current_track_id = ?
                    WHERE playback_id = ?
                ");

                $updateState->execute([
                    $currentTrack['track_id'],
                    $state['playback_id'],
                ]);
            }

            $this->db->commit();

            return [
                'scope' => $scope,
                'store_id' => $storeId,
                'track' => $currentTrack,
                'position' => round($trackPosition, 3),
                'playlist_position' => round($playlistPosition, 3),
                'total_duration' => $totalDuration,
                'server_time' => $state['server_time'],
            ];

        } catch (Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw $e;
        }
    }
}
