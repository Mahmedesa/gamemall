<?php
namespace App\Services;

use App\Core\Database;
use PDO;
use RuntimeException;
use Throwable;

class StoreReviewService
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::connection();
    }

    /**
     * التأكد من أن الحساب الحالي عميل
     */
    private function currentCustomerId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'customer') {
            throw new RuntimeException(
                'Only customer accounts can write store reviews',
                403
            );
        }

        $customerId = $authUser['customer_id'] ?? null;

        if (!$customerId) {
            throw new RuntimeException(
                'Customer account is not linked properly',
                403
            );
        }

        return (int) $customerId;
    }

    /**
     * التحقق من صحة التقييم
     */
    private function validateRating($rating): int
    {
        if (
            filter_var($rating, FILTER_VALIDATE_INT) === false ||
            (int) $rating < 1 ||
            (int) $rating > 5
        ) {
            throw new RuntimeException(
                'Rating must be an integer between 1 and 5',
                422
            );
        }

        return (int) $rating;
    }

    /**
     * ملخص تقييمات متجر
     */
    public function summary(int $storeId): array
    {
        $stmt = $this->db->prepare("
            SELECT
                COUNT(*) AS reviews_count,
                COALESCE(ROUND(AVG(rating), 2), 0) AS average_rating
            FROM store_reviews
            WHERE store_id = ?
              AND is_active = 1
              AND is_deleted = 0
              AND is_verified_purchase = 1
        ");

        $stmt->execute([$storeId]);

        $summary = $stmt->fetch(PDO::FETCH_ASSOC);

        $breakdownStmt = $this->db->prepare("
            SELECT
                rating,
                COUNT(*) AS total
            FROM store_reviews
            WHERE store_id = ?
              AND is_active = 1
              AND is_deleted = 0
              AND is_verified_purchase = 1
            GROUP BY rating
        ");

        $breakdownStmt->execute([$storeId]);

        $breakdown = [
            1 => 0,
            2 => 0,
            3 => 0,
            4 => 0,
            5 => 0
        ];

        foreach ($breakdownStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $breakdown[(int) $row['rating']] = (int) $row['total'];
        }

        return [
            'reviews_count' => (int) $summary['reviews_count'],
            'average_rating' => (float) $summary['average_rating'],
            'rating_breakdown' => $breakdown
        ];
    }

    /**
     * عرض تقييمات متجر للعملاء
     */
    public function listByStore(int $storeId): array
    {
        $storeStmt = $this->db->prepare("
            SELECT store_id, shop_name
            FROM shop_vendors_stores
            WHERE store_id = ?
              AND is_active = 1
            LIMIT 1
        ");

        $storeStmt->execute([$storeId]);

        $store = $storeStmt->fetch(PDO::FETCH_ASSOC);

        if (!$store) {
            throw new RuntimeException('Store not found', 404);
        }

$stmt = $this->db->prepare("
    SELECT
        sr.review_id,
        sr.rating,
        sr.review_text,
        sr.created_at,
        'Verified Customer' AS reviewer_label
    FROM store_reviews sr
    WHERE sr.store_id = ?
      AND sr.is_active = 1
      AND sr.is_deleted = 0
      AND sr.is_verified_purchase = 1
    ORDER BY sr.created_at DESC
");

        $stmt->execute([$storeId]);

        return [
            'store' => $store,
            'summary' => $this->summary($storeId),
            'reviews' => $stmt->fetchAll(PDO::FETCH_ASSOC)
        ];
    }

    /**
     * إضافة تقييم متجر بعد استلام الطلب
     */
    public function create(array $authUser, array $data): array
    {
        $customerId = $this->currentCustomerId($authUser);

        $orderId = $data['order_id'] ?? null;

        if (
            filter_var($orderId, FILTER_VALIDATE_INT) === false ||
            (int) $orderId <= 0
        ) {
            throw new RuntimeException(
                'A valid order_id is required',
                422
            );
        }

        $orderId = (int) $orderId;

        $rating = $this->validateRating(
            $data['rating'] ?? null
        );

        /*
         * الطلب لازم يكون:
         * - تابع للعميل الحالي
         * - تم تسليمه DELIVERED
         * - تابع لمتجر فعال
         */
        $orderStmt = $this->db->prepare("
            SELECT
                o.order_id,
                o.store_id,
                o.customer_id,
                o.order_status
            FROM shop_stores_orders o
            INNER JOIN shop_vendors_stores s
                ON s.store_id = o.store_id
            WHERE o.order_id = ?
              AND o.customer_id = ?
              AND o.order_status = 'DELIVERED'
              AND s.is_active = 1
            LIMIT 1
        ");

        $orderStmt->execute([
            $orderId,
            $customerId
        ]);

        $order = $orderStmt->fetch(PDO::FETCH_ASSOC);

        if (!$order) {
            throw new RuntimeException(
                'You can only review a store after receiving its order',
                403
            );
        }

        $storeId = (int) $order['store_id'];

        /*
         * منع تكرار تقييم نفس الطلب.
         * يسمح بتقييم المتجر مرة أخرى عند استلام طلب جديد.
         */
        $existingStmt = $this->db->prepare("
            SELECT review_id
            FROM store_reviews
            WHERE store_id = ?
              AND order_id = ?
            LIMIT 1
        ");

        $existingStmt->execute([
            $storeId,
            $orderId
        ]);

        if ($existingStmt->fetch(PDO::FETCH_ASSOC)) {
            throw new RuntimeException(
                'You have already reviewed this order',
                409
            );
        }

        $reviewText = trim(
            (string) ($data['review_text'] ?? '')
        );
        if (mb_strlen($reviewText, 'UTF-8') > 2000) {
    throw new RuntimeException(
        'Review text cannot exceed 2000 characters',
        422
    );
}

        try {
            $this->db->beginTransaction();

            $insertStmt = $this->db->prepare("
                INSERT INTO store_reviews (
                    store_id,
                    customer_id,
                    order_id,
                    rating,
                    review_text,
                    is_verified_purchase,
                    is_active,
                    is_deleted
                ) VALUES (?, ?, ?, ?, ?, 1, 1, 0)
            ");

            $insertStmt->execute([
                $storeId,
                $customerId,
                $orderId,
                $rating,
                $reviewText !== '' ? $reviewText : null
            ]);

            $reviewId = (int) $this->db->lastInsertId();

            $this->db->commit();

            $reviewStmt = $this->db->prepare("
    SELECT
        review_id,
        rating,
        review_text,
        created_at,
        'Verified Customer' AS reviewer_label
    FROM store_reviews
    WHERE review_id = ?
    LIMIT 1
");


            $reviewStmt->execute([$reviewId]);

            return [
                'review' => $reviewStmt->fetch(PDO::FETCH_ASSOC),
                'summary' => $this->summary($storeId)
            ];

        } catch (Throwable $e) {

            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            // معالجة حالة التقييم المكرر من UNIQUE KEY
            if ($e instanceof \PDOException) {
    $errorInfo = $e->errorInfo ?? [];

    // MySQL duplicate entry error
    if (
        ($errorInfo[0] ?? null) === '23000' &&
        (int) ($errorInfo[1] ?? 0) === 1062
    ) {
        throw new RuntimeException(
            'You have already reviewed this order',
            409
        );
    }
}

            throw $e;
        }
    }

    /**
     * تقييمات العميل نفسه
     */
    public function myReviews(array $authUser): array
    {
        $customerId = $this->currentCustomerId($authUser);

        $stmt = $this->db->prepare("
    SELECT
        sr.review_id,
        sr.store_id,
        sr.order_id,
        sr.rating,
        sr.review_text,
        sr.created_at,
        sr.updated_at,
        s.shop_name,
        'Verified Customer' AS reviewer_label
    FROM store_reviews sr
    INNER JOIN shop_vendors_stores s
        ON s.store_id = sr.store_id
    WHERE sr.customer_id = ?
      AND sr.is_deleted = 0
      AND sr.is_active = 1
AND sr.is_verified_purchase = 1
    ORDER BY sr.created_at DESC
");

        $stmt->execute([$customerId]);

        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }
}