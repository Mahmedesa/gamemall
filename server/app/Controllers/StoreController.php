<?php

namespace App\Controllers;

use App\Services\StoreService;
use App\Core\Response;
use App\Core\ApiException;
use App\Core\Auth;
use RuntimeException;
use Throwable;

class StoreController
{
    private StoreService $storeService;

    public function __construct()
    {
        $this->storeService = new StoreService();
    }

    /**
     * Get request data (JSON or FormData)
     */
    private function getRequestData(): array
    {
        $contentType = $_SERVER['CONTENT_TYPE'] ?? '';

        if (
            stripos($contentType, 'multipart/form-data') !== false ||
            stripos($contentType, 'application/x-www-form-urlencoded') !== false
        ) {
            return $_POST;
        }

        $input = file_get_contents('php://input');

        if (!$input) {
            return [];
        }

        $data = json_decode($input, true);

        return is_array($data) ? $data : [];
    }

    /**
     * Upload vendor store logo
     *
     * Expected file field: shop_logo
     * Allowed: JPG, PNG, WEBP
     * Maximum size: 5 MB
     */
    private function uploadStoreLogo(): ?string
    {
        if (
            !isset($_FILES['shop_logo']) ||
            $_FILES['shop_logo']['error'] === UPLOAD_ERR_NO_FILE
        ) {
            return null;
        }

        $file = $_FILES['shop_logo'];

        if ($file['error'] !== UPLOAD_ERR_OK) {
            throw new RuntimeException(
                'Logo upload failed. Please try again.',
                422
            );
        }

        if ($file['size'] > 5 * 1024 * 1024) {
            throw new RuntimeException(
                'Logo size must not exceed 5 MB.',
                422
            );
        }

        if (!is_uploaded_file($file['tmp_name'])) {
            throw new RuntimeException(
                'Invalid uploaded logo.',
                422
            );
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mimeType = $finfo->file($file['tmp_name']);

        $allowedTypes = [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/webp' => 'webp',
        ];

        if (!isset($allowedTypes[$mimeType])) {
            throw new RuntimeException(
                'Only JPG, PNG and WEBP images are allowed.',
                422
            );
        }

        $uploadDirectory = dirname(__DIR__, 2)
            . DIRECTORY_SEPARATOR . 'upload'
            . DIRECTORY_SEPARATOR . 'stores';

        if (
            !is_dir($uploadDirectory) &&
            !mkdir($uploadDirectory, 0775, true) &&
            !is_dir($uploadDirectory)
        ) {
            throw new RuntimeException(
                'Could not create store upload directory.',
                500
            );
        }

        if (!is_writable($uploadDirectory)) {
            throw new RuntimeException(
                'Store upload directory is not writable.',
                500
            );
        }

        $fileName = bin2hex(random_bytes(16))
            . '.'
            . $allowedTypes[$mimeType];

        $destination = $uploadDirectory
            . DIRECTORY_SEPARATOR
            . $fileName;

        if (!move_uploaded_file($file['tmp_name'], $destination)) {
            throw new RuntimeException(
                'Could not save store logo.',
                500
            );
        }

        return 'upload/stores/' . $fileName;
    }

    /**
     * Resolve store_id
     */
    private function resolveStoreId(array $data): int
    {
        $storeId = $_GET['store_id'] ?? $data['store_id'] ?? null;

        if (
            $storeId === null ||
            filter_var($storeId, FILTER_VALIDATE_INT) === false
        ) {
            throw new RuntimeException(
                'A valid store_id is required',
                422
            );
        }

        return (int) $storeId;
    }

    /**
     * Convert exception code to HTTP status
     */
    private function statusFromException(Throwable $e): int
    {
        $code = (int) $e->getCode();

        if (in_array($code, [401, 403, 404, 409, 422], true)) {
            return $code;
        }

        return 400;
    }

    /**
     * GET /api/vendor/stores
     */
    public function index(): void
    {
        try {
            $authUser = Auth::user();

            $result = $this->storeService->listMyStores($authUser);

            Response::success(
                $result,
                'Stores fetched successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * GET /api/vendor/stores/show?store_id=5
     */
    public function show(): void
    {
        try {
            $authUser = Auth::user();
            $storeId = $this->resolveStoreId([]);

            $result = $this->storeService->show(
                $authUser,
                $storeId
            );

            Response::success(
                $result,
                'Store fetched successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * POST /api/vendor/stores
     */
    public function store(): void
    {
        try {
            $authUser = Auth::user();
            $data = $this->getRequestData();

            $result = $this->storeService->create(
                $authUser,
                $data
            );

            Response::success(
                $result,
                'Store created successfully',
                201
            );
        } catch (ApiException $e) {
            Response::fail($e);
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * POST /api/vendor/stores/update
     *
     * FormData:
     * store_id
     * shop_name
     * shop_logo (file)
     */
    public function update(): void
    {
        $uploadedLogoPath = null;

        try {
            $authUser = Auth::user();
            $data = $this->getRequestData();

            $storeId = $this->resolveStoreId($data);

            // Upload logo only when a new file was provided
            $uploadedLogoPath = $this->uploadStoreLogo();

            if ($uploadedLogoPath !== null) {
                $data['shop_logo'] = $uploadedLogoPath;
            }

            $result = $this->storeService->update(
                $authUser,
                $storeId,
                $data
            );

            Response::success(
                $result,
                'Store updated successfully'
            );
        } catch (Throwable $e) {

            // Remove newly uploaded file if the database update failed
            if ($uploadedLogoPath !== null) {
                $filePath = dirname(__DIR__, 2)
                    . DIRECTORY_SEPARATOR
                    . str_replace(
                        '/',
                        DIRECTORY_SEPARATOR,
                        $uploadedLogoPath
                    );

                if (is_file($filePath)) {
                    @unlink($filePath);
                }
            }

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * POST /api/vendor/stores/delete
     */
    public function destroy(): void
    {
        try {
            $authUser = Auth::user();
            $data = $this->getRequestData();

            $storeId = $this->resolveStoreId($data);

            $this->storeService->delete(
                $authUser,
                $storeId
            );

            Response::success(
                [],
                'Store deleted successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    public function publicIndex(): void
    {
        try {
            $result = $this->storeService->publicList();

            Response::success(
                $result,
                'Stores fetched successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    public function publicShow(): void
    {
        try {
            $storeId = $this->resolveStoreId([]);

            $result = $this->storeService->publicShow($storeId);

            Response::success(
                $result,
                'Store fetched successfully'
            );
        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }
}
