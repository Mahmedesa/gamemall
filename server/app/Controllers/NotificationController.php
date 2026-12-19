<?php

namespace App\Controllers;

use App\Services\NotificationService;
use App\Core\Response;
use RuntimeException;
use Throwable;

class NotificationController
{
    private NotificationService $notificationService;

    public function __construct()
    {
        $this->notificationService = new NotificationService();
    }

    /**
     * Get current user's notifications.
     */
    public function index(): void
    {
        try {
            $notifications = $this->notificationService->getMine();

            $unreadCount = $this->notificationService->unreadCount();

            Response::success([
                'notifications' => $notifications,
                'unread_count' => $unreadCount,
            ]);

        } catch (Throwable $e) {
            $this->handleException($e);
        }
    }

    /**
     * Mark one notification as read.
     */
    public function markAsRead(): void
{
    try {
        $input = json_decode(
            file_get_contents('php://input'),
            true
        );

        if (!is_array($input)) {
            throw new RuntimeException(
                'Invalid request body',
                400
            );
        }

        $notificationId = (int) (
            $input['notification_id'] ?? 0
        );

        $updated = $this->notificationService->markAsRead(
            $notificationId
        );

        if (!$updated) {
            throw new RuntimeException(
                'Notification not found or already read',
                404
            );
        }

        Response::success([
            'notification_id' => $notificationId,
            'is_read' => true,
        ]);

    } catch (Throwable $e) {
        $this->handleException($e);
    }
}

    private function handleException(Throwable $e): void
    {
        $status = (int) $e->getCode();

        if ($status < 400 || $status > 599) {
            $status = 500;
        }

        Response::error(
            $e->getMessage(),
            $status
        );
    }
}
