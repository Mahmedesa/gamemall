<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Request;
use App\Core\Response;
use App\Services\RegistrationValidator;
use App\Services\VendorApprovalService;
use Throwable;

/**
 * Vendor list, block and restore for admins. Access is checked by VendorApproverMiddleware.
 */
class VendorApprovalController
{
    /** GET /api/user/vendors?status=all|active|suspended|rejected|pending|deleted&page=1&per_page=20 */
    public function index(): void
    {
        $this->run(fn() => [
            (new VendorApprovalService())->list(
                is_string($_GET['status'] ?? null) ? $_GET['status'] : 'all',
                (int) ($_GET['page'] ?? 1),
                (int) ($_GET['per_page'] ?? 20)
            ),
            'Vendors fetched successfully',
        ]);
    }

    /** POST /api/user/vendors/restore {vendor_id} */
    public function restore(): void
    {
        $this->run(function () {
            $data = (new Request())->all();

            return [
                (new VendorApprovalService())->restore(Auth::user(), $this->vendorId($data)),
                'Vendor restored successfully',
            ];
        });
    }

    /** POST /api/user/vendors/block {vendor_id, reason} */
    public function block(): void
    {
        $this->run(function () {
            $data = (new Request())->all();

            return [
                (new VendorApprovalService())->block(
                    Auth::user(),
                    $this->vendorId($data),
                    is_string($data['reason'] ?? null) ? $data['reason'] : ''
                ),
                'Vendor blocked successfully',
            ];
        });
    }

    private function vendorId(array $data): int
    {
        $id = filter_var($data['vendor_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

        if ($id === false) {
            throw RegistrationValidator::fieldError(
                'vendor_id',
                'REQUIRED',
                'رقم البائع مطلوب',
                'A valid vendor_id is required'
            );
        }

        return $id;
    }

    private function run(callable $action): void
    {
        try {
            [$data, $message] = $action();
        } catch (Throwable $e) {
            Response::exception($e);
        }

        Response::success($data, $message);
    }
}
