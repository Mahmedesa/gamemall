<?php

namespace App\Services;

use PDO;

use App\Models\Product;
use App\Models\Store;
use App\Models\Department;
use App\Models\Category;
use App\Models\Subcategory; // file is Subcategory.php (case matters on Linux)
use App\Models\Brand;
use App\Core\Database;
use RuntimeException;

class ProductService
{
    private Product $product;
    private Store $store;
    private Department $department;
    private Category $category;
    private SubCategory $subCategory;
    private Brand $brand;

    public function __construct()
    {
        $this->product = new Product();
        $this->store = new Store();
        $this->department = new Department();
        $this->category = new Category();
        $this->subCategory = new SubCategory();
        $this->brand = new Brand();
    }

    /**
     * التأكد إن الـ department/category/subcategory/brand المبعوتة
     * (لو اتبعتت) موجودة فعلاً في الداتا بيز، وإن الهرم بينها متناسق
     * (category تابع لنفس الـ department، subcategory تابع لنفس الـ category).
     *
     * $effectiveIds: القيم النهائية بعد الدمج مع القديم (لو تعديل) أو
     * القيم المبعوتة مباشرة (لو إنشاء جديد).
     */
    private function validateTaxonomy(array $effectiveIds): void
    {
        $departmentId = $effectiveIds['product_department_id'] ?? null;
        $categoryId = $effectiveIds['product_category_id'] ?? null;
        $subcategoryId = $effectiveIds['subcategory_id'] ?? null;
        $brandId = $effectiveIds['brand_id'] ?? null;

        $categoryRow = null;
        $subcategoryRow = null;

        if ($departmentId !== null) {

            if (!$this->department->find((int) $departmentId)) {
                throw new RuntimeException(
                    'product_department_id does not exist',
                    422
                );
            }
        }

        if ($categoryId !== null) {

            $categoryRow = $this->category->find((int) $categoryId);

            if (!$categoryRow) {
                throw new RuntimeException(
                    'product_category_id does not exist',
                    422
                );
            }

            if (
                $departmentId !== null &&
                (int) $categoryRow['product_department_id'] !==
                    (int) $departmentId
            ) {
                throw new RuntimeException(
                    'product_category_id does not belong to the ' .
                        'given product_department_id',
                    422
                );
            }
        }

        if ($subcategoryId !== null) {

            $subcategoryRow = $this->subCategory->find(
                (int) $subcategoryId
            );

            if (!$subcategoryRow) {
                throw new RuntimeException(
                    'subcategory_id does not exist',
                    422
                );
            }

            if (
                $categoryId !== null &&
                (int) $subcategoryRow['product_category_id'] !==
                    (int) $categoryId
            ) {
                throw new RuntimeException(
                    'subcategory_id does not belong to the given ' .
                        'product_category_id',
                    422
                );
            }
        }

        if ($brandId !== null) {

            if (!$this->brand->find((int) $brandId)) {
                throw new RuntimeException(
                    'brand_id does not exist',
                    422
                );
            }
        }
    }

