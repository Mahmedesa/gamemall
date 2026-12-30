<?php

namespace App\Controllers;
use PDOException;

use App\Core\Auth;
use App\Core\Response;
use App\Services\VoiceService;
use RuntimeException;
use Throwable;

class VoiceController
{
    private VoiceService $voiceService;

    public function __construct()
    {
        $this->voiceService = new VoiceService();
    }

    /**
     * Read request data from POST or JSON body.
     */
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

    /**
     * Get authenticated user.
     */
   private function getAuthUser(): array
{
    $user = Auth::user();

    if (!is_array($user)) {
        throw new RuntimeException(
            'Authentication required.',
            401
        );
    }

    if (($user['account_type'] ?? '') !== 'customer') {
        throw new RuntimeException(
            'Only customers can use voice chat.',
            403
        );
    }

    $customerId = (int) ($user['customer_id'] ?? 0);

    if ($customerId <= 0) {
        throw new RuntimeException(
            'Customer profile not found.',
            403
        );
    }

    $user['auth_id'] = (int) ($user['auth_id'] ?? 0);
    $user['session_id'] = (int) ($user['session_id'] ?? 0);
    $user['customer_id'] = $customerId;

    if ($user['auth_id'] <= 0 || $user['session_id'] <= 0) {
        throw new RuntimeException(
            'Invalid authentication session.',
            401
        );
    }

    return $user;
}

   /**
 * Handle controller errors.
 */
private function handleError(Throwable $e): void
{
    $code = (int) $e->getCode();

    $allowedStatuses = [
        401,
        403,
        404,
        409,
        422,
        503,
    ];

    if (in_array($code, $allowedStatuses, true)) {
        $status = $code;
    } elseif ($e instanceof PDOException) {
        $status = 500;
    } elseif ($e instanceof RuntimeException) {
        $status = 400;
    } else {
        $status = 500;
    }

    if ($status === 500) {
        error_log(
            'VoiceController Error: ' . $e->getMessage()
        );

        Response::error(
            'An internal server error occurred.',
            500
        );

        return;
    }

    Response::error($e->getMessage(), $status);
}

    /**
     * POST /api/voice/start
     */
    public function start(): void
    {
        try {
            $authUser = $this->getAuthUser();
            $data = $this->getRequestData();

            $result = $this->voiceService->start(
                $authUser,
                $data
            );

            Response::success(
                $result,
                'Voice chat started successfully.',
                201
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * GET /api/voice/ice
     */
    public function iceServers(): void
    {
        try {
            header('Cache-Control: no-store');

            Response::success(
                $this->voiceService->iceServers($this->getAuthUser()),
                'Voice connection settings retrieved successfully.'
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /api/voice/position
     */
    public function updatePosition(): void
    {
        try {
            $authUser = $this->getAuthUser();
            $data = $this->getRequestData();

            $presenceId = (int) ($data['presence_id'] ?? 0);

            $result = $this->voiceService->updatePosition(
                $authUser,
                $presenceId,
                $data
            );

            Response::success(
                $result,
                'Voice position updated successfully.'
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * GET /api/voice/nearby
     */
    public function nearby(): void
    {
        try {
            $authUser = $this->getAuthUser();

            $presenceId = (int) ($_GET['presence_id'] ?? 0);

            $result = $this->voiceService->nearby(
                $authUser,
                $presenceId
            );

            Response::success(
                $result,
                'Nearby customers retrieved successfully.'
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /api/voice/signal/send
     */
    public function sendSignal(): void
    {
        try {
            $authUser = $this->getAuthUser();
            $data = $this->getRequestData();

            $senderPresenceId = (int) (
                $data['sender_presence_id'] ?? 0
            );

            $receiverPresenceId = (int) (
                $data['receiver_presence_id'] ?? 0
            );

            $signalType = (string) (
                $data['signal_type'] ?? ''
            );

            $signalData = $data['signal_data'] ?? [];

            if (!is_array($signalData)) {
                throw new RuntimeException(
                    'Signal data must be an object.',
                    422
                );
            }

            $result = $this->voiceService->sendSignal(
                $authUser,
                $senderPresenceId,
                $receiverPresenceId,
                $signalType,
                $signalData
            );

            Response::success(
                $result,
                'Voice signal sent successfully.',
                201
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * GET /api/voice/signal/receive
     */
    public function receiveSignals(): void
    {
        try {
            $authUser = $this->getAuthUser();

            $presenceId = (int) (
                $_GET['presence_id'] ?? 0
            );

            $result = $this->voiceService->receiveSignals(
                $authUser,
                $presenceId
            );

            Response::success(
                $result,
                'Voice signals retrieved successfully.'
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }

    /**
     * POST /api/voice/stop
     */
    public function stop(): void
    {
        try {
            $authUser = $this->getAuthUser();
            $data = $this->getRequestData();

            $presenceId = (int) (
                $data['presence_id'] ?? 0
            );

            $result = $this->voiceService->stop(
                $authUser,
                $presenceId
            );

            Response::success(
                $result,
                'Voice chat stopped successfully.'
            );

        } catch (Throwable $e) {
            $this->handleError($e);
        }
    }
}
