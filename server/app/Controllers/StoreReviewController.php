<?php
namespace App\Controllers;

use App\Core\Auth;
use App\Core\Response;
use App\Services\StoreReviewService;
use RuntimeException;
use Throwable;

class StoreReviewController
{
    private StoreReviewService $storeReviewService;

    public function __construct()
    {
        $this->storeReviewService = new StoreReviewService();
    }

    /**
     * قراءة بيانات JSON أو POST
     */
    private function getRequestData(): array
    {
        $contentType = $_SERVER['CONTENT_TYPE'] ?? '';

        if (stripos($contentType, 'application/json') !== false) {
            $rawInput = file_get_contents('php://input');
            $data = json_decode($rawInput, true);

            return is_array($data) ? $data : [];
        }

        return $_POST;
    }

    /**
     * استخراج store_id والتحقق منه
     */
    private function getStoreId(): int
    {
        $storeId = $_GET['store_id'] ?? null;

        if (
            filter_var($storeId, FILTER_VALIDATE_INT) === false ||
            (int) $storeId <= 0
        ) {
            throw new RuntimeException('A valid store_id is required', 422);
        }

        return (int) $storeId;
    }

    /**
     * تحديد HTTP status المناسب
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
     * GET /api/reviews/store?store_id=1
     *
     * عرض تقييمات متجر للعملاء والبائعين.
     * بيانات العميل لا تظهر في الاستجابة.
     */
    public function byStore(): void
    {
        try {
            $storeId = $this->getStoreId();

            $result = $this->storeReviewService->listByStore($storeId);

            Response::success(
                $result,
                'Store reviews retrieved successfully'
            );

        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * POST /api/customer/store-reviews
     *
     * إضافة تقييم متجر بعد استلام الطلب.
     */
    public function store(): void
    {
        try {
            $authUser = Auth::user();
            $data = $this->getRequestData();

            $result = $this->storeReviewService->create(
                $authUser,
                $data
            );

            Response::success(
                $result,
                'Store review submitted successfully',
                201
            );

        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }

    /**
     * GET /api/customer/store-reviews
     *
     * عرض تقييمات المتجر التي أضافها العميل الحالي.
     */
    public function myReviews(): void
    {
        try {
            $authUser = Auth::user();

            $reviews = $this->storeReviewService->myReviews(
                $authUser
            );

            Response::success(
                ['reviews' => $reviews],
                'Your store reviews retrieved successfully'
            );

        } catch (Throwable $e) {
            Response::error(
                $e->getMessage(),
                $this->statusFromException($e)
            );
        }
    }
}
