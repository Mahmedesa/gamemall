<?php

namespace App\Services;

use App\Models\Store;
use App\Core\Database;
use RuntimeException;

class StoreService
{
    private Store $store;

    public function __construct()
    {
        $this->store = new Store();
    }

    /**
     * التأكد إن الحساب الحالي "vendor" وإرجاع الـ Vendors_com_id بتاعه
     */
    private function currentVendorId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'vendor') {
            throw new RuntimeException(
                'Only vendor accounts can manage stores',
                403
            );
        }

        $vendorId = $authUser['vendor_id'] ?? null;

        if (!$vendorId) {
            throw new RuntimeException(
                'Vendor account is not linked to a company',
                403
            );
        }

        return (int) $vendorId;
    }


/**
 * التحقق من أن المحل مخصص للبائع الحالي
 * من خلال Assignment نشط فقط.
 */
private function vendorOwnsStore(
    int $vendorId,
    int $storeId
): bool {
    $db = Database::connection();

    $stmt = $db->prepare(
        "SELECT 1
         FROM shop_store_vendor_assignments
         WHERE store_id = ?
           AND Vendors_com_id = ?
           AND assignment_status = 'ACTIVE'
         LIMIT 1"
    );

    $stmt->execute([
        $storeId,
        $vendorId
    ]);

    return (bool) $stmt->fetchColumn();
}


    /**
 * إضافة ملخص تقييمات المحلات لمجموعة محلات.
 * مصدر التقييمات هو store_reviews فقط، وليس تقييمات المنتجات.
 */
private function withRatingsList(array $stores): array
{
    if ($stores === []) {
        return [];
    }

    $storeIds = array_values(array_unique(array_map(
        static fn(array $store): int => (int) $store['store_id'],
        $stores
    )));

    $placeholders = implode(',', array_fill(0, count($storeIds), '?'));

    $db = Database::connection();

    $stmt = $db->prepare(
        "SELECT
            store_id,
            COUNT(*) AS reviews_count,
            AVG(rating) AS average_rating
         FROM store_reviews
         WHERE store_id IN ($placeholders)
           AND is_active = 1
           AND is_deleted = 0
           AND is_verified_purchase = 1
         GROUP BY store_id"
    );

    $stmt->execute($storeIds);

    $ratingsByStore = [];

    foreach ($stmt->fetchAll(\PDO::FETCH_ASSOC) as $row) {
        $ratingsByStore[(int) $row['store_id']] = [
            'average_rating' => round((float) $row['average_rating'], 1),
            'reviews_count' => (int) $row['reviews_count']
        ];
    }

    foreach ($stores as &$store) {
        $storeId = (int) $store['store_id'];

        $store['store_rating'] = $ratingsByStore[$storeId] ?? [
            'average_rating' => 0,
            'reviews_count' => 0
        ];
    }

    unset($store);

    return $stores;
}

/**
 * إضافة ملخص التقييم لمحل واحد.
 */
private function withRating(array $store): array
{
    $stores = $this->withRatingsList([$store]);

    return $stores[0];
}

  /**
 * جلب كل محلات الـ vendor الحالي فقط مع تقييماتها.
 */

public function listMyStores(array $authUser): array
{
    $vendorId = $this->currentVendorId($authUser);

    $db = Database::connection();

    $stmt = $db->prepare(
        "SELECT DISTINCT s.*
         FROM shop_vendors_stores s
         LEFT JOIN shop_store_vendor_assignments a
            ON a.store_id = s.store_id
            AND a.Vendors_com_id = ?
            AND a.assignment_status = 'ACTIVE'
         WHERE s.Vendors_com_id = ?
            OR a.assignment_id IS NOT NULL
         ORDER BY s.store_id DESC"
    );

    $stmt->execute([
        $vendorId,
        $vendorId
    ]);

    $stores = $stmt->fetchAll(\PDO::FETCH_ASSOC);

    return $this->withRatingsList($stores);
}


/**
 * عرض محل واحد، بشرط إنه ملك الـ vendor الحالي.
 */
