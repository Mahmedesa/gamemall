<?php

namespace App\Services;

use App\Models\Advertisement;
use RuntimeException;
use Throwable;
use App\Services\NotificationService;

class AdvertisementService
{
    private Advertisement $advertisement;

    private const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
    private const MAX_VIDEO_SIZE = 50 * 1024 * 1024;
    

    public function __construct()
{
    $this->advertisement = new Advertisement();
    $this->notificationService = new NotificationService();
}

    private function requireVendor(array $user): int
    {
        if (($user['account_type'] ?? null) !== 'vendor') {
            throw new RuntimeException('Vendor access required', 403);
        }

        $vendorId = (int) ($user['vendor_id'] ?? 0);

        if ($vendorId <= 0) {
            throw new RuntimeException(
                'Vendor account is not linked properly',
                403
            );
        }

        return $vendorId;
    }

    private NotificationService $notificationService;

    private function validateTitle($title): string
    {
        $title = trim((string) $title);

        if ($title === '') {
            throw new RuntimeException(
                'Advertisement title is required',
                422
            );
        }

        if (mb_strlen($title, 'UTF-8') > 200) {
            throw new RuntimeException(
                'Advertisement title cannot exceed 200 characters',
                422
            );
        }

        return $title;
    }

    private function validateDescription($description): ?string
    {
        $description = trim((string) ($description ?? ''));

        if (mb_strlen($description, 'UTF-8') > 5000) {
            throw new RuntimeException(
                'Advertisement description is too long',
                422
            );
        }

        return $description === '' ? null : $description;
    }

