<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Response;
use App\Services\AdvertisementService;
use RuntimeException;
use Throwable;

class AdvertisementController
{
    private AdvertisementService $advertisementService;

    public function __construct()
    {
        $this->advertisementService = new AdvertisementService();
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
     * Vendor: POST /api/vendor/advertisements
     */
    public function store(): void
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

            if (!isset($_FILES['media'])) {
                throw new RuntimeException(
                    'Advertisement media file is missing',
                    422
                );
            }

            $result = $this->advertisementService->create(
                $user,
                $data,
                $_FILES['media']
            );

            Response::success(
                $result,
                'Advertisement submitted successfully and is awaiting review',
                201
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    public function index(): void
{
    try {
        $service = new \App\Services\AdvertisementService();

        $advertisements = $service->getActiveMallAdvertisements();

        Response::success(
            $advertisements,
            'Advertisements retrieved successfully'
        );
    } catch (\Throwable $e) {
        Response::error(
            'Failed to retrieve advertisements: ' . $e->getMessage(),
            500
        );
    }
}
/**
 * GET /api/mall/advertisements/playback
 */
public function playback(): void
{
    try {
        $playback = $this->advertisementService
            ->getSynchronizedMallPlayback();

        Response::success(
            $playback,
            'Synchronized advertisements retrieved successfully'
        );

    } catch (Throwable $e) {
        Response::error(
            'Failed to retrieve synchronized advertisements: '
            . $e->getMessage(),
            500
        );
    }
}


/**
 * Admin: GET /api/user/advertisements/pending
 */
public function pending(): void
{
    try {
        $user = Auth::user();

        if (!$user) {
            throw new RuntimeException('Authentication required', 401);
        }

        $result = $this->advertisementService
            ->getPendingAdvertisements($user);

        Response::success(
            $result,
            'Pending advertisements retrieved successfully'
        );

    } catch (Throwable $e) {
        $this->handleError($e);
    }
}

/**
 * Admin: POST /api/user/advertisements/approve
 */
public function approve(): void
{
    try {
        $user = Auth::user();

        if (!$user) {
            throw new RuntimeException('Authentication required', 401);
        }

        $data = $this->getRequestData();
        $advertisementId = (int) ($data['advertisement_id'] ?? 0);

        $result = $this->advertisementService
            ->approveAdvertisement($user, $advertisementId);

        Response::success(
            $result,
            'Advertisement approved successfully'
        );

    } catch (Throwable $e) {
        $this->handleError($e);
    }
}

/**
 * Admin: POST /api/user/advertisements/reject
 */
public function reject(): void
{
    try {
        $user = Auth::user();

        if (!$user) {
            throw new RuntimeException('Authentication required', 401);
        }

        $data = $this->getRequestData();
        $advertisementId = (int) ($data['advertisement_id'] ?? 0);

        $result = $this->advertisementService
            ->rejectAdvertisement($user, $advertisementId);

        Response::success(
            $result,
            'Advertisement rejected successfully'
        );

    } catch (Throwable $e) {
        $this->handleError($e);
    }
}
}
