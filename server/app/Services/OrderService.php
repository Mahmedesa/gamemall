<?php

namespace App\Services;

use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Store;
use App\Models\CustomerAddress;
use App\Models\PaymentMethod;
use App\Models\PaymentStatus;
use App\Models\PaymentTransaction;
use App\Models\Currency;
use App\Services\GameService;
use App\Models\Customer;
use App\Core\Database;
use RuntimeException;

class OrderService
{
    private Cart $cart;
    private CartItem $cartItem;
    private Order $order;
    private OrderItem $orderItem;
    private Product $product;
    private Store $store;
    private CustomerAddress $customerAddress;
    private Customer $customer;
    private Currency $currency;
    private PaymentMethod $paymentMethod;
    private PaymentStatus $paymentStatus;

    private PaymentTransaction $paymentTransaction;
    private GameService $gameService;
    private NotificationService $notificationService;

    /*
    |--------------------------------------------------------------------------
    | Order Statuses
    |--------------------------------------------------------------------------
    */

    private const ALLOWED_STATUSES = [
        'PENDING',
        'CONFIRMED',
        'PROCESSING',
        'SHIPPED',
        'DELIVERED',
        'CANCELLED'
    ];
    
    public const TAX_RATE = 0.14;

    /** Egyptian pound in the table `currency` */
    private const PRICE_CURRENCY = 2;

    /*
    |--------------------------------------------------------------------------
    | Allowed Status Transitions
    |--------------------------------------------------------------------------
    |
    | PENDING
    |    ├──> CONFIRMED
    |    └──> CANCELLED
    |
    | CONFIRMED
    |    ├──> PROCESSING
    |    └──> CANCELLED
    |
    | PROCESSING
    |    ├──> SHIPPED
    |    └──> CANCELLED
    |
    | SHIPPED
    |    └──> DELIVERED
    |
    | DELIVERED  -> no changes
    | CANCELLED  -> no changes
    |
    */

    private const STATUS_TRANSITIONS = [
        'PENDING' => [
            'CONFIRMED',
            'CANCELLED'
        ],

        'CONFIRMED' => [
            'PROCESSING',
            'CANCELLED'
        ],

        'PROCESSING' => [
            'SHIPPED',
            'CANCELLED'
        ],

        'SHIPPED' => [
            'DELIVERED'
        ],

        'DELIVERED' => [],

        'CANCELLED' => []
    ];

    

    public function __construct()
    {
        $this->cart = new Cart();
        $this->cartItem = new CartItem();
        $this->order = new Order();
        $this->orderItem = new OrderItem();
        $this->product = new Product();
        $this->store = new Store();
        $this->customerAddress = new CustomerAddress();
        $this->customer = new Customer();
        $this->currency = new Currency();
        $this->paymentMethod = new PaymentMethod();
        $this->paymentStatus = new PaymentStatus();
        $this->paymentTransaction = new PaymentTransaction();
        $this->gameService = new GameService();
        $this->notificationService = new NotificationService();
    }

    /*
    |--------------------------------------------------------------------------
    | Current Customer
    |--------------------------------------------------------------------------
    */

