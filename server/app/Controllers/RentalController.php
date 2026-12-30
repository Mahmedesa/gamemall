<?php

namespace App\Controllers;

use App\Services\RentalService;
use App\Core\ApiException;
use App\Core\Response;
use App\Core\Auth;
use RuntimeException;
use Throwable;

class RentalController
{
    private RentalService $rentalService;

    public function __construct()
    {
        $this->rentalService = new RentalService();
    }

    /**
     * Get JSON request body
     */
    private function getRequestData(): array
    {
        $input = file_get_contents('php://input');

        if (!$input) {
            return [];
        }

        $data = json_decode($input, true);

        if (!is_array($data)) {
            return [];
        }

        return $data;
    }

    /**
     * Resolve store_id
     *
     * From:
     * ?store_id=5
     *
     * OR:
     * {
     *     "store_id": 5
     * }
     */
    private function resolveStoreId(array $data): int
    {
        $storeId = $_GET['store_id']
            ?? $data['store_id']
            ?? null;

        if (
            $storeId === null ||
            filter_var(
                $storeId,
                FILTER_VALIDATE_INT
            ) === false
        ) {
            throw new RuntimeException(
                'A valid store_id is required',
                422
            );
        }

        $storeId = (int) $storeId;

if ($storeId <= 0) {
    throw new RuntimeException(
        'store_id must be greater than zero',
        422
    );
}

return $storeId;
    }

    /**
     * Convert exception code to HTTP status
     */
    private function statusFromException(
        Throwable $e
    ): int {

        $code = (int) $e->getCode();

        if (
            in_array(
                $code,
                [401, 403, 404, 409, 422],
                true
            )
        ) {
            return $code;
        }

        return 400;
    }