    /**
     * التأكد إن الحساب الحالي "vendor" وإرجاع الـ Vendors_com_id بتاعه
     */
    private function currentVendorId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'vendor') {
            throw new RuntimeException(
                'Only vendor accounts can manage products',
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
     * التأكد إن المحل ده موجود وفعلاً ملك الـ vendor الحالي
     * وإرجاع بياناته لو تمام
     */
    private function assertStoreOwnedByVendor(
        int $storeId,
        int $vendorId
    ): array {

        $store = $this->store->find($storeId);

        if (!$store) {
            throw new RuntimeException(
                'Store not found',
                404
            );
        }

       $isOwner = isset($store['Vendors_com_id'])
    && (int) $store['Vendors_com_id'] === (int) $vendorId;

if (!$isOwner) {
    $db = Database::connection();

    $assignmentStmt = $db->prepare("
        SELECT assignment_id
        FROM shop_store_vendor_assignments
        WHERE store_id = ?
          AND Vendors_com_id = ?
          AND assignment_status = 'ACTIVE'
          AND start_date <= NOW()
          AND (end_date IS NULL OR end_date >= NOW())
        LIMIT 1
    ");

    $assignmentStmt->execute([
        (int) $store['store_id'],
        (int) $vendorId
    ]);

    $assignment = $assignmentStmt->fetch(PDO::FETCH_ASSOC);

    if (!$assignment) {
        throw new RuntimeException(
            'You are not authorized to manage this store',
            403
        );
    }
}

        return $store;
    }

    /**
     * التأكد إن المنتج موجود وإن المحل بتاعه ملك الـ vendor الحالي
     * (منتج -> محل -> فيندور)
     */
    private function assertProductOwnedByVendor(
        int $productId,
        int $vendorId
    ): array {

        $product = $this->product->find($productId);

        if (!$product) {
            throw new RuntimeException(
                'Product not found',
                404
            );
        }

        if (empty($product['store_id'])) {
            throw new RuntimeException(
                'Product is not linked to any store',
                403
            );
        }

        $this->assertStoreOwnedByVendor(
            (int) $product['store_id'],
            $vendorId
        );

        return $product;
    }

    /**
     * جلب صور المنتج مرتبة مع تحويل is_default إلى رقم واضح للواجهة.
     */
    private function imagesForProduct(int $productId): array
    {
        $db = Database::connection();
        $stmt = $db->prepare(
            'SELECT image_id, product_id, image_url, ' .
            'CAST(is_default AS UNSIGNED) AS is_default, sort_order ' .
            'FROM shop_product_images WHERE product_id = ? ' .
            'ORDER BY sort_order ASC, image_id ASC'
        );
        $stmt->execute([$productId]);

        return $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
    }

    
private function withImages(array $product): array
{
    $product = $this->withDiscountPrices($product);

    if (isset($product['product_id'])) {
        $product['images'] = $this->imagesForProduct(
            (int) $product['product_id']
        );
    }

    return $product;
}

    private function withImagesList(array $products): array
    {
        foreach ($products as &$product) {
            $product = $this->withImages($product);
        }
        unset($product);

        return $products;
    }


/**
 * Validate and normalize product discount settings.
 */
private function normalizeDiscountSettings(
    array $data,
    array $existingProduct = [],
    bool $isNewProduct = false
): array {

    $enabledRaw = array_key_exists('discount_enabled', $data)
        ? $data['discount_enabled']
        : ($existingProduct['discount_enabled'] ?? 0);

    $enabled = filter_var(
        $enabledRaw,
        FILTER_VALIDATE_INT
    );

    if (!in_array($enabled, [0, 1], true)) {
        throw new RuntimeException(
            'discount_enabled must be 0 or 1',
            422
        );
    }

    $type = array_key_exists('discount_type', $data)
    ? (string) $data['discount_type']
    : (string) ($existingProduct['discount_type'] ?? 'percentage');

    $valueRaw = array_key_exists('discount_value', $data)
    ? $data['discount_value']
    : ($existingProduct['discount_value'] ?? 0);

    if (!in_array($type, ['percentage', 'fixed'], true)) {
        throw new RuntimeException(
            'discount_type must be percentage or fixed',
            422
        );
    }

    if (
        !is_numeric($valueRaw) ||
        !is_finite((float) $valueRaw) ||
        (float) $valueRaw < 0
    ) {
        throw new RuntimeException(
            'discount_value must be a non-negative number',
            422
        );
    }

    $value = round((float) $valueRaw, 2);

    if ($type === 'percentage' && $value > 100) {
        throw new RuntimeException(
            'Discount percentage cannot exceed 100%',
            422
        );
    }

    if ($enabled === 1 && $value <= 0) {
        throw new RuntimeException(
            'An enabled discount must have a value greater than zero',
            422
        );
    }

    $settings = [
        'discount_enabled' => $enabled,
        'discount_type' => $type,
        'discount_value' => $value
    ];

    // الخصم الثابت يجب ألا يتجاوز سعر المنتج أو أي Variant.
    if ($enabled === 1 && $type === 'fixed') {

        $basePrice = array_key_exists('selling_price', $data)
            ? $data['selling_price']
            : ($existingProduct['selling_price'] ?? null);

        if (!is_numeric($basePrice) || (float) $basePrice < $value) {
            throw new RuntimeException(
                'Fixed discount cannot exceed the product selling price',
                422
            );
        }

        // عند تعديل منتج، نتحقق أيضًا من أسعار الـ Variants الموجودة.
        if (!$isNewProduct && !empty($existingProduct['product_id'])) {
            $db = Database::connection();

            $stmt = $db->prepare(
                'SELECT MIN(selling_price)
                 FROM shop_product_variants
                 WHERE product_id = ?'
            );

            $stmt->execute([
                (int) $existingProduct['product_id']
            ]);

            $minimumVariantPrice = $stmt->fetchColumn();

            if (
                $minimumVariantPrice !== false &&
                $minimumVariantPrice !== null &&
                (float) $minimumVariantPrice < $value
            ) {
                throw new RuntimeException(
                    'Fixed discount exceeds the price of one or more variants',
                    422
                );
            }
        }
    }

    return $settings;
}

/**
 * Calculate the displayed price for a product or variant.
 */
private function calculateDisplayPrice(
    float $originalPrice,
    array $product
): array {

    $enabled = (int) ($product['discount_enabled'] ?? 0);
    $type = $product['discount_type'] ?? 'percentage';
    $value = (float) ($product['discount_value'] ?? 0);

    $discountAmount = 0.00;

    if ($enabled === 1 && $value > 0) {

        if ($type === 'percentage') {
            $discountAmount = round(
                $originalPrice * ($value / 100),
                2
            );
        } elseif ($type === 'fixed') {
            $discountAmount = min(
                $originalPrice,
                round($value, 2)
            );
        }
    }

    $discountAmount = min($originalPrice, $discountAmount);

    return [
        'original_price' => round($originalPrice, 2),
        'discount_amount' => round($discountAmount, 2),
        'final_price' => round(
            max(0, $originalPrice - $discountAmount),
            2
        )
    ];
}

/**
 * Add calculated discount prices to product data.
 */
private function withDiscountPrices(array $product): array
{
    $price = $this->calculateDisplayPrice(
        (float) ($product['selling_price'] ?? 0),
        $product
    );

    $product['discount_enabled'] =
        (int) ($product['discount_enabled'] ?? 0);

    $product['discount_type'] =
        $product['discount_type'] ?? 'percentage';

    $product['discount_value'] =
        (float) ($product['discount_value'] ?? 0);

    $product['original_price'] = $price['original_price'];
    $product['discount_amount'] = $price['discount_amount'];
    $product['final_price'] = $price['final_price'];

    return $product;
}

/**
 * Ensure a new or updated variant price supports the product discount.
 */
private function validateVariantPriceAgainstDiscount(
    array $product,
    float $variantPrice
): void {

    if (
        (int) ($product['discount_enabled'] ?? 0) !== 1 ||
        ($product['discount_type'] ?? '') !== 'fixed'
    ) {
        return;
    }

    $discountValue = (float) ($product['discount_value'] ?? 0);

    if ($variantPrice < $discountValue) {
        throw new RuntimeException(
            'Variant selling price cannot be lower than the product fixed discount',
            422
        );
    }
}


    /**
     * حفظ الصور داخل shop_product_images.
     * الصورة الأولى في الإنشاء تكون الافتراضية؛ وفي التعديل نضيف الصور
     * إلى المعرض الحالي ولا نحذف الصور القديمة.
     */
    private function insertProductImages(
        int $productId,
        array $imagePaths,
        bool $isNewProduct = false
    ): void {
        $db = Database::connection();
        $existingImages = $this->imagesForProduct($productId);

        // لو المنتج قديم وله صورة في العمود legacy ولم يكن له معرض بعد،
        // نضيف الصورة الحالية للمعرض كصورة افتراضية قبل الصور الجديدة.
        if (!$isNewProduct && $existingImages === []) {
            $existingProduct = $this->product->find($productId);
            $legacyImage = $existingProduct['image'] ?? null;

            if (
                !empty($legacyImage) &&
                !in_array($legacyImage, $imagePaths, true)
            ) {
                $stmt = $db->prepare(
                    'INSERT INTO shop_product_images ' .
                    '(product_id, image_url, is_default, sort_order) ' .
                    'VALUES (?, ?, 1, 0)'
                );
                $stmt->execute([$productId, $legacyImage]);
                $existingImages[] = ['image_url' => $legacyImage, 'is_default' => 1, 'sort_order' => 0];
            }
        }

        if ($imagePaths === []) {
            return;
        }

        $hasDefault = false;
        foreach ($existingImages as $existingImage) {
            if ((int) ($existingImage['is_default'] ?? 0) === 1) {
                $hasDefault = true;
                break;
            }
        }

        $nextOrder = 0;
        foreach ($existingImages as $existingImage) {
            $nextOrder = max(
                $nextOrder,
                (int) ($existingImage['sort_order'] ?? 0) + 1
            );
        }

        $stmt = $db->prepare(
            'INSERT INTO shop_product_images ' .
            '(product_id, image_url, is_default, sort_order) ' .
            'VALUES (?, ?, ?, ?)'
        );

        foreach ($imagePaths as $index => $imagePath) {
            $makeDefault = !$hasDefault && $index === 0;
            $stmt->execute([
                $productId,
                $imagePath,
                $makeDefault ? 1 : 0,
                $nextOrder + $index
            ]);
            if ($makeDefault) {
                $hasDefault = true;
            }
        }
    }

    
/**
 * إنشاء خاصية عامة مشتركة بين جميع البائعين.
 */
public function createAttribute(array $authUser, array $data): array
{
    $this->currentVendorId($authUser);

    $nameAr = trim((string) ($data['attribute_name_ar'] ?? ''));
    $nameEn = trim((string) ($data['attribute_name_en'] ?? ''));
    $icon = trim((string) ($data['attribute_icon'] ?? ''));

    if ($nameAr === '' && $nameEn === '') {
        throw new RuntimeException(
            'Arabic or English attribute name is required',
            422
        );
    }

    $db = Database::connection();

    // منع إنشاء خاصية مكررة بنفس الاسم.
    $stmt = $db->prepare(
        'SELECT attribute_id
         FROM st_product_attributes
         WHERE
            (? <> "" AND attribute_name_ar = ?)
            OR
            (? <> "" AND attribute_name_en = ?)
         LIMIT 1'
    );

    $stmt->execute([
        $nameAr, $nameAr,
        $nameEn, $nameEn
    ]);

    if ($stmt->fetch(\PDO::FETCH_ASSOC)) {
        throw new RuntimeException(
            'This attribute already exists',
            422
        );
    }

    $stmt = $db->prepare(
        'INSERT INTO st_product_attributes
            (attribute_name_ar, attribute_name_en, attribute_icon)
         VALUES (?, ?, ?)'
    );

    $stmt->execute([
        $nameAr !== '' ? $nameAr : null,
        $nameEn !== '' ? $nameEn : null,
        $icon !== '' ? $icon : null
    ]);

    $attributeId = (int) $db->lastInsertId();

    $stmt = $db->prepare(
        'SELECT *
         FROM st_product_attributes
         WHERE attribute_id = ?'
    );

    $stmt->execute([$attributeId]);

    return $stmt->fetch(\PDO::FETCH_ASSOC) ?: [];
}

/**
 * إضافة قيمة جديدة لخاصية عامة.
 */
public function createAttributeValue(
    array $authUser,
    array $data
): array {
    $this->currentVendorId($authUser);

    $attributeId = filter_var(
        $data['attribute_id'] ?? null,
        FILTER_VALIDATE_INT
    );

    if (!$attributeId || $attributeId < 1) {
        throw new RuntimeException(
            'A valid attribute_id is required',
            422
        );
    }

    $nameAr = trim((string) ($data['value_name_ar'] ?? ''));
    $nameEn = trim((string) ($data['value_name_en'] ?? ''));

    if ($nameAr === '' || $nameEn === '') {
        throw new RuntimeException(
            'Arabic and English value names are required',
            422
        );
    }

    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT attribute_id
         FROM st_product_attributes
         WHERE attribute_id = ?
         LIMIT 1'
    );

    $stmt->execute([(int) $attributeId]);

    if (!$stmt->fetch(\PDO::FETCH_ASSOC)) {
        throw new RuntimeException(
            'Attribute not found',
            404
        );
    }

    $valueCode = trim((string) ($data['value_code'] ?? ''));
    $sortOrder = filter_var(
        $data['sort_order'] ?? 0,
        FILTER_VALIDATE_INT
    );

    if ($sortOrder === false || $sortOrder < 0) {
        throw new RuntimeException(
            'Invalid sort_order',
            422
        );
    }

    try {
        $stmt = $db->prepare(
            'INSERT INTO shop_attribute_values
                (attribute_id, value_name_ar, value_name_en,
                 value_code, sort_order, is_active)
             VALUES (?, ?, ?, ?, ?, 1)'
        );

        $stmt->execute([
            (int) $attributeId,
            $nameAr,
            $nameEn,
            $valueCode !== '' ? $valueCode : null,
            $sortOrder
        ]);
    } catch (\PDOException $e) {
        // uq_attribute_value_name يمنع تكرار الاسم الإنجليزي
        // لنفس الخاصية.
        if ($e->getCode() === '23000') {
            throw new RuntimeException(
                'This value already exists for this attribute',
                422
            );
        }

        throw $e;
    }

    $valueId = (int) $db->lastInsertId();

    $stmt = $db->prepare(
        'SELECT *
         FROM shop_attribute_values
         WHERE value_id = ?'
    );

    $stmt->execute([$valueId]);

    return $stmt->fetch(\PDO::FETCH_ASSOC) ?: [];
}

/**
 * ربط خاصية عامة بمنتج وتحديد هل هي إلزامية.
 */
public function assignAttributeToProduct(
    array $authUser,
    array $data
): array {
    $vendorId = $this->currentVendorId($authUser);

    $productId = filter_var(
        $data['product_id'] ?? null,
        FILTER_VALIDATE_INT
    );

    $attributeId = filter_var(
        $data['attribute_id'] ?? null,
        FILTER_VALIDATE_INT
    );

    if (!$productId || $productId < 1 ||
        !$attributeId || $attributeId < 1) {
        throw new RuntimeException(
            'Valid product_id and attribute_id are required',
            422
        );
    }

    $this->assertProductOwnedByVendor(
        (int) $productId,
        $vendorId
    );

    $isRequired = filter_var(
        $data['is_required'] ?? 1,
        FILTER_VALIDATE_INT
    );

    if (!in_array($isRequired, [0, 1], true)) {
        throw new RuntimeException(
            'is_required must be 0 or 1',
            422
        );
    }

    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT attribute_id
         FROM st_product_attributes
         WHERE attribute_id = ?
         LIMIT 1'
    );

    $stmt->execute([(int) $attributeId]);

    if (!$stmt->fetch(\PDO::FETCH_ASSOC)) {
        throw new RuntimeException(
            'Attribute not found',
            404
        );
    }

    // لو الخاصية مرتبطة بالفعل بالمنتج، نحدّث required
    // بدل ما نحاول إنشاء ربط مكرر.
    $stmt = $db->prepare(
        'INSERT INTO shop_product_attributes_map
            (product_id, attribute_id, is_required)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
            is_required = VALUES(is_required)'
    );

    $stmt->execute([
        (int) $productId,
        (int) $attributeId,
        $isRequired
    ]);

    return [
        'product_id' => (int) $productId,
        'attribute_id' => (int) $attributeId,
        'is_required' => (int) $isRequired
    ];
}


    /**
 * جلب الخصائص المعرّفة لمنتج معين.
 */
private function getProductAttributes(int $productId): array
{
    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT
            pam.attribute_id,
            pam.is_required,
            a.attribute_name_ar,
            a.attribute_name_en
         FROM shop_product_attributes_map pam
         INNER JOIN st_product_attributes a
            ON a.attribute_id = pam.attribute_id
         WHERE pam.product_id = ?
         ORDER BY pam.attribute_id ASC'
    );

    $stmt->execute([$productId]);

    return $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
}