public function show(array $authUser, int $storeId): array
{
    $vendorId = $this->currentVendorId($authUser);

    $store = $this->store->find($storeId);

    if (!$store) {
        throw new RuntimeException('Store not found', 404);
    }

    if (!StoreAccess::manages($store, $vendorId)) {
        throw new RuntimeException(
            'You are not authorized to access this store',
            403
        );
    }

    return $this->withRating($store);
}

    /**
     * إنشاء محل جديد مرتبط تلقائيًا بالـ vendor الحالي
     * (Vendors_com_id بيتجاب من Auth::user() مش من الـ request أبدًا)
     */
    public function create(array $authUser, array $data): array
    {
        $vendorId = $this->currentVendorId($authUser);

        $shopName = trim($data['shop_name'] ?? '');

        if ($shopName === '') {
            throw new RuntimeException(
                'Shop name is required',
                422
            );
        }

        $floorNum = $data['floor_num'] ?? null;

        if (
            $floorNum !== null &&
            filter_var($floorNum, FILTER_VALIDATE_INT) === false
        ) {
            throw new RuntimeException(
                'Floor number must be an integer',
                422
            );
        }

        /*
         * التأكد إن اسم المحل مش متكرر (فيه UNIQUE KEY على shop_name في الداتا بيز)
         */
        if (
            $this->store
                ->where('shop_name', '=', $shopName)
                ->exists()
        ) {
            throw new RuntimeException(
                'Shop name already exists',
                422
            );
        }

        $db = Database::connection();

        try {

            $db->beginTransaction();

           $shopLogo = $data['shop_logo'] ?? null;

$storeData = [
    'Vendors_com_id' => $vendorId,

    // البيانات الحالية للمحل
    'shop_name' => $shopName,
    'shop_logo' => $shopLogo,

    // حفظ البيانات الأصلية لاسترجاعها بعد انتهاء الإيجار
    'default_shop_name' => $shopName,
    'default_shop_logo' => $shopLogo,

    'floor_num' => $floorNum !== null ? (int) $floorNum : null,
    'shop_specializes' => $data['shop_specializes'] ?? null,
    'is_active' => $data['is_active'] ?? 1
];

            $this->store->create($storeData);

            $storeId = (int) $db->lastInsertId();

            $db->commit();

            return $this->withRating($this->store->find($storeId));

        } catch (\Throwable $e) {

            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }
    }

    /**
     * تعديل محل، بشرط إنه ملك الـ vendor الحالي فقط
     * (مش بيسمح بتغيير Vendors_com_id عن طريق الـ request)
     */
    public function update(
        array $authUser,
        int $storeId,
        array $data
    ): array {

        $vendorId = $this->currentVendorId($authUser);

        $store = $this->store->find($storeId);

        if (!$store) {
            throw new RuntimeException(
                'Store not found',
                404
            );
        }

        if (!StoreAccess::manages($store, $vendorId)) {
            throw new RuntimeException(
                'You are not authorized to modify this store',
                403
            );
        }

        // A tenant changes the name and the logo, which go back to the unit's
        // own when the lease ends. Everything else belongs to the mall.
        if (!StoreAccess::owns($store, $vendorId)) {
            $data = array_intersect_key($data, ['shop_name' => 1, 'shop_logo' => 1]);
        }

        $updateData = [];

        if (array_key_exists('shop_name', $data)) {

            $shopName = trim((string) $data['shop_name']);

            if ($shopName === '') {
                throw new RuntimeException(
                    'Shop name cannot be empty',
                    422
                );
            }

            /*
             * التأكد إن الاسم الجديد مش مستخدم في محل تاني
             */
            $duplicate = $this->store
                ->where('shop_name', '=', $shopName)
                ->first();

            if (
                $duplicate &&
                (int) $duplicate['store_id'] !== $storeId
            ) {
                throw new RuntimeException(
                    'Shop name already exists',
                    422
                );
            }

            $updateData['shop_name'] = $shopName;
        }

        if (array_key_exists('floor_num', $data)) {

            $floorNum = $data['floor_num'];

            if (
                $floorNum !== null &&
                filter_var($floorNum, FILTER_VALIDATE_INT) === false
            ) {
                throw new RuntimeException(
                    'Floor number must be an integer',
                    422
                );
            }

            $updateData['floor_num'] =
                $floorNum !== null ? (int) $floorNum : null;
        }

        if (array_key_exists('shop_logo', $data)) {

    if (!is_string($data['shop_logo'])) {
        throw new RuntimeException(
            'Invalid store logo path. Expected a string.',
            422
        );
    }

    $updateData['shop_logo'] = $data['shop_logo'];
}

        if (array_key_exists('shop_specializes', $data)) {
            $updateData['shop_specializes'] = $data['shop_specializes'];
        }

        if (array_key_exists('is_active', $data)) {
            $updateData['is_active'] = $data['is_active'];
        }

        /*
         * ملحوظة أمان: حتى لو اليوزر بعت Vendors_com_id في الـ body
         * بيتم تجاهله تمامًا، ودايمًا بيفضل قيمته الأصلية بتاعة صاحب المحل.
         */

        if (!empty($updateData)) {
            $this->store->update($storeId, $updateData);
        }

        return $this->withRating($this->store->find($storeId));
    }

    /**
     * حذف محل، بشرط إنه ملك الـ vendor الحالي فقط
     */
    public function delete(array $authUser, int $storeId): bool
    {
        $vendorId = $this->currentVendorId($authUser);

        $store = $this->store->find($storeId);

        if (!$store) {
            throw new RuntimeException(
                'Store not found',
                404
            );
        }

        if ((int) $store['Vendors_com_id'] !== $vendorId) {
            throw new RuntimeException(
                'You are not authorized to delete this store',
                403
            );
        }

        return $this->store->delete($storeId);
    }

    /**
 * Public: جلب كل المحلات النشطة مع تقييماتها.
 * GET /api/stores
 */
public function publicList(): array
{
    $stores = $this->store
        ->where('is_active', '=', 1)
        ->get();

    return $this->withRatingsList($stores);
}

/**
 * Public: عرض محل نشط واحد مع تقييمه.
 * GET /api/stores/show?store_id=1
 */
public function publicShow(int $storeId): array
{
    $store = $this->store->find($storeId);

    if (!$store) {
        throw new RuntimeException('Store not found', 404);
    }

    if ((int) $store['is_active'] !== 1) {
        throw new RuntimeException('Store is not available', 404);
    }

    return $this->withRating($store);
}
}