    private function validateUpload(
        array $file,
        string $mediaType
    ): string {
        if (
            !isset($file['error']) ||
            is_array($file['error'])
        ) {
            throw new RuntimeException(
                'Invalid advertisement upload',
                422
            );
        }

        if ($file['error'] !== UPLOAD_ERR_OK) {
            throw new RuntimeException(
                'Advertisement upload failed. Check PHP upload limits.',
                422
            );
        }

        if (
            empty($file['tmp_name']) ||
            !is_uploaded_file($file['tmp_name'])
        ) {
            throw new RuntimeException(
                'Invalid uploaded file',
                422
            );
        }

        $size = (int) ($file['size'] ?? 0);

        if ($size <= 0) {
            throw new RuntimeException('Empty file is not allowed', 422);
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($file['tmp_name']);

        if ($mediaType === 'IMAGE') {
            if ($size > self::MAX_IMAGE_SIZE) {
                throw new RuntimeException(
                    'Image must not exceed 10 MB',
                    422
                );
            }

            $allowed = [
                'image/jpeg' => 'jpg',
                'image/png' => 'png',
                'image/webp' => 'webp'
            ];

            if (!isset($allowed[$mime])) {
                throw new RuntimeException(
                    'Only JPG, PNG and WEBP images are allowed',
                    422
                );
            }

            if (@getimagesize($file['tmp_name']) === false) {
                throw new RuntimeException(
                    'Invalid image file',
                    422
                );
            }

            return $allowed[$mime];
        }

        if ($mediaType === 'VIDEO') {
            if ($size > self::MAX_VIDEO_SIZE) {
                throw new RuntimeException(
                    'Video must not exceed 50 MB',
                    422
                );
            }

            if ($mime !== 'video/mp4') {
                throw new RuntimeException(
                    'Only MP4 videos are allowed',
                    422
                );
            }

            return 'mp4';
        }

        throw new RuntimeException(
            'media_type must be IMAGE or VIDEO',
            422
        );
    }

    private function saveMediaFile(
        array $file,
        string $mediaType,
        int $storeId
    ): string {
        $extension = $this->validateUpload($file, $mediaType);

        $serverRoot = dirname(__DIR__, 2);

        $relativeDirectory =
            'upload/advertisements/store_' . $storeId;

        $absoluteDirectory = $serverRoot
            . DIRECTORY_SEPARATOR
            . str_replace('/', DIRECTORY_SEPARATOR, $relativeDirectory);

        if (
            !is_dir($absoluteDirectory) &&
            !mkdir($absoluteDirectory, 0755, true) &&
            !is_dir($absoluteDirectory)
        ) {
            throw new RuntimeException(
                'Could not create advertisement upload directory',
                500
            );
        }

        if (!is_writable($absoluteDirectory)) {
            throw new RuntimeException(
                'Advertisement upload directory is not writable',
                500
            );
        }

        $fileName = bin2hex(random_bytes(16)) . '.' . $extension;

        $absolutePath = $absoluteDirectory
            . DIRECTORY_SEPARATOR
            . $fileName;

        if (!move_uploaded_file($file['tmp_name'], $absolutePath)) {
            throw new RuntimeException(
                'Could not save advertisement media',
                500
            );
        }

        return $relativeDirectory . '/' . $fileName;
    }

    /**
     * Create advertisement for an active subscription.
     */
    public function create(
        array $user,
        array $data,
        array $file
    ): array {
        $vendorId = $this->requireVendor($user);

        $storeId = (int) ($data['store_id'] ?? 0);
        $subscriptionId = (int) ($data['subscription_id'] ?? 0);

        if ($storeId <= 0 || $subscriptionId <= 0) {
            throw new RuntimeException(
                'Valid store_id and subscription_id are required',
                422
            );
        }

        if (!$this->advertisement->vendorOwnsStore($storeId, $vendorId)) {
            throw new RuntimeException(
                'You do not have an active assignment for this store',
                403
            );
        }

        $subscription = $this->advertisement->findActiveSubscription(
            $subscriptionId,
            $storeId,
            $vendorId
        );

        if (!$subscription) {
            throw new RuntimeException(
                'An active advertisement subscription is required',
                403
            );
        }

        $title = $this->validateTitle($data['title'] ?? '');
        $description = $this->validateDescription(
            $data['description'] ?? null
        );

        $mediaType = strtoupper(
            trim((string) ($data['media_type'] ?? ''))
        );

        $mediaPath = $this->saveMediaFile(
            $file,
            $mediaType,
            $storeId
        );

        try {
            $advertisementId = $this->advertisement->create([
                'subscription_id' => $subscriptionId,
                'store_id' => $storeId,
                'vendor_id' => $vendorId,
                'title' => $title,
                'description' => $description,
                'media_type' => $mediaType,
                'media_path' => $mediaPath,
                'thumbnail_path' => null,
                'content_month' => date('Y-m-01')
            ]);

            $result = $this->advertisement->find($advertisementId);

            if (!$result) {
                throw new RuntimeException(
                    'Advertisement was created but could not be retrieved',
                    500
                );
            }

            return $result;

        } catch (Throwable $e) {
            $absolutePath = dirname(__DIR__, 2)
                . DIRECTORY_SEPARATOR
                . str_replace('/', DIRECTORY_SEPARATOR, $mediaPath);

            if (is_file($absolutePath)) {
                unlink($absolutePath);
            }

            throw $e;
        }
    }

    public function getActiveMallAdvertisements(): array
{
    $advertisementModel = new \App\Models\Advertisement();

    return $advertisementModel->getActiveMallAdvertisements();
}
public function getSynchronizedMallPlayback(): array
{
    return $this->advertisement->getSynchronizedMallPlayback();
}

/**
 * Admin: Get pending advertisements.
 */
public function getPendingAdvertisements(array $user): array
{
    $this->requireAdmin($user);

    return $this->advertisement->getPendingAdvertisements();
}

/**
 * Admin: Approve advertisement and notify vendor.
 */
public function approveAdvertisement(
    array $user,
    int $advertisementId
): array {
    $this->requireAdmin($user);

    if ($advertisementId <= 0) {
        throw new RuntimeException('Invalid advertisement ID', 422);
    }

    $ad = $this->advertisement->find($advertisementId);

    if (!$ad) {
        throw new RuntimeException('Advertisement not found', 404);
    }

    if ($ad['moderation_status'] === 'APPROVED') {
    $this->notificationService->create([
        'recipient_type' => 'VENDOR',
        'recipient_id' => (int) $ad['Vendors_com_id'],
        'notification_type' => 'ADVERTISEMENT_APPROVED',
        'title' => 'تمت الموافقة على إعلانك 🎉',
        'message' => 'تمت الموافقة على إضافة إعلانك، يمكنك الآن نشر إعلانك في X CITY Mall.',
        'related_type' => 'ADVERTISEMENT',
        'related_id' => $advertisementId,
        'event_key' => 'ADVERTISEMENT_APPROVED_' . $advertisementId
    ]);

    return [
        'advertisement_id' => $advertisementId,
        'moderation_status' => 'APPROVED',
        'is_active' => 1
    ];
}

if ($ad['moderation_status'] !== 'PENDING') {
    throw new RuntimeException(
        'Advertisement is not pending review',
        409
    );
}

    $updated = $this->advertisement->updateModerationStatus(
        $advertisementId,
        'APPROVED'
    );

    if (!$updated) {
        throw new RuntimeException(
            'Advertisement status changed. Please refresh.',
            409
        );
    }

    $this->notificationService->create([
        'recipient_type' => 'VENDOR',
        'recipient_id' => (int) $ad['Vendors_com_id'],
        'notification_type' => 'ADVERTISEMENT_APPROVED',
        'title' => 'تمت الموافقة على إعلانك 🎉',
        'message' => 'تمت الموافقة على إضافة إعلانك، يمكنك الآن نشر إعلانك في X CITY Mall.',
        'related_type' => 'ADVERTISEMENT',
        'related_id' => $advertisementId,
        'event_key' => 'ADVERTISEMENT_APPROVED_' . $advertisementId
    ]);

    return [
        'advertisement_id' => $advertisementId,
        'moderation_status' => 'APPROVED',
        'is_active' => 1
    ];
}

/**
 * Admin: Reject advertisement.
 */
public function rejectAdvertisement(
    array $user,
    int $advertisementId
): array {
    $this->requireAdmin($user);

    if ($advertisementId <= 0) {
        throw new RuntimeException('Invalid advertisement ID', 422);
    }

    $ad = $this->advertisement->find($advertisementId);

    if (!$ad) {
        throw new RuntimeException('Advertisement not found', 404);
    }

    if ($ad['moderation_status'] !== 'PENDING') {
        throw new RuntimeException(
            'Advertisement is not pending review',
            409
        );
    }

    $updated = $this->advertisement->updateModerationStatus(
        $advertisementId,
        'REJECTED'
    );

    if (!$updated) {
        throw new RuntimeException(
            'Advertisement status changed. Please refresh.',
            409
        );
    }

    return [
        'advertisement_id' => $advertisementId,
        'moderation_status' => 'REJECTED',
        'is_active' => 0
    ];
}

/**
 * Only system users can manage advertisements.
 */
private function requireAdmin(array $user): void
{
    if (($user['account_type'] ?? null) !== 'user') {
        throw new RuntimeException('Admin access required', 403);
    }
}
}