    /**
     * GET /api/vendor/rentals/available
     *
     * Get stores available for rental
     */
    public function availableStores(): void
    {
        try {

            /*
             * Authentication and vendor role
             * are handled by Router Middleware.
             */

            $result =
                $this->rentalService
                    ->availableStores();

            Response::success(
                $result,
                'Available stores fetched successfully'
            );

        } catch (Throwable $e) {

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * GET /api/vendor/rentals
     *
     * Get current vendor rentals
     */
    public function index(): void
    {
        try {

            $authUser = Auth::user();

            $result =
                $this->rentalService
                    ->myRentals($authUser);

            Response::success(
                $result,
                'Rentals fetched successfully'
            );

        } catch (Throwable $e) {

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * POST /api/vendor/rentals
     *
     * Create rental request
     *
     * Body:
     *
     * {
     *     "store_id": 5,
     *     "monthly_rent": 5000,
     *     "currency_type_id": 2,
     *     "payment_method_id": 5,
     *     "start_date": "2026-09-20",
     *     "end_date": "2027-09-20"
     * }
     */
    public function store(): void
    {
        try {

            $authUser = Auth::user();

            $data = $this->getRequestData();

            /*
             * Validate store_id here so the
             * API returns a clear validation error.
             */
            $this->resolveStoreId($data);

            $result =
                $this->rentalService
                    ->createRental(
                        $authUser,
                        $data
                    );

            Response::success(
                $result,
                'Rental request created successfully',
                201
            );

        } catch (Throwable $e) {

            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }
    public function startPaymob(): void
{
    try {
        $authUser = Auth::user();

        $data = $this->getRequestData();

        $rentalId =
            $_GET['rental_id']
            ?? $data['rental_id']
            ?? null;

        if (
            $rentalId === null ||
            filter_var(
                $rentalId,
                FILTER_VALIDATE_INT
            ) === false
        ) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        $result =
            $this->rentalService
                ->startRentPaymobPayment(
                    $authUser,
                    (int) $rentalId
                );

        Response::success(
            $result,
            'Rent payment started successfully'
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

public function startAdvertisementPaymob(): void
{
    try {
        $authUser = Auth::user();

        $data = $this->getRequestData();

        $rentalId =
            $_GET['rental_id']
            ?? $data['rental_id']
            ?? null;

        if (
            $rentalId === null ||
            filter_var(
                $rentalId,
                FILTER_VALIDATE_INT
            ) === false
        ) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        $result =
            $this->rentalService
                ->startAdvertisementPaymobPayment(
                    $authUser,
                    (int) $rentalId
                );

        Response::success(
            $result,
            'Advertisement payment started successfully'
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
 * POST /api/user/rentals/approve
 *
 * Approve rental request by system user.
 */
public function approve(): void
{
    try {

        $authUser = Auth::user();

        // Extra protection: only system users can approve.
        if (
            strtolower(
                trim((string) ($authUser['account_type'] ?? ''))
            ) !== 'user'
        ) {
            throw new RuntimeException(
                'Only system users can approve rental requests',
                403
            );
        }

        $data = $this->getRequestData();

        $rentalId = $_GET['rental_id']
            ?? $data['rental_id']
            ?? null;

        if (
            $rentalId === null ||
            filter_var($rentalId, FILTER_VALIDATE_INT) === false ||
            (int) $rentalId <= 0
        ) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        $result = $this->rentalService->approveRental(
            (int) $rentalId
        );

        Response::success(
            $result,
            'Rental request approved successfully'
        );

    } catch (Throwable $e) {

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}
/**
 * POST /api/admin/rentals/expire-overdue
 *
 * Manually expire overdue rentals.
 * Temporary testing endpoint.
 */
public function expireOverdue(): void
{
    try {

        $authUser = Auth::user();

        // Only system users can run expiry.
        if (
            strtolower(
                trim((string) ($authUser['account_type'] ?? ''))
            ) !== 'user'
        ) {
            throw new RuntimeException(
                'Only system users can expire overdue rentals',
                403
            );
        }

        $expiredCount =
            $this->rentalService->expireOverdueRentals();

        Response::success(
            [
                'expired_count' => $expiredCount
            ],
            'Overdue rentals processed successfully'
        );

    } catch (Throwable $e) {

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}


/**
 * POST /api/vendor/rentals/advertisement/cancel
 *
 * Cancel advertisement auto-renewal.
 */
public function cancelAdvertisementSubscription(): void
{
    try {

        $authUser = Auth::user();

        $data = $this->getRequestData();

        $rentalId = $_GET['rental_id']
            ?? $data['rental_id']
            ?? null;

        if (
            $rentalId === null ||
            filter_var($rentalId, FILTER_VALIDATE_INT) === false ||
            (int) $rentalId <= 0
        ) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        $result = $this->rentalService
            ->cancelStoreAdvertisementSubscription(
                $authUser,
                (int) $rentalId
            );

        Response::success(
            $result,
            'Advertisement auto-renewal cancelled successfully'
        );

    } catch (Throwable $e) {

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}
/**
 * GET /api/vendor/rentals/advertisement/status
 */
public function advertisementSubscriptionStatus(): void
{
    try {
        $authUser = Auth::user();
        $rentalId = $_GET['rental_id'] ?? null;

        if (
            $rentalId === null ||
            filter_var($rentalId, FILTER_VALIDATE_INT) === false ||
            (int) $rentalId <= 0
        ) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        $result = $this->rentalService->getAdvertisementSubscriptionStatus(
            $authUser,
            (int) $rentalId
        );

        Response::success(
            $result,
            'Advertisement subscription status fetched successfully'
        );

    } catch (Throwable $e) {
        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}
/**
 * GET /api/vendor/rentals/advertisement/package
 *
 * Get the active advertisement package.
 */
public function advertisementPackage(): void
{
    try {

        $result = $this->rentalService
            ->getActiveAdvertisementPackage();

        Response::success(
            $result,
            'Advertisement package fetched successfully'
        );

    } catch (Throwable $e) {

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}
/**
 * POST /api/vendor/rentals/advertisement/subscribe
 *
 * Subscribe store to advertisement package.
 */
public function subscribeAdvertisement(): void
{
    try {

        $authUser = Auth::user();

        $data = $this->getRequestData();

        $rentalId = $_GET['rental_id']
            ?? $data['rental_id']
            ?? null;

        if (
            $rentalId === null ||
            filter_var($rentalId, FILTER_VALIDATE_INT) === false ||
            (int) $rentalId <= 0
        ) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        $result = $this->rentalService
            ->subscribeStoreToAdvertisement(
                $authUser,
                (int) $rentalId
            );

        Response::success(
            $result,
            'Advertisement subscription created successfully'
        );

    } catch (Throwable $e) {

        Response::error(
            $e->getMessage(),
            $this->statusFromException($e)
        );
    }
}

}