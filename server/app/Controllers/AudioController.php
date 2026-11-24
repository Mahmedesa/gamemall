<?php
namespace App\Controllers;

use App\Core\Auth;
use App\Core\Response;
use App\Services\AudioService;
use RuntimeException;
use Throwable;

class AudioController
{
    private AudioService $audioService;

    public function __construct()
    {
        $this->audioService = new AudioService();
    }

    private function getRequestData(): array
    {
        if (!empty($_POST)) {
            return $_POST;
        }

        $raw = file_get_contents('php://input');

        if (!$raw) {
            return [];
        }

        $data = json_decode($raw, true);

        return is_array($data) ? $data : [];
    }

    private function statusFromException(Throwable $e): int
    {
        $code = (int) $e->getCode();

        return in_array($code, [401, 403, 404, 409, 422], true)
            ? $code
            : 400;
    }

    private function handleError(Throwable $e): void
    {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }

    /**
     * Public: GET /api/audio/mall
     */
    public function mallIndex(): void
    {
        try {
            $result = $this->audioService->mallPlaylist();

            Response::success(
                $result,
                'Mall playlist fetched successfully'
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Public: GET /api/audio/store?store_id=5
     */
    public function storeIndex(): void
    {
        try {
            $storeId = (int) ($_GET['store_id'] ?? 0);

            $result = $this->audioService->storePlaylist($storeId);

            Response::success(
                $result,
                'Store playlist fetched successfully'
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Admin: GET /api/admin/audio/mall
     */
    public function adminMallIndex(): void
    {
        try {
            $user = Auth::user();

            if (!$user) {
                throw new RuntimeException(
                    'Authentication required',
                    401
                );
            }

            $result = $this->audioService->adminMallTracks($user);

            Response::success(
                $result,
                'Mall audio tracks fetched successfully'
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Admin: POST /api/admin/audio/mall/upload
     */
    public function adminMallUpload(): void
    {
        try {
            $user = Auth::user();

            if (!$user) {
                throw new RuntimeException(
                    'Authentication required',
                    401
                );
            }

            $data = $this->getRequestData();
            $file = $_FILES['audio'] ?? [];

            $result = $this->audioService->uploadMallTrack(
                $user,
                $data,
                $file
            );

            Response::success(
                $result,
                'Mall audio track uploaded successfully',
                201
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Vendor: GET /api/vendor/audio?store_id=5
     */
    public function vendorIndex(): void
    {
        try {
            $user = Auth::user();

            if (!$user) {
                throw new RuntimeException(
                    'Authentication required',
                    401
                );
            }

            $storeId = (int) ($_GET['store_id'] ?? 0);

            $result = $this->audioService->vendorStoreTracks(
                $user,
                $storeId
            );

            Response::success(
                $result,
                'Store audio tracks fetched successfully'
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Vendor: POST /api/vendor/audio/upload
     */
    public function vendorUpload(): void
{
    try {
        $user = Auth::user();

        if (!$user) {
            throw new RuntimeException(
                'Authentication required',
                401
            );
        }

        $data = $this->getRequestData();

        // Debug upload information
        error_log('AUDIO UPLOAD DEBUG: ' . json_encode([
            'post' => $_POST,
            'files_keys' => array_keys($_FILES),
            'files' => $_FILES,
            'content_type' => $_SERVER['CONTENT_TYPE'] ?? null,
            'content_length' => $_SERVER['CONTENT_LENGTH'] ?? null,
            'upload_max_filesize' => ini_get('upload_max_filesize'),
            'post_max_size' => ini_get('post_max_size'),
        ]));

        if (!isset($_FILES['audio'])) {
            throw new RuntimeException(
                'Audio file is missing. Check multipart/form-data request.',
                422
            );
        }

        $storeId = (int) ($data['store_id'] ?? 0);
        $file = $_FILES['audio'];

        error_log('AUDIO DEBUG: ' . json_encode([
    'content_type' => $_SERVER['CONTENT_TYPE'] ?? null,
    'content_length' => $_SERVER['CONTENT_LENGTH'] ?? null,
    'post' => $_POST,
    'files' => $_FILES,
    'post_max_size' => ini_get('post_max_size'),
    'upload_max_filesize' => ini_get('upload_max_filesize'),
]));

        $result = $this->audioService->uploadStoreTrack(
            $user,
            $storeId,
            $data,
            $file
        );

        Response::success(
            $result,
            'Store audio track uploaded successfully',
            201
        );

    } catch (Throwable $e) {
        $this->handleError($e);
    }
}

    /**
     * Admin/Vendor: POST /api/audio/update
     */
    public function update(): void
    {
        try {
            $user = Auth::user();

            if (!$user) {
                throw new RuntimeException(
                    'Authentication required',
                    401
                );
            }

            $data = $this->getRequestData();
            $trackId = (int) ($data['track_id'] ?? 0);

            if ($trackId <= 0) {
                throw new RuntimeException(
                    'A valid track_id is required',
                    422
                );
            }

            $result = $this->audioService->updateTrack(
                $user,
                $trackId,
                $data
            );

            Response::success(
                $result,
                'Audio track updated successfully'
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Admin/Vendor: POST /api/audio/delete
     */
    public function destroy(): void
    {
        try {
            $user = Auth::user();

            if (!$user) {
                throw new RuntimeException(
                    'Authentication required',
                    401
                );
            }

            $data = $this->getRequestData();
            $trackId = (int) ($data['track_id'] ?? 0);

            if ($trackId <= 0) {
                throw new RuntimeException(
                    'A valid track_id is required',
                    422
                );
            }

            $result = $this->audioService->deleteTrack(
                $user,
                $trackId
            );

            Response::success(
                $result,
                'Audio track deleted successfully'
            );
        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * Public synchronized playback endpoint.
     *
     * GET /api/audio/playback?scope=mall
     * GET /api/audio/playback?scope=store&store_id=6
     */
    public function playback(): void
    {
        try {
            $scope = strtolower(
                trim((string) ($_GET['scope'] ?? 'mall'))
            );

            if (!in_array($scope, ['mall', 'store'], true)) {
                throw new RuntimeException(
                    'Invalid audio scope. Use mall or store.',
                    422
                );
            }

            $storeId = null;

            if ($scope === 'store') {
                $storeId = (int) ($_GET['store_id'] ?? 0);

                if ($storeId <= 0) {
                    throw new RuntimeException(
                        'A valid store_id is required for store playback.',
                        422
                    );
                }
            }

            $result = $this->audioService->playback(
                $scope,
                $storeId
            );

            Response::success(
                $result,
                'Synchronized audio playback fetched successfully'
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

}
