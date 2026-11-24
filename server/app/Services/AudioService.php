<?php
namespace App\Services;

use App\Models\AudioTrack;
use RuntimeException;
use Throwable;

class AudioService
{
    private AudioTrack $audioTrack;

    private const MAX_FILE_SIZE = 20 * 1024 * 1024;

    public function __construct()
    {
        $this->audioTrack = new AudioTrack();
    }

    private function requireAdmin(array $user): void
    {
        $accountType = strtolower((string) ($user['account_type'] ?? ''));
        $role = strtolower((string) ($user['role'] ?? ''));

        if (
            !in_array($accountType, ['admin', 'superadmin'], true) &&
            !in_array($role, ['admin', 'superadmin'], true)
        ) {
            throw new RuntimeException(
                'Admin access required',
                403
            );
        }
    }

    private function requireVendor(array $user): int
    {
        if (($user['account_type'] ?? null) !== 'vendor') {
            throw new RuntimeException(
                'Vendor access required',
                403
            );
        }

        $vendorId = (int) ($user['vendor_id'] ?? 0);

        if ($vendorId <= 0) {
            throw new RuntimeException(
                'Vendor account is not linked properly',
                403
            );
        }

        return $vendorId;
    }

    private function validateVendorStore(
        array $user,
        int $storeId
    ): void {
        $vendorId = $this->requireVendor($user);

        if ($storeId <= 0) {
            throw new RuntimeException(
                'A valid store_id is required',
                422
            );
        }

        if (!$this->audioTrack->vendorOwnsStore($storeId, $vendorId)) {
            throw new RuntimeException(
                'You do not have an active assignment for this store',
                403
            );
        }
    }