    private function currentCustomerId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'customer') {
            throw new RuntimeException(
                'Only customer accounts can place orders',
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

    /*
    |--------------------------------------------------------------------------
    | Current Vendor
    |--------------------------------------------------------------------------
    */

    private function currentVendorId(array $authUser): int
    {
        if (($authUser['account_type'] ?? null) !== 'vendor') {
            throw new RuntimeException(
                'Only vendor accounts can manage store orders',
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

    /*
    |--------------------------------------------------------------------------
    | Generate Order Code
    |--------------------------------------------------------------------------
    */

    private function generateOrderCode(): string
    {
        do {
            $code =
                'ORD-' .
                date('Ymd') .
                '-' .
                strtoupper(
                    bin2hex(random_bytes(4))
                );

            $exists = $this->order
                ->where(
                    'order_code',
                    '=',
                    $code
                )
                ->exists();

        } while ($exists);

        return $code;
    }

    /*
    |--------------------------------------------------------------------------
    | Validate Payment Method
    |--------------------------------------------------------------------------
    */

    private function validatePaymentMethod(
        int $paymentMethodId
    ): array {
        $paymentMethod = $this->paymentMethod
            ->where(
                'payment_method_id',
                '=',
                $paymentMethodId
            )
            ->where(
                'is_active',
                '=',
                1
            )
            ->first();

        if (!$paymentMethod) {
            throw new RuntimeException(
                'Payment method not found or inactive',
                422
            );
        }

        return $paymentMethod;
    }

    /*
    |--------------------------------------------------------------------------
    | Get UNPAID Payment Status
    |--------------------------------------------------------------------------
    */

    private function getUnpaidPaymentStatus(): array
    {
        $status = $this->paymentStatus
            ->where(
                'payment_status_code',
                '=',
                'UNPAID'
            )
            ->where(
                'is_active',
                '=',
                1
            )
            ->first();

        if (!$status) {
            throw new RuntimeException(
                'UNPAID payment status is not configured',
                500
            );
        }

        return $status;
    }


    /*
|--------------------------------------------------------------------------
| Get Variant Attributes Snapshot
|--------------------------------------------------------------------------
*/

private function getVariantAttributesSnapshot(
    \PDO $db,
    int $variantId
): array {
    $stmt = $db->prepare(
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

    $stmt->execute([$variantId]);

    return $stmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
}


/**
 * Calculate product discount.
 * Returns the original price, discount per unit and final price.
 */
private function calculateProductPrice(
    float $originalPrice,
    array $product
): array {

    if ($originalPrice < 0) {
        throw new RuntimeException(
            'Invalid product price',
            422
        );
    }

    $enabled = (int) ($product['discount_enabled'] ?? 0);

    if ($enabled !== 1) {
        return [
            'original_price' => round($originalPrice, 2),
            'discount_per_unit' => 0.00,
            'final_price' => round($originalPrice, 2)
        ];
    }

    $type = $product['discount_type'] ?? 'percentage';
    $value = (float) ($product['discount_value'] ?? 0);

    if (!is_finite($value) || $value < 0) {
        throw new RuntimeException(
            'Invalid product discount configuration',
            422
        );
    }

    if ($type === 'percentage') {

        if ($value > 100) {
            throw new RuntimeException(
                'Product discount percentage cannot exceed 100%',
                422
            );
        }

        $discountPerUnit = round(
            $originalPrice * ($value / 100),
            2
        );

    } elseif ($type === 'fixed') {

        if ($value > $originalPrice) {
            throw new RuntimeException(
                'Product fixed discount exceeds its selling price',
                422
            );
        }

        $discountPerUnit = round($value, 2);

    } else {

        throw new RuntimeException(
            'Invalid product discount type',
            422
        );
    }

    return [
        'original_price' => round($originalPrice, 2),
        'discount_per_unit' => $discountPerUnit,
        'final_price' => round(
            max(0, $originalPrice - $discountPerUnit),
            2
        )
    ];
}


    /*
    |--------------------------------------------------------------------------
    | Checkout
    |--------------------------------------------------------------------------
    */

    public function checkout(
        array $authUser,
        array $data
    ): array {

        $customerId =
            $this->currentCustomerId($authUser);

        /*
        |--------------------------------------------------------------------------
        | Get Cart
        |--------------------------------------------------------------------------
        */

        $cart = $this->cart
            ->where(
                'cus_id',
                '=',
                $customerId
            )
            ->first();

        if (!$cart) {
            throw new RuntimeException(
                'Cart is empty',
                422
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Get Cart Items
        |--------------------------------------------------------------------------
        */

        $items = $this->cartItem
            ->where(
                'carts_id',
                '=',
                $cart['carts_id']
            )
            ->get();

        if (empty($items)) {
            throw new RuntimeException(
                'Cart is empty',
                422
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Validate Address
        |--------------------------------------------------------------------------
        */

        $addressId =
            $data['address_id'] ?? null;

        if (
            $addressId === null ||
            filter_var(
                $addressId,
                FILTER_VALIDATE_INT
            ) === false
        ) {
            throw new RuntimeException(
                'A valid address_id is required for checkout',
                422
            );
        }

        $addressId = (int) $addressId;

        $address = $this->customerAddress
            ->find($addressId);

        if (
            !$address ||
            (int) $address['cus_id'] !== $customerId
        ) {
            throw new RuntimeException(
                'Address not found or does not belong to you',
                422
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Validate Payment Method
        |--------------------------------------------------------------------------
        */

        $paymentMethodId =
            $data['payment_method_id'] ?? null;

        if (
            $paymentMethodId === null ||
            filter_var(
                $paymentMethodId,
                FILTER_VALIDATE_INT
            ) === false
        ) {
            throw new RuntimeException(
                'A valid payment_method_id is required',
                422
            );
        }

        $paymentMethodId =
            (int) $paymentMethodId;

        $this->validatePaymentMethod(
            $paymentMethodId
        );

        $currencyTypeId = (int)($data['currency_type_id'] ?? 0);

        if ($currencyTypeId <= 0) {
            throw new RuntimeException('Currency is required', 422);
        }

        $currency = $this->currency->find($currencyTypeId);

        if (!$currency) {
            throw new RuntimeException('Invalid currency', 422);
        }

        // All prices are in Egyptian pounds. The app up to 1.1 sent US dollars with the same
        // number: with a card the bank would have charged the pounds as dollars.
        $currencyTypeId = self::PRICE_CURRENCY;

        /*
        |--------------------------------------------------------------------------
        | Get UNPAID Status
        |--------------------------------------------------------------------------
        */

        $unpaidStatus =
            $this->getUnpaidPaymentStatus();

        /*
        |--------------------------------------------------------------------------
        | Group Items By Store
        |--------------------------------------------------------------------------
        */
        $itemsByStore = [];
        /*
        |--------------------------------------------------------------------------
        | Validate Stock
        |--------------------------------------------------------------------------
        */

        
$productsCache = [];
$requestedStock = [];
$db = Database::connection();

foreach ($items as $item) {
    $productId = (int) $item['product_id'];
    $quantity = (float) $item['Quantity'];

    $variantId = !empty($item['variant_id'])
        ? (int) $item['variant_id']
        : null;

    if ($quantity <= 0) {
        throw new RuntimeException('Invalid product quantity', 422);
    }

    if (!isset($productsCache[$productId])) {
        $productsCache[$productId] = $this->product->find($productId);
    }

    $product = $productsCache[$productId];

    if (!$product) {
        throw new RuntimeException(
            'One of the products in your cart no longer exists',
            422
        );
    }

    if ((int) ($product['is_active'] ?? 0) !== 1) {
    throw new RuntimeException(
        'One of the products in your cart is no longer available',
        422
    );
}

    // السعر الأصلي من قاعدة البيانات، وليس من بيانات السلة
$originalUnitPrice = (float) $product['selling_price'];

$sizeSnapshot = null;
$variantAttributesSnapshot = [];

    if ($variantId !== null) {
        $stmt = $db->prepare(
            'SELECT variant_id, product_id, selling_price,
                    stock_quantity, color_id, size_label, is_active
             FROM shop_product_variants
             WHERE variant_id = ? AND product_id = ?
             LIMIT 1'
        );

        $stmt->execute([$variantId, $productId]);
        $variant = $stmt->fetch(\PDO::FETCH_ASSOC);

        if (!$variant || (int) $variant['is_active'] !== 1) {
            throw new RuntimeException(
                "Selected variant is no longer available for product ID: {$productId}",
                422
            );
        }

        //// السعر الأصلي للـ Variant
$originalUnitPrice = (float) $variant['selling_price'];
$sizeSnapshot = $variant['size_label'] ?? null;

// قراءة جميع خصائص الـ Variant المختار
$variantAttributesSnapshot =
    $this->getVariantAttributesSnapshot(
        $db,
        $variantId
    );

    // اختبار البيانات في PHP Error Log
error_log(
    'VARIANT ATTRIBUTES CHECK: ' .
    json_encode(
        $variantAttributesSnapshot,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    )
);

        $stockKey = 'variant_' . $variantId;

        if (!isset($requestedStock[$stockKey])) {
            $requestedStock[$stockKey] = [
                'type' => 'variant',
                'id' => $variantId,
                'available' => (float) $variant['stock_quantity'],
                'requested' => 0,
                'product_id' => $productId
            ];
        }

        $requestedStock[$stockKey]['requested'] += $quantity;

    } else {
        // لو المنتج له Variants نشطة، لازم العميل يختار واحدة منها.
$stmt = $db->prepare(
    'SELECT COUNT(*)
     FROM shop_product_variants
     WHERE product_id = ?
       AND is_active = 1'
);

$stmt->execute([$productId]);

if ((int) $stmt->fetchColumn() > 0) {
    throw new RuntimeException(
        "Please select a variant for product ID: {$productId}",
        422
    );
}
        $stockKey = 'product_' . $productId;

        if (!isset($requestedStock[$stockKey])) {
            $requestedStock[$stockKey] = [
                'type' => 'product',
                'id' => $productId,
                'available' => (float) ($product['stock_quantity'] ?? 0),
                'requested' => 0,
                'product_id' => $productId
            ];
        }

        $requestedStock[$stockKey]['requested'] += $quantity;
    }

   // تطبيق خصم المنتج على السعر الأصلي
// الخصم واحد على المنتج وكل الـ Variants التابعة له
$priceData = $this->calculateProductPrice(
    $originalUnitPrice,
    $product
);

$unitPrice = $priceData['final_price'];

$discountPerUnit = $priceData['discount_per_unit'];

// السعر النهائي بعد الخصم
$item['checkout_unit_price'] = $unitPrice;

// السعر الأصلي قبل الخصم
$item['checkout_original_unit_price'] =
    $priceData['original_price'];

// إجمالي الخصم على الكمية
$item['checkout_line_discount'] = round(
    $quantity * $discountPerUnit,
    2
);

// إجمالي العنصر بعد الخصم
$item['checkout_line_total'] = round(
    $quantity * $unitPrice,
    2
);

$item['checkout_size_snapshot'] = $sizeSnapshot;

$item['checkout_variant_attributes_snapshot'] =
    $variantAttributesSnapshot ?? [];

   $storeId = (int) ($item['store_id'] ?? 0);
$productStoreId = (int) ($product['store_id'] ?? 0);

if (
    $storeId <= 0 ||
    $productStoreId <= 0 ||
    $storeId !== $productStoreId
) {
    throw new RuntimeException(
        'Invalid store for one of the cart products',
        422
    );
}

$itemsByStore[$productStoreId][] = $item;
}

// التأكد من توفر إجمالي الكمية المطلوبة
foreach ($requestedStock as $stock) {
    if ($stock['available'] < $stock['requested']) {
        $product = $productsCache[$stock['product_id']];

        $productName =
            $product['product_name_en']
            ?? $product['product_name_ar']
            ?? ('#' . $stock['product_id']);

        throw new RuntimeException(
            "Not enough stock for \"{$productName}\". " .
            "Available: {$stock['available']}, requested: {$stock['requested']}",
            422
        );
    }
}

        $notes =
            $data['notes'] ?? null;

        $db = Database::connection();

        try {

            /*
            |--------------------------------------------------------------------------
            | Begin Transaction
            |--------------------------------------------------------------------------
            */

            $db->beginTransaction();

            $createdOrders = [];

            /*
            |--------------------------------------------------------------------------
            | Create Order For Each Store
            |--------------------------------------------------------------------------
            */

            foreach (
                $itemsByStore
                as $storeId => $storeItems
            ) {

                $subtotal = 0;

                foreach (
                    $storeItems
                    as $storeItem
                ) {

                    $subtotal += (float) $storeItem['checkout_line_total'];
                }

                $subtotal = round($subtotal, 2);

$discountAmount = 0.00;

$taxableAmount = max(
    0,
    $subtotal - $discountAmount
);

$taxAmount = round(
    $taxableAmount * self::TAX_RATE,
    2
);

$shippingAmount = 0.00;

$totalAmount = round(
    $subtotal
    - $discountAmount
    + $taxAmount
    + $shippingAmount,
    2
);
                /*
                |--------------------------------------------------------------------------
                | Order Code
                |--------------------------------------------------------------------------
                */

                $orderCode =
                    $this->generateOrderCode();

                /*
                |--------------------------------------------------------------------------
                | Create Order
                |--------------------------------------------------------------------------
                */

                $created = $this->order->create([
                    'order_code' =>
                        $orderCode,

                    'store_id' =>
                        $storeId,

                    'customer_id' =>
                        $customerId,

                    'cus_address_id' =>
                        $addressId,

                    'order_status' =>
                        'PENDING',

                    'payment_status' =>
                        'UNPAID',

                    'payment_method_id' =>
                        $paymentMethodId,

                    'subtotal' => $subtotal,

'discount_amount' => $discountAmount,

'tax_amount' => $taxAmount,

'shipping_amount' => $shippingAmount,

'total_amount' => $totalAmount,

                    'notes' =>
                        $notes,

                    'created_by' =>
                        $authUser['auth_id']
                        ?? null
                ]);

                if (!$created) {
                    throw new RuntimeException(
                        'Failed to create order',
                        500
                    );
                }

                /*
                |--------------------------------------------------------------------------
                | Get Order ID
                |--------------------------------------------------------------------------
                */

                $orderId =
                    (int) $db->lastInsertId();

                /*
                |--------------------------------------------------------------------------
                | Create Payment Transaction
                |--------------------------------------------------------------------------
                */

                $paymentCreated =
                    $this->paymentTransaction->create([
                        'order_id' =>
                            $orderId,

                        'payment_method_id' =>
                            $paymentMethodId,

                        'payment_statuses_id' =>
                            $unpaidStatus[
                                'payment_statuses_id'
                            ],

                        'total' => $totalAmount,

                        'currency_type_id' => 
                            $currencyTypeId
                    ]);

                if (!$paymentCreated) {
                    throw new RuntimeException(
                        'Failed to create payment transaction',
                        500
                    );
                }

                /*
                |--------------------------------------------------------------------------
                | Create Order Items
                |--------------------------------------------------------------------------
                */

                foreach ($storeItems as $storeItem) {
    $productId = (int) $storeItem['product_id'];
    $product = $productsCache[$productId];

    $quantity = (float) $storeItem['Quantity'];

    $variantId = !empty($storeItem['variant_id'])
        ? (int) $storeItem['variant_id']
        : null;

   // السعر الأصلي قبل الخصم
$originalUnitPrice = (float)
    $storeItem['checkout_original_unit_price'];

// السعر النهائي بعد الخصم
$lineTotal = (float)
    $storeItem['checkout_line_total'];

// إجمالي الخصم على الكمية
$lineDiscount = (float)
    $storeItem['checkout_line_discount'];

$colorSnapshot = null;
$sizeSnapshot = $storeItem['checkout_size_snapshot'] ?? null;

    if ($variantId !== null) {

        // خصم الكمية من مخزون الـ Variant نفسه.
        $stockStmt = $db->prepare(
            'UPDATE shop_product_variants
             SET stock_quantity = stock_quantity - ?
             WHERE variant_id = ?
               AND product_id = ?
               AND is_active = 1
               AND stock_quantity >= ?'
        );

        $stockStmt->execute([
            $quantity,
            $variantId,
            $productId,
            $quantity
        ]);

        if ($stockStmt->rowCount() !== 1) {
            throw new RuntimeException(
                "Insufficient variant stock for variant ID: {$variantId}",
                422
            );
        }
    } else {
        // خصم الكمية من مخزون المنتج العادي.
        $stockStmt = $db->prepare(
    'UPDATE shop_vendors_products
     SET stock_quantity = stock_quantity - ?
     WHERE product_id = ?
       AND is_active = 1
       AND stock_quantity >= ?'
);

$stockStmt->execute([
    $quantity,
    $productId,
    $quantity
]);


        if ($stockStmt->rowCount() !== 1) {
            throw new RuntimeException(
                "Insufficient stock for product ID: {$productId}",
                422
            );
        }
    }


    $itemCreated = $this->orderItem->create([
        'order_id' => $orderId,
        'product_id' => $productId,
        'variant_id' => $variantId,

        'product_name_ar' =>
            $product['product_name_ar'] ?? null,

        'product_name_en' =>
            $product['product_name_en'] ?? null,

        'color_name_snapshot' => $colorSnapshot,
        'size_snapshot' => $sizeSnapshot,

        'quantity' => $quantity,
        'unit_price' => $originalUnitPrice,
'discount_amount' => $lineDiscount,
'tax_amount' => 0,
'total_amount' => $lineTotal
    ]);
    if (!$itemCreated) {
    throw new RuntimeException(
        'Failed to create order item',
        500
    );
}

// الحصول على رقم عنصر الطلب الذي تم إنشاؤه
$orderItemId = (int) $db->lastInsertId();

if ($orderItemId <= 0) {
    throw new RuntimeException(
        'Failed to retrieve order item ID',
        500
    );
}

// الخصائص التي اختارها العميل وقت الشراء
$attributesSnapshot =
    $storeItem['checkout_variant_attributes_snapshot'] ?? [];

$attributesJson = json_encode(
    $attributesSnapshot,
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
);

if ($attributesJson === false) {
    throw new RuntimeException(
        'Failed to encode variant attributes',
        500
    );
}

// حفظ Snapshot داخل نفس جدول عناصر الطلب
$attributesStmt = $db->prepare(
    'UPDATE shop_order_items
     SET variant_attributes_snapshot = ?
     WHERE order_item_id = ?'
);

$attributesStmt->execute([
    $attributesJson,
    $orderItemId
]);

if ($attributesStmt->rowCount() !== 1) {
    // لو JSON فارغ أو نفس القيمة، ممكن rowCount يكون صفر.
    // لذلك نتحقق من وجود عنصر الطلب بدل اعتبار الصفر خطأ.
    $checkStmt = $db->prepare(
        'SELECT order_item_id
         FROM shop_order_items
         WHERE order_item_id = ?
         LIMIT 1'
    );

    $checkStmt->execute([$orderItemId]);

    if (!$checkStmt->fetchColumn()) {
        throw new RuntimeException(
            'Failed to save variant attributes',
            500
        );
    }
}
}

                /*
                |--------------------------------------------------------------------------
                | Add Order To Response
                |--------------------------------------------------------------------------
                */

                $createdOrders[] =
                    $this->order->find(
                        $orderId
                    );
            }

            /*
            |--------------------------------------------------------------------------
            | Clear Cart
            |--------------------------------------------------------------------------
            */

            foreach ($items as $item) {

                $this->cartItem->delete(
                    $item['cart_items_id']
                );
            }

            /*
            |--------------------------------------------------------------------------
            | Commit
            |--------------------------------------------------------------------------
            */

            $db->commit();

// Send new order notifications to the related vendors.
foreach ($createdOrders as $createdOrder) {
    try {
        $store = $this->store->find(
            (int) $createdOrder['store_id']
        );

        if (!$store) {
            continue;
        }

        $vendorId = StoreAccess::vendorFor($store);

        if ($vendorId <= 0) {
            continue;
        }

        $this->notificationService->create([
            'recipient_type' => 'VENDOR',
            'recipient_id' => $vendorId,
            'notification_type' => 'NEW_ORDER',
            'title' => 'طلب جديد',
            'message' => 'وصلك طلب جديد رقم ' .
                $createdOrder['order_code'],
            'related_type' => 'ORDER',
            'related_id' => (int) $createdOrder['order_id'],
            'event_key' => 'NEW_ORDER_VENDOR_' .
                $vendorId .
                '_ORDER_' .
                (int) $createdOrder['order_id'],
        ]);

    } catch (\Throwable $notificationError) {
        error_log(
            'NEW ORDER NOTIFICATION ERROR: ' .
            $notificationError->getMessage()
        );
    }
}

return $createdOrders;

        } catch (\Throwable $e) {

            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Customer Orders
    |--------------------------------------------------------------------------
    */

    public function listMyOrders(
        array $authUser
    ): array {

        $customerId =
            $this->currentCustomerId(
                $authUser
            );

        return $this->order
            ->where(
                'customer_id',
                '=',
                $customerId
            )
            ->orderBy(
                'created_at',
                'DESC'
            )
            ->get();
    }


/*
|--------------------------------------------------------------------------
| Customer Cancel Order
|--------------------------------------------------------------------------
*/


public function cancelCustomerOrder(
    array $authUser,
    int $orderId
): array {

    $customerId = $this->currentCustomerId($authUser);

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // Lock order first to prevent concurrent cancellation/payment updates.
        $stmt = $db->prepare(
            'SELECT *
             FROM shop_stores_orders
             WHERE order_id = ?
             LIMIT 1
             FOR UPDATE'
        );

        $stmt->execute([$orderId]);

        $order = $stmt->fetch(\PDO::FETCH_ASSOC);

        if (!$order) {
            throw new RuntimeException(
                'Order not found',
                404
            );
        }

        // Verify customer ownership.
        if ((int) $order['customer_id'] !== $customerId) {
            throw new RuntimeException(
                'You are not authorized to cancel this order',
                403
            );
        }

        $currentStatus = strtoupper(trim(
            $order['order_status'] ?? ''
        ));

        // Cancellation is allowed before shipping only.
        if (!in_array($currentStatus, [
            'PENDING',
            'CONFIRMED',
            'PROCESSING'
        ], true)) {
            throw new RuntimeException(
                "You cannot cancel an order with status: {$currentStatus}",
                422
            );
        }

        $paymentStatus = strtoupper(trim(
            $order['payment_status'] ?? ''
        ));

        if ($paymentStatus === 'PAID') {
            throw new RuntimeException(
                'This order is already paid. Please contact support for cancellation and refund.',
                422
            );
        }

        // Lock and inspect all payment attempts.
        $attemptsStmt = $db->prepare(
            'SELECT
                pt.payment_transactions_id,
                pt.gateway_name,
                pt.gateway_transaction_id,
                pt.gateway_intention_id,
                pt.transaction_reference,
                ps.payment_status_code
             FROM shop_payment_transactions pt
             INNER JOIN st_payment_statuses ps
                ON ps.payment_statuses_id = pt.payment_statuses_id
             WHERE pt.order_id = ?
             ORDER BY pt.payment_transactions_id DESC
             FOR UPDATE'
        );

        $attemptsStmt->execute([$orderId]);

        $paymentAttempts = $attemptsStmt->fetchAll(
            \PDO::FETCH_ASSOC
        );

        foreach ($paymentAttempts as $attempt) {

            $gatewayName = strtolower(trim(
                (string) ($attempt['gateway_name'] ?? '')
            ));

            if ($gatewayName !== 'paymob') {
                continue;
            }

            $hasPaymobReference =
                !empty($attempt['transaction_reference']) ||
                !empty($attempt['gateway_intention_id']) ||
                !empty($attempt['gateway_transaction_id']);

            if (!$hasPaymobReference) {
                continue;
            }

            $attemptStatus = strtoupper(trim(
                (string) ($attempt['payment_status_code'] ?? '')
            ));

            // A completed unsuccessful attempt does not block cancellation.
            if (in_array($attemptStatus, [
                'FAILED',
                'CANCELLED',
                'DECLINED'
            ], true)) {
                continue;
            }

            // PAID or any non-terminal Paymob attempt blocks cancellation.
            throw new RuntimeException(
                'This order has a Paymob payment attempt that is not finalized. Please wait for the payment result before cancelling.',
                409
            );
        }

        // Get order items.
        $orderItems = $this->orderItem
            ->where('order_id', '=', $orderId)
            ->get();

        // Restore stock.
        foreach ($orderItems as $item) {

            $productId = (int) $item['product_id'];
            $quantity = (float) $item['quantity'];

            $variantId = !empty($item['variant_id'])
                ? (int) $item['variant_id']
                : null;

            if ($quantity <= 0) {
                throw new RuntimeException(
                    'Invalid order item quantity',
                    500
                );
            }

            if ($variantId !== null) {

                $stmt = $db->prepare(
                    'UPDATE shop_product_variants
                     SET stock_quantity = stock_quantity + ?
                     WHERE variant_id = ?
                       AND product_id = ?'
                );

                $stmt->execute([
                    $quantity,
                    $variantId,
                    $productId
                ]);

            } else {

                $stmt = $db->prepare(
                    'UPDATE shop_vendors_products
                     SET stock_quantity = stock_quantity + ?
                     WHERE product_id = ?'
                );

                $stmt->execute([
                    $quantity,
                    $productId
                ]);
            }

            if ($stmt->rowCount() !== 1) {
                throw new RuntimeException(
                    "Failed to restore stock for product ID: {$productId}",
                    500
                );
            }
        }

        // Cancel order.
        $this->order->update(
            $orderId,
            [
                'order_status' => 'CANCELLED'
            ]
        );

        $db->commit();

        return $this->order->find($orderId);

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}



    /*
    |--------------------------------------------------------------------------
    | Show Order
    |--------------------------------------------------------------------------
    */

    public function showOrder(
        array $authUser,
        int $orderId
    ): array {

        $order =
            $this->order->find(
                $orderId
            );

        if (!$order) {
            throw new RuntimeException(
                'Order not found',
                404
            );
        }

        $accountType =
            $authUser['account_type']
            ?? null;

        /*
        |--------------------------------------------------------------------------
        | Customer
        |--------------------------------------------------------------------------
        */

        if ($accountType === 'customer') {

            $customerId =
                $this->currentCustomerId(
                    $authUser
                );

            if (
                (int) $order['customer_id']
                !==
                $customerId
            ) {
                throw new RuntimeException(
                    'You are not authorized to view this order',
                    403
                );
            }

        /*
        |--------------------------------------------------------------------------
        | Vendor
        |--------------------------------------------------------------------------
        */

        } elseif ($accountType === 'vendor') {

            $vendorId =
                $this->currentVendorId(
                    $authUser
                );

            $store =
                $this->store->find(
                    (int) $order['store_id']
                );

            if (
                !StoreAccess::managesOrder($store, $order, $vendorId)
            ) {
                throw new RuntimeException(
                    'You are not authorized to view this order',
                    403
                );
            }

        } else {

            throw new RuntimeException(
                'Not authorized',
                403
            );
        }

        /*
|--------------------------------------------------------------------------
| Customer Details
|--------------------------------------------------------------------------
*/

$customer = $this->customer->find(
    (int) $order['customer_id']
);

$order['customer'] = $customer
    ? [
        'cus_id' => $customer['cus_id'],
        'first_name' => $customer['first_name'],
        'last_name' => $customer['last_name'],
        'email' => $customer['email'],
        'phone' => $customer['phone'],
    ]
    : null;

/*
|--------------------------------------------------------------------------
| Shipping Address
|--------------------------------------------------------------------------
*/



$address = $this->customerAddress->find(
    (int) $order['cus_address_id']
);

if (
    $address &&
    (int) $address['cus_id'] === (int) $order['customer_id']
) {
    $order['shipping_address'] = [
        'address_id' => $address['address_id'],
        'address_name' => $address['address_name'],
        'full_address' => $address['full_address'],
        'gov_id' => $address['gov_id'],
        'city_id' => $address['city_id'],
        'zip_code' => $address['zip_code'],
    ];
} else {
    $order['shipping_address'] = null;
}

/*
|--------------------------------------------------------------------------
| Payment Method Details
|--------------------------------------------------------------------------
*/

$paymentMethod = $this->paymentMethod->find(
    (int) $order['payment_method_id']
);

$order['payment_method'] = $paymentMethod
    ? [
        'payment_method_id' => $paymentMethod['payment_method_id'],
        'payment_name_AR' => $paymentMethod['payment_name_AR'],
        'payment_name_EN' => $paymentMethod['payment_name_EN'],
        'payment_code' => $paymentMethod['payment_code'],
    ]
    : null;

/*
|--------------------------------------------------------------------------
| Order Items
|--------------------------------------------------------------------------
*/

$orderItems = $this->orderItem
    ->where(
        'order_id',
        '=',
        $orderId
    )
    ->get();

foreach ($orderItems as &$orderItem) {

    // جلب بيانات المنتج والصورة والمجسم
    $product = $this->product->find(
        (int) $orderItem['product_id']
    );

    $orderItem['image'] = $product['image'] ?? null;
    $orderItem['model_url'] = $product['model_url'] ?? null;

    // قراءة خصائص الـ Variant المحفوظة وقت الشراء
    $attributes = $orderItem['variant_attributes_snapshot'] ?? null;

    if (is_string($attributes) && $attributes !== '') {
        $decodedAttributes = json_decode($attributes, true);

        $orderItem['attributes'] = is_array($decodedAttributes)
            ? $decodedAttributes
            : [];
    } elseif (is_array($attributes)) {
        $orderItem['attributes'] = $attributes;
    } else {
        $orderItem['attributes'] = [];
    }

    unset($orderItem['variant_attributes_snapshot']);
}

unset($orderItem);

$order['items'] = $orderItems;

return $order;
    
        }

    /*
    |--------------------------------------------------------------------------
    | Store Orders
    |--------------------------------------------------------------------------
    */

    public function listStoreOrders(
        array $authUser,
        int $storeId
    ): array {

        $vendorId =
            $this->currentVendorId(
                $authUser
            );

        $store =
            $this->store->find(
                $storeId
            );

        if (!$store) {
            throw new RuntimeException(
                'Store not found',
                404
            );
        }

        if (!StoreAccess::manages($store, $vendorId)) {
            throw new RuntimeException(
                'You are not authorized to view this store orders',
                403
            );
        }

        $orders = $this->order
            ->where(
                'store_id',
                '=',
                $storeId
            )
            ->orderBy(
                'created_at',
                'DESC'
            )
            ->get();

        if (StoreAccess::owns($store, $vendorId)) {
            return $orders;
        }

        $since = StoreAccess::leaseStart($storeId, $vendorId);

        return array_values(array_filter(
            $orders,
            fn (array $order) => $order['created_at'] >= $since
        ));
    }

    /*
|--------------------------------------------------------------------------
| Vendor Set Order Shipping
|--------------------------------------------------------------------------
*/

public function updateOrderShipping(
    array $authUser,
    int $orderId,
    float $shippingAmount
): array {

    $vendorId = $this->currentVendorId($authUser);

    // Validate shipping amount
    if (
        !is_finite($shippingAmount) ||
        $shippingAmount < 0 ||
        $shippingAmount > 1000000
    ) {
        throw new RuntimeException(
            'Invalid shipping amount',
            422
        );
    }

    $shippingAmount = round($shippingAmount, 2);

    $db = Database::connection();

    try {

        $db->beginTransaction();

        // Lock order while updating its financial data
        $stmt = $db->prepare(
            'SELECT *
             FROM shop_stores_orders
             WHERE order_id = ?
             LIMIT 1
             FOR UPDATE'
        );

        

        $stmt->execute([$orderId]);

        $order = $stmt->fetch(\PDO::FETCH_ASSOC);

        

        if (!$order) {
            throw new RuntimeException(
                'Order not found',
                404
            );
        }

        
        // Verify that this order belongs to the vendor
        $store = $this->store->find(
            (int) $order['store_id']
        );

        if (
            !StoreAccess::managesOrder($store, $order, $vendorId)
        ) {
            throw new RuntimeException(
                'You are not authorized to update this order shipping',
                403
            );
        }
        // Lock all payment attempts for this order.
$attemptsStmt = $db->prepare(
    'SELECT
        payment_transactions_id,
        gateway_name,
        gateway_transaction_id,
        gateway_intention_id,
        transaction_reference
     FROM shop_payment_transactions
     WHERE order_id = ?
     ORDER BY payment_transactions_id DESC
     FOR UPDATE'
);

$attemptsStmt->execute([$orderId]);
$paymentAttempts = $attemptsStmt->fetchAll(\PDO::FETCH_ASSOC);

// Prevent shipping changes after any Paymob attempt has started.
foreach ($paymentAttempts as $attempt) {
    $gatewayName = strtolower(
        trim((string) ($attempt['gateway_name'] ?? ''))
    );

    $hasPaymobReference =
        !empty($attempt['transaction_reference']) ||
        !empty($attempt['gateway_intention_id']) ||
        !empty($attempt['gateway_transaction_id']);

    if ($gatewayName === 'paymob' && $hasPaymobReference) {
        throw new RuntimeException(
            'Shipping cannot be changed after a Paymob payment attempt has started.',
            409
        );
    }
}

if (empty($paymentAttempts)) {
    throw new RuntimeException(
        'No payment attempt found for this order.',
        500
    );
}

 $currentPaymentAttemptId =
    (int) $paymentAttempts[0]['payment_transactions_id'];


        // Shipping can only be changed before processing
        $currentStatus = strtoupper(
            trim($order['order_status'] ?? '')
        );

        if (!in_array(
            $currentStatus,
            ['PENDING', 'CONFIRMED'],
            true
        )) {
            throw new RuntimeException(
                'Shipping can only be updated while the order is pending or confirmed',
                422
            );
        }

        // Do not modify an already paid order
        if (
            strtoupper(trim($order['payment_status'] ?? ''))
            !== 'UNPAID'
        ) {
            throw new RuntimeException(
                'Shipping cannot be changed for an already paid order',
                422
            );
        }

        // Recalculate tax on discounted subtotal
        $subtotal = round(
            (float) $order['subtotal'],
            2
        );

        $discountAmount = round(
            (float) ($order['discount_amount'] ?? 0),
            2
        );

        $taxableAmount = max(
            0,
            $subtotal - $discountAmount
        );

        $taxAmount = round(
            $taxableAmount * self::TAX_RATE,
            2
        );

        $totalAmount = round(
            $subtotal
            - $discountAmount
            + $taxAmount
            + $shippingAmount,
            2
        );

        // Update order financial values
        $updateOrder = $db->prepare(
            'UPDATE shop_stores_orders
             SET shipping_amount = ?,
                 tax_amount = ?,
                 total_amount = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE order_id = ?'
        );

        $updateOrder->execute([
            $shippingAmount,
            $taxAmount,
            $totalAmount,
            $orderId
        ]);

        // Keep payment transaction amount synchronized
        // Update only the latest payment attempt.
$updatePayment = $db->prepare(
    'UPDATE shop_payment_transactions
     SET total = ?
     WHERE payment_transactions_id = ?
       AND order_id = ?'
);

$updatePayment->execute([
    $totalAmount,
    $currentPaymentAttemptId,
    $orderId
]);

        $db->commit();

        $updatedOrder = $this->order->find($orderId);

        return $updatedOrder;

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

    /*
    |--------------------------------------------------------------------------
    | Update Order Status
    |--------------------------------------------------------------------------
    */

    public function updateOrderStatus(
        array $authUser,
        int $orderId,
        string $status
    ): array {

        /*
        |--------------------------------------------------------------------------
        | Current Vendor
        |--------------------------------------------------------------------------
        */

        $vendorId =
            $this->currentVendorId(
                $authUser
            );

        /*
        |--------------------------------------------------------------------------
        | Normalize New Status
        |--------------------------------------------------------------------------
        */

        $status =
            strtoupper(
                trim($status)
            );

        /*
        |--------------------------------------------------------------------------
        | Validate Status
        |--------------------------------------------------------------------------
        */

        if (
            !in_array(
                $status,
                self::ALLOWED_STATUSES,
                true
            )
        ) {
            throw new RuntimeException(
                'Invalid order status. Allowed: ' .
                implode(
                    ', ',
                    self::ALLOWED_STATUSES
                ),
                422
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Get Order
        |--------------------------------------------------------------------------
        */

        $order =
            $this->order->find(
                $orderId
            );

        if (!$order) {
            throw new RuntimeException(
                'Order not found',
                404
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Current Status
        |--------------------------------------------------------------------------
        */

        $currentStatus =
            strtoupper(
                trim(
                    $order['order_status']
                    ?? ''
                )
            );

        /*
        |--------------------------------------------------------------------------
        | Same Status
        |--------------------------------------------------------------------------
        */

        if ($currentStatus === $status) {
            throw new RuntimeException(
                'Order already has this status',
                422
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Validate Transition
        |--------------------------------------------------------------------------
        */

        $allowedNextStatuses =
            self::STATUS_TRANSITIONS[
                $currentStatus
            ] ?? [];

        if (
            !in_array(
                $status,
                $allowedNextStatuses,
                true
            )
        ) {
            throw new RuntimeException(
                "Cannot change order status from {$currentStatus} to {$status}",
                422
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Verify Store Ownership
        |--------------------------------------------------------------------------
        */

        $store =
            $this->store->find(
                (int) $order['store_id']
            );

        if (
            !StoreAccess::managesOrder($store, $order, $vendorId)
        ) {
            throw new RuntimeException(
                'You are not authorized to update this order',
                403
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Cancellation
        |--------------------------------------------------------------------------
        |
        | Return Stock
        |
        */
if (
    $status === 'CANCELLED' &&
    $currentStatus !== 'CANCELLED'
) {
    $db = Database::connection();

    $orderItems = $this->orderItem
        ->where('order_id', '=', $orderId)
        ->get();

    foreach ($orderItems as $orderItem) {
        $productId = (int) $orderItem['product_id'];
        $quantity = (float) $orderItem['quantity'];

        $variantId = !empty($orderItem['variant_id'])
            ? (int) $orderItem['variant_id']
            : null;

        if ($variantId !== null) {
            $stmt = $db->prepare(
                'UPDATE shop_product_variants
                 SET stock_quantity = stock_quantity + ?
                 WHERE variant_id = ?
                   AND product_id = ?'
            );

            $stmt->execute([
                $quantity,
                $variantId,
                $productId
            ]);

            if ($stmt->rowCount() !== 1) {
                throw new RuntimeException(
                    "Failed to restore variant stock: {$variantId}",
                    500
                );
            }
        } else {
            $stmt = $db->prepare(
                'UPDATE shop_vendors_products
                 SET stock_quantity = stock_quantity + ?
                 WHERE product_id = ?'
            );

            $stmt->execute([
                $quantity,
                $productId
            ]);

            if ($stmt->rowCount() !== 1) {
                throw new RuntimeException(
                    "Failed to restore product stock: {$productId}",
                    500
                );
            }
        }
    }
}

        /*
        |--------------------------------------------------------------------------
        | Update Order Status
        |--------------------------------------------------------------------------
        */

        $this->order->update(
            $orderId,
            [
                'order_status' =>
                    $status
            ]
        );

        // Send order status notification to customer.
try {
    $statusMessages = [
        'CONFIRMED' => 'تم تأكيد طلبك',
        'PROCESSING' => 'جاري تجهيز طلبك',
        'SHIPPED' => 'تم شحن طلبك',
        'DELIVERED' => 'تم تسليم طلبك',
        'CANCELLED' => 'تم إلغاء طلبك',
    ];

    $statusMessage = $statusMessages[$status] ?? null;

    if ($statusMessage && !empty($order['customer_id'])) {
        $this->notificationService->create([
            'recipient_type' => 'CUSTOMER',
            'recipient_id' => (int) $order['customer_id'],
            'notification_type' => 'ORDER_STATUS_UPDATED',
            'title' => 'تحديث حالة الطلب',
            'message' => $statusMessage . ' رقم ' . $order['order_code'],
            'related_type' => 'ORDER',
            'related_id' => $orderId,
            'event_key' => 'ORDER_STATUS_CUSTOMER_' .
                $orderId . '_' . $status,
        ]);
    }

} catch (\Throwable $notificationError) {
    error_log(
        'CUSTOMER ORDER NOTIFICATION ERROR: ' .
        $notificationError->getMessage()
    );
}

        /*
        |--------------------------------------------------------------------------
        | Game Reward (XP / Coins / Achievements)
        |--------------------------------------------------------------------------
        |
        | لازم يحصل بعد تحديث حالة الأوردر في الداتا بيز مباشرة، عشان
        | فحص الإنجازات جوه GameService يشوف الأوردر بحالته الجديدة
        | (Delivered) وقت ما بيحسب عدد الأوردرات المستلمة
        |
        */

        if (
            $status === 'DELIVERED' &&
            $currentStatus !== 'DELIVERED' &&
            !empty($order['customer_id'])
        ) {

            $this->gameService->rewardOrderDelivered(
                (int) $order['customer_id'],
                $orderId
            );
        }

        /*
        |--------------------------------------------------------------------------
        | Return Updated Order
        |--------------------------------------------------------------------------
        */

        return $this->order->find(
            $orderId
        );
    }
}