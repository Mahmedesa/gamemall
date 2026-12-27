<?php

namespace App\Services;

use App\Core\Database;
use App\Core\Lang;
use App\Core\Auth;
use RuntimeException;

class NotificationService
{
    private function getRecipient(): array
    {
        $user = Auth::user();

        $type = strtolower(
            trim((string) ($user['account_type'] ?? ''))
        );

        if ($type === 'vendor') {
            $id = (int) ($user['vendor_id'] ?? 0);
            $recipientType = 'VENDOR';

        } elseif ($type === 'customer') {
            $id = (int) ($user['customer_id'] ?? 0);
            $recipientType = 'CUSTOMER';

        } elseif ($type === 'user') {
            $id = (int) ($user['user_id'] ?? 0);
            $recipientType = 'ADMIN';

        } else {
            throw new RuntimeException(
                'Unsupported notification recipient type',
                403
            );
        }

        if ($id <= 0) {
            throw new RuntimeException(
                'Notification recipient ID is missing',
                422
            );
        }

        return [
            'recipient_type' => $recipientType,
            'recipient_id' => $id,
        ];
    }

    /**
     * Create notification for any account.
     */
    public function create(array $data): bool
    {
        $recipientType = strtoupper(
            trim((string) ($data['recipient_type'] ?? ''))
        );

        $recipientId = (int) ($data['recipient_id'] ?? 0);

        $allowedTypes = ['VENDOR', 'CUSTOMER', 'ADMIN'];

        if (
            !in_array($recipientType, $allowedTypes, true) ||
            $recipientId <= 0
        ) {
            throw new RuntimeException(
                'Invalid notification recipient',
                422
            );
        }

        $title = trim((string) ($data['title'] ?? ''));
        $message = trim((string) ($data['message'] ?? ''));
        $notificationType = trim(
            (string) ($data['notification_type'] ?? '')
        );
        $eventKey = trim((string) ($data['event_key'] ?? ''));

        if (
            $title === '' ||
            $message === '' ||
            $notificationType === '' ||
            $eventKey === ''
        ) {
            throw new RuntimeException(
                'Notification required fields are missing',
                422
            );
        }

        $db = Database::connection();

        $stmt = $db->prepare(
            "INSERT INTO notifications (
                recipient_type,
                recipient_id,
                notification_type,
                title,
                message,
                related_type,
                related_id,
                event_key
            ) VALUES (
                :recipient_type,
                :recipient_id,
                :notification_type,
                :title,
                :message,
                :related_type,
                :related_id,
                :event_key
            )
            ON DUPLICATE KEY UPDATE
                notification_id = notification_id"
        );

        $stmt->execute([
            'recipient_type' => $recipientType,
            'recipient_id' => $recipientId,
            'notification_type' => $notificationType,
            'title' => $title,
            'message' => $message,
            'related_type' => $data['related_type'] ?? null,
            'related_id' => $data['related_id'] ?? null,
            'event_key' => $eventKey,
        ]);

        return $stmt->rowCount() === 1;
    }

    /**
     * Get current authenticated account notifications.
     */
    public function getMine(
        int $limit = 30,
        int $offset = 0
    ): array {

        $recipient = $this->getRecipient();

        $limit = max(1, min($limit, 100));
        $offset = max(0, $offset);

        $db = Database::connection();

        $stmt = $db->prepare(
            "SELECT *
             FROM notifications
             WHERE recipient_type = :recipient_type
             AND recipient_id = :recipient_id
             ORDER BY created_at DESC, notification_id DESC
             LIMIT :limit OFFSET :offset"
        );

        $stmt->bindValue(
            ':recipient_type',
            $recipient['recipient_type']
        );

        $stmt->bindValue(
            ':recipient_id',
            $recipient['recipient_id'],
            \PDO::PARAM_INT
        );

        $stmt->bindValue(
            ':limit',
            $limit,
            \PDO::PARAM_INT
        );

        $stmt->bindValue(
            ':offset',
            $offset,
            \PDO::PARAM_INT
        );

        $stmt->execute();

        // stored in Arabic; shown in the language of the website or app
        return array_map(
            fn (array $row) => [
                'title' => Lang::text($row['title']),
                'message' => Lang::text($row['message']),
            ] + $row,
            $stmt->fetchAll()
        );
    }

    /**
     * Count unread notifications.
     */
    public function unreadCount(): int
    {
        $recipient = $this->getRecipient();

        $db = Database::connection();

        $stmt = $db->prepare(
            "SELECT COUNT(*)
             FROM notifications
             WHERE recipient_type = :recipient_type
             AND recipient_id = :recipient_id
             AND is_read = 0"
        );

        $stmt->execute($recipient);

        return (int) $stmt->fetchColumn();
    }

    /**
     * Mark one notification as read.
     */
    public function markAsRead(int $notificationId): bool
    {
        if ($notificationId <= 0) {
            throw new RuntimeException(
                'Invalid notification ID',
                422
            );
        }

        $recipient = $this->getRecipient();

        $db = Database::connection();

        $stmt = $db->prepare(
            "UPDATE notifications
             SET is_read = 1,
                 read_at = CURRENT_TIMESTAMP
             WHERE notification_id = :notification_id
             AND recipient_type = :recipient_type
             AND recipient_id = :recipient_id
             AND is_read = 0"
        );

        $stmt->execute([
            'notification_id' => $notificationId,
            'recipient_type' => $recipient['recipient_type'],
            'recipient_id' => $recipient['recipient_id'],
        ]);

        return $stmt->rowCount() > 0;
    }
}
