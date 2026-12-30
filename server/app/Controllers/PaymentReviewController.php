<?php

namespace App\Controllers;

use App\Core\Response;
use App\Services\PaymentReviewService;
use Throwable;

/**
 * Payments to check, for admins. Access is checked by VendorApproverMiddleware.
 */
class PaymentReviewController
{
    /** GET /api/user/payments/review?kind=all|order|rent|advert&page=1&per_page=20 */
    public function index(): void
    {
        try {
            $data = (new PaymentReviewService())->list(
                is_string($_GET['kind'] ?? null) ? $_GET['kind'] : 'all',
                (int) ($_GET['page'] ?? 1),
                (int) ($_GET['per_page'] ?? 20)
            );
        } catch (Throwable $e) {
            Response::exception($e);
        }

        Response::success($data, 'Payments to check fetched successfully');
    }
}
