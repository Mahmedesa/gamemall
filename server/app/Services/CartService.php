<?php

namespace App\Services;

use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Product;
use App\Core\Database;
use RuntimeException;

class CartService
{
    private Cart $cart;
    private CartItem $cartItem;
    private Product $product;

    public function __construct()
    {
        $this->cart = new Cart();
        $this->cartItem = new CartItem();
        $this->product = new Product();
    }

    /**
     * التأكد إن الحساب الحالي "customer" وإرجاع الـ cus_id بتاعه
     */
    private function currentCustomerId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'customer') {
            throw new RuntimeException(
                'Only customer accounts can use the cart',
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
     * جلب سلة الكاستومر الحالي، أو إنشاء واحدة جديدة لو معندوش
     */
    private function getOrCreateCart(int $customerId): array
    {
        $cart = $this->cart
            ->where('cus_id', '=', $customerId)
            ->first();

        if ($cart) {
            return $cart;
        }

        $db = Database::connection();

        $this->cart->create([
            'cus_id' => $customerId
        ]);

        $cartId = (int) $db->lastInsertId();

        return $this->cart->find($cartId);
    }

    /**
 * جلب Variant والتأكد إنه تابع للمنتج.
 */
private function findVariant(int $productId, int $variantId): ?array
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
         WHERE variant_id = ? AND product_id = ?
         LIMIT 1'
    );

    $stmt->execute([$variantId, $productId]);

    $variant = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$variant) {
        return null;
    }

    $valuesStmt = $db->prepare(
        'SELECT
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

    $valuesStmt->execute([(int) $variant['variant_id']]);

    $variant['attributes'] =
        $valuesStmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];

    $variant['variant_id'] = (int) $variant['variant_id'];
    $variant['product_id'] = (int) $variant['product_id'];
    $variant['is_active'] = (int) $variant['is_active'];

    return $variant;
}

/**
 * هل المنتج لديه Variants نشطة؟
 */
private function hasActiveVariants(int $productId): bool
{
    $db = Database::connection();

    $stmt = $db->prepare(
        'SELECT COUNT(*)
         FROM shop_product_variants
         WHERE product_id = ? AND is_active = 1'
    );

    $stmt->execute([$productId]);

    return (int) $stmt->fetchColumn() > 0;
}

/**
 * البحث عن نفس المنتج ونفس الـ Variant واللون داخل السلة.
 * استخدام SQL هنا لتفادي مشاكل مقارنة NULL في BaseModel.
 */
private function findExistingCartItem(
    int $cartId,
    int $productId,
    ?int $variantId,
    ?int $colorId
): ?array {
    $db = Database::connection();

    $sql = '
        SELECT *
        FROM shop_carts_items
        WHERE carts_id = ? AND product_id = ?
    ';

    $params = [$cartId, $productId];

    if ($variantId === null) {
        $sql .= ' AND variant_id IS NULL';
    } else {
        $sql .= ' AND variant_id = ?';
        $params[] = $variantId;
    }

    if ($colorId === null) {
        $sql .= ' AND color_id IS NULL';
    } else {
        $sql .= ' AND color_id = ?';
        $params[] = $colorId;
    }

    $sql .= ' LIMIT 1';

    $stmt = $db->prepare($sql);
    $stmt->execute($params);

    return $stmt->fetch(\PDO::FETCH_ASSOC) ?: null;
}

/**
 * حساب السعر النهائي بعد خصم المنتج.
 * الـ Variant يرث خصم المنتج الأساسي.
 */
private function calculateProductPrice(
    float $originalPrice,
    array $product
): array {
    $discountEnabled =
        (int) ($product['discount_enabled'] ?? 0) === 1;

    $discountType = $product['discount_type'] ?? 'percentage';
    $discountValue = max(
        0,
        (float) ($product['discount_value'] ?? 0)
    );

    $discountAmount = 0;

    if ($discountEnabled && $originalPrice > 0) {
        if ($discountType === 'percentage') {
            $discountAmount =
                $originalPrice * min($discountValue, 100) / 100;
        } elseif ($discountType === 'fixed') {
            $discountAmount = min($discountValue, $originalPrice);
        }
    }

    $discountAmount = round($discountAmount, 2);

    $finalPrice = round(
        max(0, $originalPrice - $discountAmount),
        2
    );

    return [
        'original_price' => round($originalPrice, 2),
        'final_price' => $finalPrice,
        'discount_amount' => $discountAmount,
        'has_discount' => $discountAmount > 0,
    ];
}

    /**
     * جلب السلة الحالية بكل عناصرها + الإجمالي
     */
   