/**
 * جلب القيم النشطة لخاصية معينة.
 */
private function getAttributeValues(int $attributeId): array
{
    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT
            value_id,
            attribute_id,
            value_name_ar,
            value_name_en,
            value_code,
            sort_order
         FROM shop_attribute_values
         WHERE attribute_id = ?
           AND is_active = 1
         ORDER BY sort_order ASC, value_id ASC'
    );

    $stmt->execute([$attributeId]);

    return $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
}

/**
 * جلب جميع الخصائص العامة الموجودة في قاعدة البيانات
 * مع القيم النشطة لكل خاصية.
 */
public function allProductAttributes(array $authUser): array
{
    // التأكد إن المستخدم Vendor
    $this->currentVendorId($authUser);

    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT
            attribute_id,
            attribute_name_ar,
            attribute_name_en,
            attribute_icon
         FROM st_product_attributes
         ORDER BY attribute_id ASC'
    );

    $stmt->execute();

    $attributes = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

    foreach ($attributes as &$attribute) {
        $attribute['attribute_id'] = (int) $attribute['attribute_id'];

        $attribute['values'] = $this->getAttributeValues(
            $attribute['attribute_id']
        );
    }

    unset($attribute);

    return $attributes;
}

/**
 * جلب خصائص المنتج والقيم المتاحة لكل خاصية.
 */