    private function validateUpload(array $file): void
    {
        if (!isset($file['error']) || is_array($file['error'])) {
            throw new RuntimeException(
                'Invalid audio upload',
                422
            );
        }

        if ($file['error'] !== UPLOAD_ERR_OK) {
            throw new RuntimeException(
                'Audio upload failed',
                422
            );
        }

        if (
            empty($file['tmp_name']) ||
            !is_uploaded_file($file['tmp_name'])
        ) {
            throw new RuntimeException(
                'Invalid uploaded file',
                422
            );
        }

        if ((int) $file['size'] > self::MAX_FILE_SIZE) {
            throw new RuntimeException(
                'Audio file must not exceed 20 MB',
                422
            );
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($file['tmp_name']);

        if ($mime !== 'audio/mpeg') {
            throw new RuntimeException(
                'Only MP3 audio files are allowed',
                422
            );
        }
    }

    private function saveAudioFile(
        array $file,
        string $scope,
        ?int $storeId
    ): string {
        $this->validateUpload($file);

        $serverRoot = dirname(__DIR__, 2);

        if ($scope === 'mall') {
            $relativeDirectory = 'upload/audio/mall';
        } else {
            $relativeDirectory = 'upload/audio/stores/store_' . $storeId;
        }

        $absoluteDirectory = $serverRoot . DIRECTORY_SEPARATOR
            . str_replace('/', DIRECTORY_SEPARATOR, $relativeDirectory);

        if (
            !is_dir($absoluteDirectory) &&
            !mkdir($absoluteDirectory, 0755, true) &&
            !is_dir($absoluteDirectory)
        ) {
            throw new RuntimeException(
                'Could not create audio upload directory',
                500
            );
        }

        if (!is_writable($absoluteDirectory)) {
            throw new RuntimeException(
                'Audio upload directory is not writable',
                500
            );
        }

        $fileName = bin2hex(random_bytes(16)) . '.mp3';

        $absolutePath = $absoluteDirectory . DIRECTORY_SEPARATOR . $fileName;

        if (!move_uploaded_file($file['tmp_name'], $absolutePath)) {
            throw new RuntimeException(
                'Could not save audio file',
                500
            );
        }

        return $relativeDirectory . '/' . $fileName;
    }

    private function validateTitle($title): string
    {
        $title = trim((string) $title);

        if ($title === '') {
            throw new RuntimeException(
                'Track title is required',
                422
            );
        }

        if (mb_strlen($title, 'UTF-8') > 255) {
            throw new RuntimeException(
                'Track title cannot exceed 255 characters',
                422
            );
        }

        return $title;
    }

    
private function createTrack(
    string $scope,
    ?int $storeId,
    array $data,
    array $file
): array {
    $title = $this->validateTitle($data['title'] ?? '');

    $sortOrder = filter_var(
        $data['sort_order'] ?? 0,
        FILTER_VALIDATE_INT
    );

    if ($sortOrder === false || $sortOrder < 0) {
        throw new RuntimeException(
            'sort_order must be a non-negative integer',
            422
        );
    }

    // Validate uploaded MP3.
    $this->validateUpload($file);

    // Extract actual duration automatically.
    $duration = $this->extractAudioDuration(
        $file['tmp_name']
    );

    // Save audio file after successful analysis.
    $filePath = $this->saveAudioFile(
        $file,
        $scope,
        $storeId
    );

    try {
        $trackId = $this->audioTrack->create([
            'scope' => $scope,
            'store_id' => $storeId,
            'title' => $title,
            'file_path' => $filePath,
            'duration' => $duration,
            'sort_order' => $sortOrder,
            'is_active' => 1,
        ]);

        return $this->audioTrack->find($trackId);

    } catch (Throwable $e) {
        $absolutePath = dirname(__DIR__, 2)
            . DIRECTORY_SEPARATOR
            . str_replace('/', DIRECTORY_SEPARATOR, $filePath);

        if (is_file($absolutePath)) {
            unlink($absolutePath);
        }

        throw $e;
    }
}


    /**
     * Public mall playlist
     */
    public function mallPlaylist(): array
{
    return array_values(array_filter(
        $this->audioTrack->allByScope('mall'),
        fn($track) => (int) $track['is_active'] === 1
    ));
}

public function storePlaylist(int $storeId): array
{
    if ($storeId <= 0) {
        throw new RuntimeException(
            'A valid store_id is required',
            422
        );
    }

    return array_values(array_filter(
        $this->audioTrack->allByScope('store', $storeId),
        fn($track) => (int) $track['is_active'] === 1
    ));
}

    /**
     * Admin: list mall tracks
     */
    public function adminMallTracks(array $user): array
    {
        $this->requireAdmin($user);

        return $this->audioTrack->allByScope('mall');
    }

    /**
     * Admin: upload mall track
     */
    public function uploadMallTrack(
        array $user,
        array $data,
        array $file
    ): array {
        $this->requireAdmin($user);

        return $this->createTrack(
            'mall',
            null,
            $data,
            $file
        );
    }

    /**
     * Vendor: list own store tracks
     */
    public function vendorStoreTracks(
        array $user,
        int $storeId
    ): array {
        $this->validateVendorStore($user, $storeId);

        return $this->audioTrack->allByScope(
            'store',
            $storeId
        );
    }

    /**
     * Vendor: upload track to own store
     */
    public function uploadStoreTrack(
        array $user,
        int $storeId,
        array $data,
        array $file
    ): array {
        $this->validateVendorStore($user, $storeId);

        return $this->createTrack(
            'store',
            $storeId,
            $data,
            $file
        );
    }

    private function authorizeTrackManagement(
        array $user,
        array $track
    ): void {
        if ($track['scope'] === 'mall') {
            $this->requireAdmin($user);
            return;
        }

        if ($track['scope'] === 'store') {
            $this->validateVendorStore(
                $user,
                (int) $track['store_id']
            );
            return;
        }

        throw new RuntimeException(
            'Invalid audio track scope',
            409
        );
    }

    /**
     * Update title, order or active status
     */
    public function updateTrack(
        array $user,
        int $trackId,
        array $data
    ): array {
        $track = $this->audioTrack->find($trackId);

        if (!$track) {
            throw new RuntimeException(
                'Audio track not found',
                404
            );
        }

        $this->authorizeTrackManagement($user, $track);

        $update = [];

        if (array_key_exists('title', $data)) {
            $update['title'] = $this->validateTitle($data['title']);
        }

        if (array_key_exists('sort_order', $data)) {
            $sortOrder = filter_var(
                $data['sort_order'],
                FILTER_VALIDATE_INT
            );

            if ($sortOrder === false || $sortOrder < 0) {
                throw new RuntimeException(
                    'sort_order must be a non-negative integer',
                    422
                );
            }

            $update['sort_order'] = $sortOrder;
        }

        if (array_key_exists('is_active', $data)) {
            $active = filter_var(
                $data['is_active'],
                FILTER_VALIDATE_INT
            );

            if (!in_array($active, [0, 1], true)) {
                throw new RuntimeException(
                    'is_active must be 0 or 1',
                    422
                );
            }

            $update['is_active'] = $active;
        }

        if (!$update) {
            throw new RuntimeException(
                'No valid fields provided for update',
                422
            );
        }

        $this->audioTrack->update($trackId, $update);

        return $this->audioTrack->find($trackId);
    }

    /**
     * Delete track and its physical file
     */
    public function deleteTrack(
        array $user,
        int $trackId
    ): array {
        $track = $this->audioTrack->find($trackId);

        if (!$track) {
            throw new RuntimeException(
                'Audio track not found',
                404
            );
        }

        $this->authorizeTrackManagement($user, $track);

        $serverRoot = dirname(__DIR__, 2);
        $relativePath = (string) $track['file_path'];

        // Only allow deletion from the audio upload directory.
        if (
            strpos($relativePath, 'upload/audio/') !== 0 ||
            strpos($relativePath, '..') !== false
        ) {
            throw new RuntimeException(
                'Invalid audio file path',
                409
            );
        }

        $absolutePath = $serverRoot . DIRECTORY_SEPARATOR
            . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);

        $this->audioTrack->delete($trackId);

        if (is_file($absolutePath)) {
            unlink($absolutePath);
        }

        return [
            'track_id' => $trackId,
            'deleted' => true
        ];
    }


