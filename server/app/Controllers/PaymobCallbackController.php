<?php

namespace App\Controllers;

use App\Core\ApiException;
use App\Core\Response;
use App\Services\PaymobNotificationService;
use Throwable;

class PaymobCallbackController
{
    /**
     * POST /api/payment/paymob/webhook
     * POST /api/paymob/callback/processed
     *
     * The same for both: Paymob gets one address, and either one works.
     */
    public function handleProcessed(): void
    {
        try {
            $payload = json_decode((string) file_get_contents('php://input'), true);
            $hmac = $_GET['hmac'] ?? $_SERVER['HTTP_HMAC'] ?? '';

            $done = (new PaymobNotificationService())->handle(
                is_array($payload) ? $payload : [],
                is_string($hmac) ? trim($hmac) : ''
            );

            Response::success([], $done);
        } catch (ApiException $e) {
            Response::fail($e);
        } catch (Throwable $e) {
            // Paymob sends it again unless the answer is 2xx
            $status = (int) $e->getCode();
            if ($status < 400 || $status > 499) {
                Response::exception($e);
            }

            error_log('Paymob notification refused: ' . $e->getMessage());
            Response::error($e->getMessage(), $status);
        }
    }
}