private function getProductAttributesWithValues(int $productId): array
{
    $attributes = $this->getProductAttributes($productId);

    foreach ($attributes as &$attribute) {
        $attribute['is_required'] = (int) $attribute['is_required'];

        $attribute['values'] = $this->getAttributeValues(
            (int) $attribute['attribute_id']
        );
    }

    unset($attribute);

    return $attributes;
}



/**
 * جلب خصائص المنتج وقيمها للـ Vendor المالك للمنتج.
 */
public function productAttributes(
    array $authUser,
    int $productId
): array {
    $vendorId = $this->currentVendorId($authUser);

    $this->assertProductOwnedByVendor(
        $productId,
        $vendorId
    );

    return $this->getProductAttributesWithValues($productId);
}


/**
 * جلب Variants المنتج مع الخصائص والقيم المرتبطة بكل Variant.
 */
private function getProductVariants(int $productId): array
{
    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT
            variant_id,
            product_id,
            color_id,
            size_label,
            sku,
            selling_price,
            stock_quantity,
            is_active
         FROM shop_product_variants
         WHERE product_id = ?
         ORDER BY variant_id ASC'
    );

    $stmt->execute([$productId]);
    $variants = $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

    if ($variants === []) {
        return [];
    }

    $product = $this->product->find($productId);

    $valuesStmt = $db->prepare(
        'SELECT
            vav.variant_id,
            vav.attribute_id,
            vav.value_id,
            a.attribute_name_ar,
            a.attribute_name_en,
            av.value_name_ar,
            av.value_name_en,
            av.value_code
         FROM shop_variant_attribute_values vav
         INNER JOIN st_product_attributes a
            ON a.attribute_id = vav.attribute_id
         INNER JOIN shop_attribute_values av
            ON av.value_id = vav.value_id
           AND av.attribute_id = vav.attribute_id
         WHERE vav.variant_id = ?
         ORDER BY vav.attribute_id ASC'
    );

    foreach ($variants as &$variant) {
        $valuesStmt->execute([(int) $variant['variant_id']]);

        $variant['attributes'] =
            $valuesStmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

        $variant['variant_id'] = (int) $variant['variant_id'];
        $variant['product_id'] = (int) $variant['product_id'];
        $variant['is_active'] = (int) $variant['is_active'];

        // تطبيق خصم المنتج الأساسي على سعر الـ Variant


if ($product) {
    $variant = array_merge(
        $variant,
        $this->calculateDisplayPrice(
            (float) $variant['selling_price'],
            $product
        )
    );

    $variant['discount_enabled'] =
        (int) ($product['discount_enabled'] ?? 0);

    $variant['discount_type'] =
        $product['discount_type'] ?? 'percentage';

    $variant['discount_value'] =
        (float) ($product['discount_value'] ?? 0);
}
    }

    unset($variant);

    return $variants;
}

/**
 * جلب Variants منتج يملكه البائع الحالي.
 */
public function productVariants(
    array $authUser,
    int $productId
): array {
    $vendorId = $this->currentVendorId($authUser);

    $this->assertProductOwnedByVendor($productId, $vendorId);

    return $this->getProductVariants($productId);
}



/**
 * إنشاء Variant جديد لمنتج يملكه البائع الحالي.
 */
