<?php

namespace App\Services;

use PDO;

use App\Core\Database;
use RuntimeException;

class StoreLayoutService
{
    /**
     * تأكيد إن الـ vendor هو صاحب المحل
     */
    
private function verifyStoreOwnership(
    array $authUser,
    int $storeId
): array {

    if (($authUser['account_type'] ?? null) !== 'vendor') {
        throw new RuntimeException(
            'Only vendor accounts can manage store layout',
            403
        );
    }

    $vendorId = $authUser['vendor_id'] ?? null;
    error_log("LAYOUT DEBUG vendorId: " . var_export($vendorId, true));
error_log("LAYOUT DEBUG storeId: " . $storeId);

    if (!$vendorId) {
        throw new RuntimeException(
            'Vendor account is not linked to a company',
            403
        );
    }

    $db = Database::connection();

    // 1. Get store information
    $stmt = $db->prepare("
        SELECT
            s.*,
            l.width,
            l.depth,
            l.height,
            l.position_x,
            l.position_y,
            l.position_z,
            l.rotation,
            l.scale,
            l.floor_id,
            l.mall_id,
            l.location_id
        FROM shop_vendors_stores s
        LEFT JOIN shop_store_locations l
            ON l.store_id = s.store_id
        WHERE s.store_id = ?
        LIMIT 1
    ");

    $stmt->execute([$storeId]);

    $store = $stmt->fetch(PDO::FETCH_ASSOC);
    error_log("LAYOUT STORE OWNER: " . var_export($store['Vendors_com_id'] ?? null, true));
error_log("LAYOUT CURRENT VENDOR: " . var_export($vendorId, true));

    if (!$store) {
        throw new RuntimeException(
            'Store not found',
            404
        );
    }

    // 2. Check original store ownership
    $isOwner = (
        isset($store['Vendors_com_id']) &&
        (int)$store['Vendors_com_id'] === (int)$vendorId
    );

    // 3. If not the owner, check active vendor assignment
    if (!$isOwner) {

        $assignmentStmt = $db->prepare("
            SELECT assignment_id
            FROM shop_store_vendor_assignments
            WHERE store_id = ?
              AND Vendors_com_id = ?
              AND assignment_status = 'ACTIVE'
              AND start_date <= NOW()
              AND (
                  end_date IS NULL
                  OR end_date >= NOW()
              )
            LIMIT 1
        ");

        $assignmentStmt->execute([
            $storeId,
            $vendorId
        ]);

        $assignment = $assignmentStmt->fetch(PDO::FETCH_ASSOC);
        error_log("LAYOUT ASSIGNMENT RESULT: " . var_export($assignment, true));

        if (!$assignment) {
            throw new RuntimeException(
                'You are not authorized to manage this store',
                403
            );
        }
    }
error_log("LAYOUT AUTHORIZED SUCCESSFULLY: storeId={$storeId}, vendorId={$vendorId}");
return $store;
}

    /**
     * GET layout
     */
    public function getLayout(
        array $authUser,
        int $storeId
    ): array {

        $store = $this->verifyStoreOwnership(
            $authUser,
            $storeId
        );

        $db = Database::connection();

        $stmt = $db->prepare("
            SELECT
                id,
                store_id,
                item_type,

                position_x,
                position_y,
                position_z,

                rotation_x,
                rotation_y,
                rotation_z,

                width,
                height,
                depth,

                created_at,
                updated_at

            FROM store_layout_items

            WHERE store_id = ?

            ORDER BY id ASC
        ");

        $stmt->execute([$storeId]);

        $placementsStmt = $db->prepare("
    SELECT
        p.id,
        p.store_id,
        p.product_id,
        p.layout_item_id,
        p.position_x,
        p.position_y,
        p.position_z,
        p.rotation_y,
        p.display_type,
        p.shelf_level,
        p.display_order,

        pr.product_name_ar,
        pr.product_name_en,
        pr.selling_price,
        pr.image,
        pr.model_url,
        pr.stock_quantity

    FROM store_product_placements p

    INNER JOIN shop_vendors_products pr
        ON pr.product_id = p.product_id
        AND pr.store_id = p.store_id

    WHERE p.store_id = ?

    ORDER BY p.display_order ASC, p.id ASC
");

$placementsStmt->execute([$storeId]);

$placements = $placementsStmt->fetchAll(\PDO::FETCH_ASSOC);

        return [
    'store' => $store,
    'items' => $stmt->fetchAll(\PDO::FETCH_ASSOC),
    'placements' => $placements,
];
    }


    
/**
 * قراءة تصميم محل منشور للعرض داخل المول
 */
public function getPublicLayout(int $storeId): array
{
    $db = Database::connection();

    $stmt = $db->prepare("
        SELECT
            s.*,
            l.width,
            l.depth,
            l.height,
            l.position_x,
            l.position_y,
            l.position_z,
            l.rotation,
            l.scale,
            l.floor_id,
            l.mall_id,
            l.location_id
        FROM shop_vendors_stores s
        LEFT JOIN shop_store_locations l
            ON l.store_id = s.store_id
        WHERE s.store_id = ?
        LIMIT 1
    ");

    $stmt->execute([$storeId]);
    $store = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$store) {
        throw new RuntimeException('Store not found', 404);
    }

    // لا نعرض تصميم محل غير نشط.
    if ((int)($store['is_active'] ?? 0) !== 1) {
        throw new RuntimeException('Store is not available', 404);
    }

    $itemsStmt = $db->prepare("
        SELECT
            id,
            store_id,
            item_type,
            position_x,
            position_y,
            position_z,
            rotation_x,
            rotation_y,
            rotation_z,
            width,
            height,
            depth
        FROM store_layout_items
        WHERE store_id = ?
        ORDER BY id ASC
    ");

    $itemsStmt->execute([$storeId]);

    $placementsStmt = $db->prepare("
    SELECT
        p.id,
        p.store_id,
        p.product_id,
        p.layout_item_id,
        p.position_x,
        p.position_y,
        p.position_z,
        p.rotation_y,
        p.display_type,
        p.shelf_level,
        p.display_order,
        pr.product_name_ar,
        pr.product_name_en,
        pr.selling_price,
        pr.image,
        pr.model_url,
        pr.stock_quantity
    FROM store_product_placements p
    INNER JOIN shop_vendors_products pr
        ON pr.product_id = p.product_id
       AND pr.store_id = p.store_id
    WHERE p.store_id = ?
    ORDER BY p.display_order ASC, p.id ASC
");

$placementsStmt->execute([$storeId]);

    return [
    'store' => $store,
    'items' => $itemsStmt->fetchAll(\PDO::FETCH_ASSOC),
    'placements' => $placementsStmt->fetchAll(\PDO::FETCH_ASSOC),
];
}


/**
 * التحقق إن المنتج تابع للمتجر المحدد
 */
private function verifyProductBelongsToStore(
    int $storeId,
    int $productId
): array {
    $db = Database::connection();

    $stmt = $db->prepare("
        SELECT product_id, store_id
        FROM shop_vendors_products
        WHERE product_id = ?
          AND store_id = ?
        LIMIT 1
    ");

    $stmt->execute([$productId, $storeId]);
    $product = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$product) {
        throw new RuntimeException(
            'Product not found in this store',
            404
        );
    }

    return $product;
}

/**
 * تحميل مواضع المنتجات الخاصة بالمتجر
 */
public function getProductPlacements(
    array $authUser,
    int $storeId
): array {
    $this->verifyStoreOwnership($authUser, $storeId);

    $db = Database::connection();

    $stmt = $db->prepare("
        SELECT
            p.id,
            p.store_id,
            p.product_id,
            p.layout_item_id,
            p.position_x,
            p.position_y,
            p.position_z,
            p.rotation_y,
            p.display_type,
            p.shelf_level,
            p.display_order,
            pr.product_name_ar,
            pr.product_name_en,
            pr.selling_price,
            pr.image,
            pr.model_url,
            pr.stock_quantity
        FROM store_product_placements p
        INNER JOIN shop_vendors_products pr
            ON pr.product_id = p.product_id
           AND pr.store_id = p.store_id
        WHERE p.store_id = ?
        ORDER BY p.display_order ASC, p.id ASC
    ");

    $stmt->execute([$storeId]);

    return $stmt->fetchAll(\PDO::FETCH_ASSOC);
}

/**
 * حفظ موضع منتج جديد أو تحديث موضعه الحالي
 */
public function saveProductPlacement(
    array $authUser,
    int $storeId,
    array $data
): array {
    $this->verifyStoreOwnership($authUser, $storeId);

    $productId = filter_var(
        $data['product_id'] ?? null,
        FILTER_VALIDATE_INT
    );

    if ($productId === false || $productId === null || $productId < 1) {
        throw new RuntimeException(
            'A valid product_id is required',
            422
        );
    }

    $this->verifyProductBelongsToStore(
        $storeId,
        (int)$productId
    );

    $db = Database::connection();

    $layoutItemId = $data['layout_item_id'] ?? null;

    if ($layoutItemId !== null && $layoutItemId !== '') {
        $layoutItemId = filter_var(
            $layoutItemId,
            FILTER_VALIDATE_INT
        );

        if ($layoutItemId === false || $layoutItemId < 1) {
            throw new RuntimeException(
                'Invalid layout_item_id',
                422
            );
        }

        $checkItem = $db->prepare("
            SELECT id
            FROM store_layout_items
            WHERE id = ?
              AND store_id = ?
            LIMIT 1
        ");

        $checkItem->execute([
            (int)$layoutItemId,
            $storeId
        ]);

        if (!$checkItem->fetchColumn()) {
            throw new RuntimeException(
                'Layout item not found in this store',
                404
            );
        }
    } else {
        $layoutItemId = null;
    }

    $placementId = $data['id'] ?? null;

    $positionX = (float)($data['position_x'] ?? 0);
    $positionY = (float)($data['position_y'] ?? 0);
    $positionZ = (float)($data['position_z'] ?? 0);
    $rotationY = (float)($data['rotation_y'] ?? 0);
    $displayType = $data['display_type'] ?? 'default';
    $shelfLevel = $data['shelf_level'] ?? null;
    $displayOrder = (int)($data['display_order'] ?? 0);

    if (!is_string($displayType) || trim($displayType) === '') {
        throw new RuntimeException(
            'Invalid display_type',
            422
        );
    }

    if ($shelfLevel !== null && $shelfLevel !== '') {
        $shelfLevel = filter_var(
            $shelfLevel,
            FILTER_VALIDATE_INT
        );

        if ($shelfLevel === false) {
            throw new RuntimeException(
                'Invalid shelf_level',
                422
            );
        }
    } else {
        $shelfLevel = null;
    }

    
if ($placementId !== null && $placementId !== '') {
    $placementId = filter_var(
        $placementId,
        FILTER_VALIDATE_INT
    );

    if ($placementId === false || $placementId < 1) {
        throw new RuntimeException(
            'Invalid placement id',
            422
        );
    }

    $checkPlacement = $db->prepare("
        SELECT id
        FROM store_product_placements
        WHERE id = ?
          AND store_id = ?
        LIMIT 1
    ");

    $checkPlacement->execute([
        (int)$placementId,
        $storeId
    ]);

    if (!$checkPlacement->fetchColumn()) {
        throw new RuntimeException(
            'Product placement not found',
            404
        );
    }
} else {
    $placementId = null;
}

// ابحث عن موضع المنتج الحالي داخل المتجر.
$existingStmt = $db->prepare("
    SELECT id
    FROM store_product_placements
    WHERE store_id = ?
      AND product_id = ?
    LIMIT 1
");

$existingStmt->execute([
    $storeId,
    (int)$productId
]);

$existingPlacementId = $existingStmt->fetchColumn();

// لو المنتج له موضع سابق، حدّث نفس السجل.
// لو لا يوجد موضع سابق، أنشئ سجلًا جديدًا.
if ($existingPlacementId !== false) {
    $existingPlacementId = (int)$existingPlacementId;

    // لو أُرسل id، يجب أن يشير إلى موضع المنتج نفسه.
    if (
        $placementId !== null &&
        $placementId !== $existingPlacementId
    ) {
        throw new RuntimeException(
            'This product already has another placement in this store',
            409
        );
    }

    $placementId = $existingPlacementId;

    $stmt = $db->prepare("
        UPDATE store_product_placements
        SET
            layout_item_id = ?,
            position_x = ?,
            position_y = ?,
            position_z = ?,
            rotation_y = ?,
            display_type = ?,
            shelf_level = ?,
            display_order = ?
        WHERE id = ?
          AND store_id = ?
          AND product_id = ?
    ");

    $stmt->execute([
        $layoutItemId,
        $positionX,
        $positionY,
        $positionZ,
        $rotationY,
        trim($displayType),
        $shelfLevel,
        $displayOrder,
        $placementId,
        $storeId,
        (int)$productId
    ]);
} else {
    // لو id يشير لموضع قديم لمنتج آخر، لا نسمح باستبداله.
    if ($placementId !== null) {
        throw new RuntimeException(
            'Placement does not belong to this product',
            409
        );
    }

    $stmt = $db->prepare("
        INSERT INTO store_product_placements (
            store_id,
            product_id,
            layout_item_id,
            position_x,
            position_y,
            position_z,
            rotation_y,
            display_type,
            shelf_level,
            display_order
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");

    $stmt->execute([
        $storeId,
        (int)$productId,
        $layoutItemId,
        $positionX,
        $positionY,
        $positionZ,
        $rotationY,
        trim($displayType),
        $shelfLevel,
        $displayOrder
    ]);

    $placementId = (int)$db->lastInsertId();
}


    $result = $db->prepare("
        SELECT *
        FROM store_product_placements
        WHERE id = ?
          AND store_id = ?
        LIMIT 1
    ");

    $result->execute([
        (int)$placementId,
        $storeId
    ]);

    return $result->fetch(\PDO::FETCH_ASSOC) ?: [];
}

/**
 * حذف موضع منتج من المتجر
 */
public function deleteProductPlacement(
    array $authUser,
    int $storeId,
    int $placementId
): bool {
    $this->verifyStoreOwnership($authUser, $storeId);

    $db = Database::connection();

    $stmt = $db->prepare("
        DELETE FROM store_product_placements
        WHERE id = ?
          AND store_id = ?
    ");

    $stmt->execute([$placementId, $storeId]);

    if ($stmt->rowCount() === 0) {
        throw new RuntimeException(
            'Product placement not found',
            404
        );
    }

    return true;
}

    /**
     * إضافة عنصر جديد للمحل
     */
    public function createItem(
        array $authUser,
        int $storeId,
        array $data
    ): array {

        $this->verifyStoreOwnership(
            $authUser,
            $storeId
        );

        $allowedTypes = [
            'shelf',
            'counter',
            'display',
            'table',
            'wall_display'
        ];

        $itemType = $data['item_type'] ?? null;

        if (!in_array($itemType, $allowedTypes, true)) {
            throw new RuntimeException(
                'Invalid item_type',
                422
            );
        }

        $db = Database::connection();

        $stmt = $db->prepare("
            INSERT INTO store_layout_items (
                store_id,
                item_type,

                position_x,
                position_y,
                position_z,

                rotation_x,
                rotation_y,
                rotation_z,

                width,
                height,
                depth
            )

            VALUES (
                ?, ?,
                ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?
            )
        ");

        $stmt->execute([
            $storeId,
            $itemType,

            (float)($data['position_x'] ?? 0),
            (float)($data['position_y'] ?? 0),
            (float)($data['position_z'] ?? 0),

            (float)($data['rotation_x'] ?? 0),
            (float)($data['rotation_y'] ?? 0),
            (float)($data['rotation_z'] ?? 0),

            (float)($data['width'] ?? 1),
            (float)($data['height'] ?? 1),
            (float)($data['depth'] ?? 1),
        ]);

        $itemId = (int)$db->lastInsertId();

        return $this->findItem(
            $authUser,
            $storeId,
            $itemId
        );
    }

    /**
     * تعديل عنصر
     */
    public function updateItem(
        array $authUser,
        int $storeId,
        int $itemId,
        array $data
    ): array {

        $this->verifyStoreOwnership(
            $authUser,
            $storeId
        );

        $db = Database::connection();

        $check = $db->prepare("
            SELECT *
            FROM store_layout_items
            WHERE id = ?
            AND store_id = ?
            LIMIT 1
        ");

        $check->execute([
            $itemId,
            $storeId
        ]);

        $item = $check->fetch(\PDO::FETCH_ASSOC);

        if (!$item) {
            throw new RuntimeException(
                'Layout item not found',
                404
            );
        }

        $allowedFields = [
            'item_type',
            'position_x',
            'position_y',
            'position_z',
            'rotation_x',
            'rotation_y',
            'rotation_z',
            'width',
            'height',
            'depth'
        ];

        $updates = [];
        $values = [];

        foreach ($allowedFields as $field) {

            if (!array_key_exists($field, $data)) {
                continue;
            }

            if ($field === 'item_type') {

                $allowedTypes = [
                    'shelf',
                    'counter',
                    'display',
                    'table',
                    'wall_display'
                ];

                if (
                    !in_array(
                        $data[$field],
                        $allowedTypes,
                        true
                    )
                ) {
                    throw new RuntimeException(
                        'Invalid item_type',
                        422
                    );
                }

                $updates[] = "{$field} = ?";
                $values[] = $data[$field];

                continue;
            }

            $updates[] = "{$field} = ?";
            $values[] = (float)$data[$field];
        }

        if (empty($updates)) {
            return $item;
        }

        $values[] = $itemId;
        $values[] = $storeId;

        $sql = "
            UPDATE store_layout_items
            SET " . implode(', ', $updates) . "
            WHERE id = ?
            AND store_id = ?
        ";

        $stmt = $db->prepare($sql);

        $stmt->execute($values);

        return $this->findItem(
            $authUser,
            $storeId,
            $itemId
        );
    }

    /**
     * حذف عنصر
     */
    public function deleteItem(
        array $authUser,
        int $storeId,
        int $itemId
    ): bool {

        $this->verifyStoreOwnership(
            $authUser,
            $storeId
        );

        $db = Database::connection();

        $stmt = $db->prepare("
            DELETE FROM store_layout_items

            WHERE id = ?
            AND store_id = ?
        ");

        $stmt->execute([
            $itemId,
            $storeId
        ]);

        if ($stmt->rowCount() === 0) {
            throw new RuntimeException(
                'Layout item not found',
                404
            );
        }

        return true;
    }

    /**
     * جلب عنصر واحد
     */
    private function findItem(
        array $authUser,
        int $storeId,
        int $itemId
    ): array {

        $this->verifyStoreOwnership(
            $authUser,
            $storeId
        );

        $db = Database::connection();

        $stmt = $db->prepare("
            SELECT *
            FROM store_layout_items

            WHERE id = ?
            AND store_id = ?

            LIMIT 1
        ");

        $stmt->execute([
            $itemId,
            $storeId
        ]);

        $item = $stmt->fetch(\PDO::FETCH_ASSOC);

        if (!$item) {
            throw new RuntimeException(
                'Layout item not found',
                404
            );
        }

        return $item;
    }
}