    /**
     * Get synchronized playback for mall or store.
     */
    public function playback(
        string $scope,
        ?int $storeId = null
    ): array {
        if ($scope === 'store' && (!$storeId || $storeId <= 0)) {
            throw new RuntimeException(
                'A valid store_id is required',
                422
            );
        }

        if ($scope === 'mall') {
            $storeId = null;
        }

        return $this->audioTrack->getSynchronizedPlayback(
            $scope,
            $storeId
        );
    }


/**
 * Extract MP3 duration automatically using getID3.
 */
private function extractAudioDuration(string $filePath): int
{
    if (!class_exists('\getID3')) {
        throw new RuntimeException(
            'Audio metadata library is not installed. Run composer require james-heinrich/getid3',
            500
        );
    }

    if (!is_file($filePath) || !is_readable($filePath)) {
        throw new RuntimeException(
            'Could not read uploaded audio file',
            422
        );
    }

    try {
        $getID3 = new \getID3();
        $info = $getID3->analyze($filePath);

        $seconds = $info['playtime_seconds'] ?? 0;

        if (
            !is_numeric($seconds) ||
            !is_finite((float) $seconds) ||
            (float) $seconds <= 0
        ) {
            throw new RuntimeException(
                'Could not determine a valid MP3 duration',
                422
            );
        }

        $duration = (int) round((float) $seconds);

        if ($duration <= 0) {
            throw new RuntimeException(
                'Invalid audio duration',
                422
            );
        }

        return $duration;

    } catch (RuntimeException $e) {
        throw $e;
    } catch (Throwable $e) {
        throw new RuntimeException(
            'Failed to analyze MP3 file: ' . $e->getMessage(),
            422
        );
    }
}


}