public function createVariant(array $authUser, array $data): array
{
    $vendorId = $this->currentVendorId($authUser);

    $productId = filter_var(
        $data['product_id'] ?? null,
        FILTER_VALIDATE_INT
    );

    if (!$productId || $productId < 1) {
        throw new RuntimeException('A valid product_id is required', 422);
    }

    $product = $this->assertProductOwnedByVendor(
    (int) $productId,
    $vendorId
);

    $price = $data['selling_price'] ?? null;
    
    $stock = $data['stock_quantity'] ?? null;
    $attributes = $data['attributes'] ?? [];

    if (!is_numeric($price) || (float) $price < 0) {
        throw new RuntimeException(
            'Selling price must be a non-negative number',
            422
        );
    }

    $this->validateVariantPriceAgainstDiscount(
    $product,
    (float) $price
);

    if (
        !is_numeric($stock) ||
        (float) $stock < 0
    ) {
        throw new RuntimeException(
            'Stock quantity must be a non-negative number',
            422
        );
    }

    if (!is_array($attributes)) {
    throw new RuntimeException(
        'Attributes must be an array',
        422
    );
}

    // الخصائص والقيم المسموح بها لهذا المنتج فقط.
    $productAttributes = $this->getProductAttributesWithValues(
        (int) $productId
    );

    $allowedAttributes = [];

    foreach ($productAttributes as $attribute) {
        $attributeId = (int) $attribute['attribute_id'];

        $allowedAttributes[$attributeId] = [
            'required' => (int) $attribute['is_required'] === 1,
            'values' => array_column(
                $attribute['values'],
                null,
                'value_id'
            ),
        ];
    }

    $selectedValues = [];

    foreach ($attributes as $item) {
        if (!is_array($item)) {
            throw new RuntimeException(
                'Each attribute must contain attribute_id and value_id',
                422
            );
        }

        $attributeId = filter_var(
            $item['attribute_id'] ?? null,
            FILTER_VALIDATE_INT
        );

        $valueId = filter_var(
            $item['value_id'] ?? null,
            FILTER_VALIDATE_INT
        );

        if (
            !$attributeId || $attributeId < 1 ||
            !$valueId || $valueId < 1
        ) {
            throw new RuntimeException(
                'Invalid attribute_id or value_id',
                422
            );
        }

        if (!isset($allowedAttributes[$attributeId])) {
            throw new RuntimeException(
                "Attribute {$attributeId} is not assigned to this product",
                422
            );
        }

        if (
            !isset(
                $allowedAttributes[$attributeId]['values'][$valueId]
            )
        ) {
            throw new RuntimeException(
                "Value {$valueId} is not active or does not belong to attribute {$attributeId}",
                422
            );
        }

        if (isset($selectedValues[$attributeId])) {
            throw new RuntimeException(
                "Duplicate attribute_id: {$attributeId}",
                422
            );
        }

        $selectedValues[$attributeId] = $valueId;
    }

    // التأكد من اختيار كل الخصائص الإلزامية.
    foreach ($allowedAttributes as $attributeId => $attribute) {
        if (
            $attribute['required'] &&
            !isset($selectedValues[$attributeId])
        ) {
            throw new RuntimeException(
                "Required attribute {$attributeId} is missing",
                422
            );
        }
    }

    // ترتيب ثابت لتسهيل مقارنة التركيبات.
    ksort($selectedValues);

    // منع تكرار نفس تركيبة الخصائص للمنتج.
    foreach ($this->getProductVariants((int) $productId) as $existing) {
        $existingValues = [];

        foreach ($existing['attributes'] as $existingAttribute) {
            $existingValues[
                (int) $existingAttribute['attribute_id']
            ] = (int) $existingAttribute['value_id'];
        }

        ksort($existingValues);

        if ($existingValues === $selectedValues) {
            throw new RuntimeException(
                'This variant combination already exists',
                422
            );
        }
    }

    $sku = trim((string) ($data['sku'] ?? ''));
    $sku = $sku !== '' ? $sku : null;

    $colorId = $data['color_id'] ?? null;
    $sizeLabel = trim((string) ($data['size_label'] ?? ''));

    $db = Database::connection();

    try {
        $db->beginTransaction();

        $stmt = $db->prepare(
            'INSERT INTO shop_product_variants
                (product_id, color_id, size_label, sku,
                 selling_price, stock_quantity, is_active)
             VALUES (?, ?, ?, ?, ?, ?, 1)'
        );

        $stmt->execute([
            (int) $productId,
            $colorId !== null ? (int) $colorId : null,
            $sizeLabel !== '' ? $sizeLabel : null,
            $sku,
            $price,
            $stock,
        ]);

        $variantId = (int) $db->lastInsertId();

        $valueStmt = $db->prepare(
            'INSERT INTO shop_variant_attribute_values
                (variant_id, attribute_id, value_id)
             VALUES (?, ?, ?)'
        );

        foreach ($selectedValues as $attributeId => $valueId) {
            $valueStmt->execute([
                $variantId,
                $attributeId,
                $valueId,
            ]);
        }

        $db->commit();

        foreach ($this->getProductVariants((int) $productId) as $variant) {
            if ((int) $variant['variant_id'] === $variantId) {
                return $variant;
            }
        }

        throw new RuntimeException(
            'Variant was created but could not be retrieved',
            500
        );
    } catch (\Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}


/**
 * تعديل Variant لمنتج يملكه البائع الحالي.
 */
public function updateVariant(
    array $authUser,
    int $variantId,
    array $data
): array {
    $vendorId = $this->currentVendorId($authUser);

    $db = Database::connection();

    // جلب الـ Variant والتأكد من وجوده.
    $stmt = $db->prepare(
        'SELECT variant_id, product_id, is_active
         FROM shop_product_variants
         WHERE variant_id = ?
         LIMIT 1'
    );

    $stmt->execute([$variantId]);
    $variant = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$variant) {
        throw new RuntimeException('Variant not found', 404);
    }

    $productId = (int) $variant['product_id'];

    // التأكد إن المنتج تابع للبائع الحالي.
    $product = $this->assertProductOwnedByVendor(
    $productId,
    $vendorId
);
    $price = $data['selling_price'] ?? null;
    $stock = $data['stock_quantity'] ?? null;

    if (!is_numeric($price) || (float) $price < 0) {
        throw new RuntimeException(
            'Selling price must be a non-negative number',
            422
        );
    }

    $this->validateVariantPriceAgainstDiscount(
    $product,
    (float) $price
);

    if (!is_numeric($stock) || (float) $stock < 0) {
        throw new RuntimeException(
            'Stock quantity must be a non-negative number',
            422
        );
    }

    $attributes = $data['attributes'] ?? [];

    if (!is_array($attributes)) {
    throw new RuntimeException(
        'Attributes must be an array',
        422
    );
}

    // التحقق من الخصائص والقيم المسموح بها للمنتج.
    $productAttributes = $this->getProductAttributesWithValues(
        $productId
    );

    $allowedAttributes = [];

    foreach ($productAttributes as $attribute) {
        $attributeId = (int) $attribute['attribute_id'];

        $allowedAttributes[$attributeId] = [
            'required' => (int) $attribute['is_required'] === 1,
            'values' => array_column(
                $attribute['values'],
                null,
                'value_id'
            ),
        ];
    }

    $selectedValues = [];

    foreach ($attributes as $item) {
        if (!is_array($item)) {
            throw new RuntimeException(
                'Each attribute must contain attribute_id and value_id',
                422
            );
        }

        $attributeId = filter_var(
            $item['attribute_id'] ?? null,
            FILTER_VALIDATE_INT
        );

        $valueId = filter_var(
            $item['value_id'] ?? null,
            FILTER_VALIDATE_INT
        );

        if (
            !$attributeId || $attributeId < 1 ||
            !$valueId || $valueId < 1
        ) {
            throw new RuntimeException(
                'Invalid attribute_id or value_id',
                422
            );
        }

        if (!isset($allowedAttributes[$attributeId])) {
            throw new RuntimeException(
                "Attribute {$attributeId} is not assigned to this product",
                422
            );
        }

        if (
            !isset(
                $allowedAttributes[$attributeId]['values'][$valueId]
            )
        ) {
            throw new RuntimeException(
                "Value {$valueId} is not active or does not belong to attribute {$attributeId}",
                422
            );
        }

        if (isset($selectedValues[$attributeId])) {
            throw new RuntimeException(
                "Duplicate attribute_id: {$attributeId}",
                422
            );
        }

        $selectedValues[$attributeId] = $valueId;
    }

    // التأكد من وجود كل الخصائص الإلزامية.
    foreach ($allowedAttributes as $attributeId => $attribute) {
        if (
            $attribute['required'] &&
            !isset($selectedValues[$attributeId])
        ) {
            throw new RuntimeException(
                "Required attribute {$attributeId} is missing",
                422
            );
        }
    }

    ksort($selectedValues);

    // منع تكرار تركيبة Variant أخرى، مع استثناء الـ Variant الحالي.
    foreach ($this->getProductVariants($productId) as $existing) {
        if ((int) $existing['variant_id'] === $variantId) {
            continue;
        }

        $existingValues = [];

        foreach ($existing['attributes'] as $existingAttribute) {
            $existingValues[
                (int) $existingAttribute['attribute_id']
            ] = (int) $existingAttribute['value_id'];
        }

        ksort($existingValues);

        if ($existingValues === $selectedValues) {
            throw new RuntimeException(
                'This variant combination already exists',
                422
            );
        }
    }

    $sku = trim((string) ($data['sku'] ?? ''));
    $sku = $sku !== '' ? $sku : null;

    $colorId = $data['color_id'] ?? null;
    $sizeLabel = trim((string) ($data['size_label'] ?? ''));

    $isActive = filter_var(
    $data['is_active'] ?? $variant['is_active'],
    FILTER_VALIDATE_INT
);

    if (!in_array($isActive, [0, 1], true)) {
        throw new RuntimeException(
            'is_active must be 0 or 1',
            422
        );
    }

    try {
        $db->beginTransaction();

        $stmt = $db->prepare(
            'UPDATE shop_product_variants
             SET color_id = ?,
                 size_label = ?,
                 sku = ?,
                 selling_price = ?,
                 stock_quantity = ?,
                 is_active = ?
             WHERE variant_id = ?'
        );

        $stmt->execute([
            $colorId !== null ? (int) $colorId : null,
            $sizeLabel !== '' ? $sizeLabel : null,
            $sku,
            $price,
            $stock,
            $isActive,
            $variantId,
        ]);

        // حذف الروابط القديمة.
        $stmt = $db->prepare(
            'DELETE FROM shop_variant_attribute_values
             WHERE variant_id = ?'
        );

        $stmt->execute([$variantId]);

        // إضافة الروابط الجديدة.
        $stmt = $db->prepare(
            'INSERT INTO shop_variant_attribute_values
                (variant_id, attribute_id, value_id)
             VALUES (?, ?, ?)'
        );

        foreach ($selectedValues as $attributeId => $valueId) {
            $stmt->execute([
                $variantId,
                $attributeId,
                $valueId,
            ]);
        }

        $db->commit();

        foreach ($this->getProductVariants($productId) as $updated) {
            if ((int) $updated['variant_id'] === $variantId) {
                return $updated;
            }
        }

        throw new RuntimeException(
            'Variant was updated but could not be retrieved',
            500
        );
    } catch (\Throwable $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

/**
 * تعطيل Variant مع الاحتفاظ ببياناته.
 */
public function deactivateVariant(
    array $authUser,
    int $variantId
): array {
    $vendorId = $this->currentVendorId($authUser);

    $db = Database::connection();

    // جلب الـ Variant
    $stmt = $db->prepare(
        'SELECT variant_id, product_id, is_active
         FROM shop_product_variants
         WHERE variant_id = ?
         LIMIT 1'
    );

    $stmt->execute([$variantId]);
    $variant = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$variant) {
        throw new RuntimeException('Variant not found', 404);
    }

    // التأكد إن المنتج تابع لمحل البائع الحالي
    $productId = (int) $variant['product_id'];

    $this->assertProductOwnedByVendor(
        $productId,
        $vendorId
    );

    // لو متعطل بالفعل
    if ((int) $variant['is_active'] === 0) {
        return [
            'variant_id' => $variantId,
            'product_id' => $productId,
            'is_active' => 0,
            'message' => 'Variant is already inactive'
        ];
    }

    // تعطيل الـ Variant فقط دون حذف بياناته
    $update = $db->prepare(
        'UPDATE shop_product_variants
         SET is_active = 0
         WHERE variant_id = ?'
    );

    $update->execute([$variantId]);

    return [
        'variant_id' => $variantId,
        'product_id' => $productId,
        'is_active' => 0,
        'message' => 'Variant deactivated successfully'
    ];
}

/**
 * Reactivate a product variant.
 */
public function activateVariant(
    array $authUser,
    int $variantId
): array {
    $vendorId = $this->currentVendorId($authUser);

    $db = Database::connection();

    // جلب الـ Variant
    $stmt = $db->prepare(
        'SELECT variant_id, product_id, is_active
         FROM shop_product_variants
         WHERE variant_id = ?
         LIMIT 1'
    );

    $stmt->execute([$variantId]);
    $variant = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$variant) {
        throw new RuntimeException('Variant not found', 404);
    }

    // التأكد إن المنتج تابع للبائع الحالي
    $productId = (int) $variant['product_id'];

    $this->assertProductOwnedByVendor(
        $productId,
        $vendorId
    );

    // لو نشط بالفعل
    if ((int) $variant['is_active'] === 1) {
        return [
            'variant_id' => $variantId,
            'product_id' => $productId,
            'is_active' => 1,
            'message' => 'Variant is already active'
        ];
    }

    // إعادة التفعيل
    $update = $db->prepare(
        'UPDATE shop_product_variants
         SET is_active = 1
         WHERE variant_id = ?'
    );

    $update->execute([$variantId]);

    return [
        'variant_id' => $variantId,
        'product_id' => $productId,
        'is_active' => 1,
        'message' => 'Variant activated successfully'
    ];
}