public function getCart(array $authUser): array
{
    $customerId = $this->currentCustomerId($authUser);
    $cart = $this->getOrCreateCart($customerId);

    $items = $this->cartItem
        ->where('carts_id', '=', $cart['carts_id'])
        ->get();

    $subtotal = 0;
    $originalSubtotal = 0;
    $totalDiscount = 0;
    $byStore = [];

    foreach ($items as &$item) {
        $product = $this->product->find(
            (int) $item['product_id']
        );

        if (!$product) {
            continue;
        }

        $item['product_name_ar'] =
            $product['product_name_ar'] ?? null;

        $item['product_name_en'] =
            $product['product_name_en'] ?? null;

        $item['image'] = $product['image'] ?? null;
        $item['model_url'] = $product['model_url'] ?? null;

        // جلب بيانات الـ Variant
        $variant = null;

        if (!empty($item['variant_id'])) {
            $variant = $this->findVariant(
                (int) $item['product_id'],
                (int) $item['variant_id']
            );
        }

        // السعر الأصلي للمنتج أو الـ Variant
        if ($variant) {
            $originalPrice = (float) $variant['selling_price'];
            $item['variant'] = $variant;
        } else {
            $originalPrice = !empty($item['variant_id'])
                ? (float) ($item['product_Cost'] ?? 0)
                : (float) ($product['selling_price'] ?? 0);

            $item['variant'] = null;
        }

        // حساب الخصم من إعدادات المنتج الأساسي
        $pricing = $this->calculateProductPrice(
            $originalPrice,
            $product
        );

        $quantity = (int) ($item['Quantity'] ?? 0);

        $originalTotal = round(
            $pricing['original_price'] * $quantity,
            2
        );

        $lineDiscount = round(
            $pricing['discount_amount'] * $quantity,
            2
        );

        $finalTotal = round(
            $pricing['final_price'] * $quantity,
            2
        );

        // تحديث بيانات السلة المخزنة:
        // product_Cost يظل السعر الأصلي.
        // total يصبح الإجمالي بعد الخصم.
        if (
            round((float) ($item['product_Cost'] ?? 0), 2)
                !== $pricing['original_price'] ||
            round((float) ($item['total'] ?? 0), 2)
                !== $finalTotal
        ) {
            $this->cartItem->update(
                (int) $item['cart_items_id'],
                [
                    'product_Cost' => $pricing['original_price'],
                    'total' => $finalTotal,
                ]
            );
        }

        // بيانات الأسعار التي سيستخدمها Frontend
        $item['product_Cost'] = number_format(
            $pricing['original_price'],
            2,
            '.',
            ''
        );

        $item['original_price'] = $pricing['original_price'];
        $item['final_price'] = $pricing['final_price'];
        $item['discount_amount'] = $pricing['discount_amount'];
        $item['has_discount'] = $pricing['has_discount'];

        $item['original_total'] = $originalTotal;
        $item['total_discount'] = $lineDiscount;

        $item['total'] = number_format(
            $finalTotal,
            2,
            '.',
            ''
        );

        $subtotal += $finalTotal;
        $store = (int) ($product['store_id'] ?? 0);
        $byStore[$store] = ($byStore[$store] ?? 0) + $finalTotal;
        $originalSubtotal += $originalTotal;
        $totalDiscount += $lineDiscount;
    }

    unset($item);

    // the checkout makes one order for each store and adds the tax to each: the same here,
    // so the customer sees before ordering what the orders will cost
    $tax = 0;
    foreach ($byStore as $storeTotal) {
        $tax += round(round($storeTotal, 2) * OrderService::TAX_RATE, 2);
    }

    return [
        'cart_id' => (int) $cart['carts_id'],
        'items' => $items,
        'items_count' => count($items),

        // الإجمالي بعد خصومات المنتجات
        'subtotal' => round($subtotal, 2),

        // الإجمالي قبل الخصومات
        'original_subtotal' => round($originalSubtotal, 2),

        // مجموع خصومات المنتجات
        'discount_total' => round($totalDiscount, 2),

        'tax_rate' => OrderService::TAX_RATE,
        'tax_total' => round($tax, 2),

        // what the orders will cost
        'total_with_tax' => round($subtotal + $tax, 2),
    ];
}

    /**
     * إضافة منتج للسلة (أو زيادة الكمية لو موجود بالفعل بنفس اللون)
     */
    public function addItem(array $authUser, array $data): array
{
    $customerId = $this->currentCustomerId($authUser);

    $productId = $data['product_id'] ?? null;

    if (
        $productId === null ||
        filter_var($productId, FILTER_VALIDATE_INT) === false
    ) {
        throw new RuntimeException(
            'A valid product_id is required',
            422
        );
    }

    $productId = (int) $productId;

    $quantity = $data['quantity'] ?? 1;

    if (
        filter_var($quantity, FILTER_VALIDATE_INT) === false ||
        (int) $quantity <= 0
    ) {
        throw new RuntimeException(
            'Quantity must be a positive integer',
            422
        );
    }

    $quantity = (int) $quantity;

    $variantId = $data['variant_id'] ?? null;

    if (
        $variantId !== null &&
        filter_var($variantId, FILTER_VALIDATE_INT) === false
    ) {
        throw new RuntimeException(
            'variant_id must be an integer',
            422
        );
    }

    $variantId = $variantId !== null ? (int) $variantId : null;

    $colorId = $data['color_id'] ?? null;

    if (
        $colorId !== null &&
        filter_var($colorId, FILTER_VALIDATE_INT) === false
    ) {
        throw new RuntimeException(
            'color_id must be an integer',
            422
        );
    }

    $colorId = $colorId !== null ? (int) $colorId : null;

    // التأكد إن المنتج موجود وفعّال.
    $product = $this->product->find($productId);

    if (!$product) {
        throw new RuntimeException('Product not found', 404);
    }

    if (empty($product['is_active'])) {
        throw new RuntimeException(
            'Product is not available',
            422
        );
    }

    $price = (float) ($product['selling_price'] ?? 0);
    $availableStock = (float) ($product['stock_quantity'] ?? 0);

    // لو العميل اختار Variant.
    if ($variantId !== null) {
        $variant = $this->findVariant($productId, $variantId);

        if (!$variant || (int) $variant['is_active'] !== 1) {
            throw new RuntimeException(
                'Selected product variant is not available',
                422
            );
        }

        $price = (float) $variant['selling_price'];
        $availableStock = (float) $variant['stock_quantity'];

        // اللون المرتبط بالـ Variant هو اللون المعتمد.
        $variantColorId = $variant['color_id'] !== null
            ? (int) $variant['color_id']
            : null;

        if (
    $colorId !== null &&
    $colorId !== $variantColorId
) {
            throw new RuntimeException(
                'Selected color does not match the product variant',
                422
            );
        }

        $colorId = $variantColorId;
    } elseif ($this->hasActiveVariants($productId)) {
        // لا نسمح بإضافة المنتج بدون اختيار Variant.
        throw new RuntimeException(
            'Please select a product variant first',
            422
        );
    }

    $storeId = (int) ($product['store_id'] ?? 0);

    $cart = $this->getOrCreateCart($customerId);

    // البحث عن نفس المنتج ونفس الـ Variant واللون.
    $existingItem = $this->findExistingCartItem(
        (int) $cart['carts_id'],
        $productId,
        $variantId,
        $colorId
    );
    $pricing = $this->calculateProductPrice(
    $price,
    $product
);

$finalPrice = $pricing['final_price'];

    if ($existingItem) {
        $newQuantity =
            (int) $existingItem['Quantity'] + $quantity;

        if ($newQuantity > $availableStock) {
            throw new RuntimeException(
                "Not enough stock. Available: {$availableStock}, " .
                "in cart already: {$existingItem['Quantity']}, " .
                "requested to add: {$quantity}",
                422
            );
        }

        $this->cartItem->update(
            (int) $existingItem['cart_items_id'],
            [
                'Quantity' => $newQuantity,
                'product_Cost' => $price,
'total' => round($newQuantity * $finalPrice, 2)
            ]
        );
    } else {
        if ($quantity > $availableStock) {
            throw new RuntimeException(
                "Not enough stock. Available: {$availableStock}, " .
                "requested: {$quantity}",
                422
            );
        }

        $this->cartItem->create([
            'carts_id' => $cart['carts_id'],
            'product_id' => $productId,
            'store_id' => $storeId,
            'variant_id' => $variantId,
            'Quantity' => $quantity,
            'color_id' => $colorId,
            'product_Cost' => $price,
            'total' => round($quantity * $finalPrice, 2)
        ]);
    }

    return $this->getCart($authUser);
}
    /**
     * تعديل كمية عنصر في السلة (لازم يكون العنصر ملك الكاستومر الحالي)
     */
    public function updateItem(
    array $authUser,
    int $cartItemId,
    int $quantity
): array {
    $customerId = $this->currentCustomerId($authUser);

    $cart = $this->getOrCreateCart($customerId);

    $item = $this->cartItem->find($cartItemId);

    if (
        !$item ||
        (int) $item['carts_id'] !== (int) $cart['carts_id']
    ) {
        throw new RuntimeException(
            'Cart item not found',
            404
        );
    }

    if ($quantity <= 0) {
        $this->cartItem->delete($cartItemId);

        return $this->getCart($authUser);
    }

    $product = $this->product->find(
        (int) $item['product_id']
    );

    if (!$product) {
        throw new RuntimeException(
            'Product not found',
            404
        );
    }
    if (empty($product['is_active'])) {
    throw new RuntimeException(
        'Product is no longer available',
        422
    );
}

    $availableStock = (float) ($product['stock_quantity'] ?? 0);
    $price = (float) ($product['selling_price'] ?? 0);

    // لو السطر مرتبط بـ Variant.
    if (!empty($item['variant_id'])) {
        $variant = $this->findVariant(
            (int) $item['product_id'],
            (int) $item['variant_id']
        );

        if (!$variant || (int) $variant['is_active'] !== 1) {
            throw new RuntimeException(
                'Selected product variant is no longer available',
                422
            );
        }

        $availableStock = (float) $variant['stock_quantity'];
        $price = (float) $variant['selling_price'];
    }

    $pricing = $this->calculateProductPrice(
    $price,
    $product
);

$finalPrice = $pricing['final_price'];

    if ($quantity > $availableStock) {
        throw new RuntimeException(
            "Not enough stock. Available: {$availableStock}, " .
            "requested: {$quantity}",
            422
        );
    }

    $this->cartItem->update(
        $cartItemId,
        [
            'Quantity' => $quantity,
            'product_Cost' => $price,
            'total' => round($quantity * $finalPrice, 2)
        ]
    );

    return $this->getCart($authUser);
}

    /**
     * حذف عنصر من السلة (لازم يكون ملك الكاستومر الحالي)
     */
    public function removeItem(
        array $authUser,
        int $cartItemId
    ): array {

        $customerId = $this->currentCustomerId($authUser);

        $cart = $this->getOrCreateCart($customerId);

        $item = $this->cartItem->find($cartItemId);

        if (
            !$item ||
            (int) $item['carts_id'] !== (int) $cart['carts_id']
        ) {
            throw new RuntimeException(
                'Cart item not found',
                404
            );
        }

        $this->cartItem->delete($cartItemId);

        return $this->getCart($authUser);
    }

    /**
     * تفريغ السلة بالكامل
     */
    public function clearCart(array $authUser): array
    {
        $customerId = $this->currentCustomerId($authUser);

        $cart = $this->getOrCreateCart($customerId);

        $items = $this->cartItem
            ->where('carts_id', '=', $cart['carts_id'])
            ->get();

        foreach ($items as $item) {
            $this->cartItem->delete($item['cart_items_id']);
        }

        return $this->getCart($authUser);
    }
}