/**
 * Public: جلب Variants منتج متاح للعرض العام.
 */
public function publicProductVariants(int $productId): array
{
    // التأكد إن المنتج والمحل متاحين للبيع.
    $this->publicShow($productId);

    // إرجاع الـ Variants النشطة فقط للعميل.
    return array_values(array_filter(
        $this->getProductVariants($productId),
        static fn(array $variant): bool =>
            (int) $variant['is_active'] === 1
    ));
}

    /**
     * جلب منتجات محل معين (بشرط إن المحل ملك الـ vendor الحالي)
     */
    public function listByStore(array $authUser, int $storeId): array
    {
        $vendorId = $this->currentVendorId($authUser);

        $this->assertStoreOwnedByVendor($storeId, $vendorId);

        return $this->withImagesList(
            $this->product
                ->where('store_id', '=', $storeId)
                ->get()
        );
    }

    /**
     * عرض منتج واحد، بشرط إن محله ملك الـ vendor الحالي
     */
    public function show(array $authUser, int $productId): array
    {
        $vendorId = $this->currentVendorId($authUser);

        return $this->withImages(
            $this->assertProductOwnedByVendor(
                $productId,
                $vendorId
            )
        );
    }

    /**
     * إنشاء منتج جديد داخل محل يملكه الـ vendor الحالي
     */
    public function create(array $authUser, array $data): array
    {
        $vendorId = $this->currentVendorId($authUser);

        $storeId = $data['store_id'] ?? null;

        if (
            $storeId === null ||
            filter_var($storeId, FILTER_VALIDATE_INT) === false
        ) {
            throw new RuntimeException(
                'A valid store_id is required',
                422
            );
        }

        $storeId = (int) $storeId;

        /*
         * التأكد إن المحل المطلوب الإضافة له فعلاً ملك الـ vendor الحالي
         */
        $this->assertStoreOwnedByVendor($storeId, $vendorId);

        $nameAr = trim((string) ($data['product_name_ar'] ?? ''));
        $nameEn = trim((string) ($data['product_name_en'] ?? ''));

        if ($nameAr === '' && $nameEn === '') {
            throw new RuntimeException(
                'Product name (Arabic or English) is required',
                422
            );
        }

        if (
            isset($data['selling_price']) &&
            !is_numeric($data['selling_price'])
        ) {
            throw new RuntimeException(
                'Selling price must be numeric',
                422
            );
        }
        $discountSettings = $this->normalizeDiscountSettings(
    $data,
    [],
    true
);

        // يرفض tryon_type غير معروف قبل الحفظ (422)
        TryOnService::requestedType($data);

        $this->validateTaxonomy([
            'product_department_id' =>
                $data['product_department_id'] ?? null,
            'product_category_id' =>
                $data['product_category_id'] ?? null,
            'subcategory_id' => $data['subcategory_id'] ?? null,
            'brand_id' => $data['brand_id'] ?? null
        ]);

        $db = Database::connection();
        $imagePaths = array_values(array_filter(
            is_array($data['images'] ?? null) ? $data['images'] : [],
            static fn($path) => is_string($path) && $path !== ''
        ));

        if ($imagePaths === [] && !empty($data['image'])) {
            $imagePaths = [(string) $data['image']];
        }

        if (empty($data['image']) && $imagePaths !== []) {
            $data['image'] = $imagePaths[0];
        }

        try {

            $db->beginTransaction();

            $productData = [
                'barcode' => $data['barcode'] ?? null,
                'store_id' => $storeId,
                'sku' => $data['sku'] ?? null,
                'product_name_ar' => $nameAr !== '' ? $nameAr : null,
                'product_name_en' => $nameEn !== '' ? $nameEn : null,
                'product_department_id' => $data['product_department_id'] ?? null,
                'product_category_id' => $data['product_category_id'] ?? null,
                'subcategory_id' => $data['subcategory_id'] ?? null,
                'brand_id' => $data['brand_id'] ?? null,
                'unit_id' => $data['unit_id'] ?? null,
                'description_ar' => $data['description_ar'] ?? null,
                'description_en' => $data['description_en'] ?? null,
                'purchase_price' => $data['purchase_price'] ?? null,
                'selling_price' => $data['selling_price'] ?? null,
                'discount_enabled' => $discountSettings['discount_enabled'],
'discount_type' => $discountSettings['discount_type'],
'discount_value' => $discountSettings['discount_value'],
                'cost_price' => $data['cost_price'] ?? null,
                'vat' => $data['vat'] ?? null,
                'weight' => $data['weight'] ?? null,
                'width' => $data['width'] ?? null,
                'height' => $data['height'] ?? null,
                'length' => $data['length'] ?? null,
                'stock_quantity' => $data['stock_quantity'] ?? null,
                'min_stock' => $data['min_stock'] ?? null,
                'max_stock' => $data['max_stock'] ?? null,
                'image' => $data['image'] ?? null,
                'model_url' => $data['model_url'] ?? null,
                'is_featured' => $data['is_featured'] ?? 0,
                'is_active' => $data['is_active'] ?? 1
            ];

            $this->product->create($productData);

            $productId = (int) $db->lastInsertId();

            if ($imagePaths !== []) {
                $this->insertProductImages(
                    $productId,
                    $imagePaths,
                    true
                );
            }

            $db->commit();

            // 3D try-on: يدخل المنتج طابور البناء (أو no_type لو مش لبس)
            (new TryOnService())->afterProductSaved(
                $productId,
                null,
                $data,
                $imagePaths !== []
            );

            return $this->withImages($this->product->find($productId));

        } catch (\Throwable $e) {

            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }
    }

    /**
     * تعديل منتج، بشرط إن محله (الحالي) ملك الـ vendor الحالي.
     * لو اليوزر حاول ينقل المنتج لمحل تاني (store_id جديد)، لازم نتأكد
     * إن المحل الجديد ده كمان ملك نفس الـ vendor، وإلا العملية مرفوضة.
     */
    public function update(
        array $authUser,
        int $productId,
        array $data
    ): array {

        $vendorId = $this->currentVendorId($authUser);

        
        /*
         * تأكيد إن المنتج الحالي ملك الـ vendor عن طريق محله الحالي
         */
        $existingProduct = $this->assertProductOwnedByVendor(
            $productId,
            $vendorId
        );

        $discountSettings = $this->normalizeDiscountSettings(
    $data,
    $existingProduct
);

        TryOnService::requestedType($data);

        $taxonomyKeys = [
            'product_department_id',
            'product_category_id',
            'subcategory_id',
            'brand_id'
        ];

        $taxonomyChanged = false;

        foreach ($taxonomyKeys as $key) {
            if (array_key_exists($key, $data)) {
                $taxonomyChanged = true;
                break;
            }
        }

        if ($taxonomyChanged) {

            $effectiveTaxonomy = [];

            foreach ($taxonomyKeys as $key) {
                $effectiveTaxonomy[$key] = array_key_exists($key, $data)
                    ? $data[$key]
                    : ($existingProduct[$key] ?? null);
            }

            $this->validateTaxonomy($effectiveTaxonomy);
        }

        

        $updateData = [];

        /*
         * لو فيه محاولة لتغيير store_id، لازم نتأكد إن المحل الجديد
         * برضو ملك نفس الـ vendor - وإلا ده يبقى محاولة نقل منتج
         * لمحل فيندور تاني، وده ممنوع.
         */
        if (array_key_exists('store_id', $data)) {

            $newStoreId = $data['store_id'];

            if (
                $newStoreId === null ||
                filter_var($newStoreId, FILTER_VALIDATE_INT) === false
            ) {
                throw new RuntimeException(
                    'A valid store_id is required',
                    422
                );
            }

            $newStoreId = (int) $newStoreId;

            $this->assertStoreOwnedByVendor($newStoreId, $vendorId);

            $updateData['store_id'] = $newStoreId;
        }

        if (array_key_exists('product_name_ar', $data)) {
            $updateData['product_name_ar'] =
                trim((string) $data['product_name_ar']) ?: null;
        }

        if (array_key_exists('product_name_en', $data)) {
            $updateData['product_name_en'] =
                trim((string) $data['product_name_en']) ?: null;
        }

        /*
         * التأكد إن الاسم مش هيبقى فاضي تمامًا بعد التعديل
         */
        if (
            (array_key_exists('product_name_ar', $updateData) ||
                array_key_exists('product_name_en', $updateData))
        ) {

            $finalAr = array_key_exists('product_name_ar', $updateData)
                ? $updateData['product_name_ar']
                : ($existingProduct['product_name_ar'] ?? null);

            $finalEn = array_key_exists('product_name_en', $updateData)
                ? $updateData['product_name_en']
                : ($existingProduct['product_name_en'] ?? null);

            if (empty($finalAr) && empty($finalEn)) {
                throw new RuntimeException(
                    'Product name (Arabic or English) is required',
                    422
                );
            }
        }

        if (
            array_key_exists('selling_price', $data) &&
            $data['selling_price'] !== null &&
            !is_numeric($data['selling_price'])
        ) {
            throw new RuntimeException(
                'Selling price must be numeric',
                422
            );
        }

        $newImagePaths = array_values(array_filter(
            is_array($data['images'] ?? null) ? $data['images'] : [],
            static fn($path) => is_string($path) && $path !== ''
        ));

        $simpleFields = [
            'barcode',
            'sku',
            'product_department_id',
            'product_category_id',
            'subcategory_id',
            'brand_id',
            'unit_id',
            'description_ar',
            'description_en',
            'purchase_price',
            'selling_price',
            'discount_enabled',
'discount_type',
'discount_value',
            'cost_price',
            'vat',
            'weight',
            'width',
            'height',
            'length',
            'stock_quantity',
            'min_stock',
            'max_stock',
            'image',
            'model_url',
            'is_featured',
            'is_active'
        ];

        foreach ($simpleFields as $field) {
            if (array_key_exists($field, $data)) {
                $updateData[$field] = $data[$field];
            }
        }

        // حفظ إعدادات الخصم النهائية بعد التحقق منها
$updateData['discount_enabled'] =
    $discountSettings['discount_enabled'];

$updateData['discount_type'] =
    $discountSettings['discount_type'];

$updateData['discount_value'] =
    $discountSettings['discount_value'];

        if (!empty($updateData)) {
            $this->product->update($productId, $updateData);
        }

        if ($newImagePaths !== []) {
            $this->insertProductImages($productId, $newImagePaths);

            // لو لم تكن هناك صورة قديمة، اجعل أول صورة جديدة هي الصورة
            // الأساسية في العمود القديم بعد نجاح حفظ معرض الصور.
            if (empty($existingProduct['image'])) {
                $this->product->update($productId, [
                    'image' => $newImagePaths[0]
                ]);
            }
        }

        // 3D try-on: إعادة البناء لو الاسم أو الصورة أو نوع التجربة اتغير
        (new TryOnService())->afterProductSaved(
            $productId,
            $existingProduct,
            $data,
            $newImagePaths !== []
        );

        return $this->withImages($this->product->find($productId));
    }

    /**
     * حذف منتج، بشرط إن محله ملك الـ vendor الحالي
     */
    public function delete(array $authUser, int $productId): bool
    {
        $vendorId = $this->currentVendorId($authUser);

        $this->assertProductOwnedByVendor($productId, $vendorId);

        $db = Database::connection();
        $stmt = $db->prepare(
            'DELETE FROM shop_product_images WHERE product_id = ?'
        );
        $stmt->execute([$productId]);

        return $this->product->delete($productId);
    }
    /**
     * Public: جلب المنتجات النشطة
     *
     * لو storeId موجود:
     * يرجع منتجات المحل فقط.
     *
     * لو null:
     * يرجع كل المنتجات النشطة.
     */
    public function publicList(?int $storeId = null): array
    {
        if ($storeId !== null) {
            $store = $this->store->find($storeId);

            if (!$store) {
                throw new RuntimeException(
                    'Store not found',
                    404
                );
            }

            if ((int) $store['is_active'] !== 1) {
                throw new RuntimeException(
                    'Store is not available',
                    404
                );
            }

            return TryOnService::forPublicList($this->withImagesList(
                $this->product
                    ->where('store_id', '=', $storeId)
                    ->where('is_active', '=', 1)
                    ->get()
            ));
        }

        return TryOnService::forPublicList($this->withImagesList(
            $this->product
                ->where('is_active', '=', 1)
                ->get()
        ));
    }

    /**
     * Public: عرض منتج نشط واحد
     * GET /api/products/show?product_id=1
     */
    public function publicShow(int $productId): array
    {
        $product = $this->product->find($productId);

        if (!$product) {
            throw new RuntimeException(
                'Product not found',
                404
            );
        }

        if ((int) $product['is_active'] !== 1) {
            throw new RuntimeException(
                'Product is not available',
                404
            );
        }

        // نتأكد إن المحل نفسه Active
        if (empty($product['store_id'])) {
            throw new RuntimeException(
                'Product is not linked to any store',
                404
            );
        }

        $store = $this->store->find((int) $product['store_id']);

        if (!$store || (int) $store['is_active'] !== 1) {
            throw new RuntimeException(
                'Product is not available',
                404
            );
        }

        return TryOnService::forPublic($this->withImages($product));
    }
}