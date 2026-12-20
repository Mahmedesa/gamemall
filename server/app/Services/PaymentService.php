<?php

namespace App\Services;

use App\Models\VendorStoreRentPayment;

use App\Services\PaymobService;
use App\Core\Database;
use App\Models\PaymentMethod;
use App\Models\PaymentStatus;
use App\Models\PaymentTransaction;
use App\Models\Order;
use App\Models\Customer;
use App\Models\Currency;
use App\Models\Store;
use App\Models\VendorStoreRentPaymentAttempt;
use RuntimeException;

class PaymentService
{
    private PaymentMethod $paymentMethod;
    private PaymentStatus $paymentStatus;
    private PaymentTransaction $paymentTransaction;
    private Order $order;
    private Customer $customer;
    private Currency $currency;
    private Store $store;
    private ?PaymobService $paymob = null;
    private ?RentalService $rentalService = null;

    public function __construct()
    {
        $this->paymentMethod = new PaymentMethod();
        $this->paymentStatus = new PaymentStatus();
        $this->paymentTransaction = new PaymentTransaction();
        $this->order = new Order();
        $this->customer = new Customer();
        $this->currency = new Currency();
        $this->store = new Store();
    }

    /**
     * تهيئة PaymobService بس وقت الحاجة الفعلية ليها (lazy)،
     * عشان باقي دوال الكلاس (زي عرض طرق الدفع) متفشلش لو إعدادات
     * Paymob مش مظبوطة في الـ .env
     */
    private function paymob(): PaymobService
    {
        if ($this->paymob === null) {
            $this->paymob = new PaymobService();
        }

        return $this->paymob;
    }

    private function rentalService(): RentalService
{
    if ($this->rentalService === null) {
        $this->rentalService = new RentalService();
    }

    return $this->rentalService;
}

    /**
     * Get active payment methods
     *
     * Master Data
     */
    public function getActiveMethods(): array
    {
        return $this->paymentMethod
            ->where(
                'is_active',
                '=',
                1
            )
            ->orderBy(
                'payment_method_id',
                'ASC'
            )
            ->get();
    }

    /**
     * Get payment for customer order
     */
    public function getOrderPayment(
        array $authUser,
        int $orderId
    ): ?array {

        $customerId =
            $this->currentCustomerId(
                $authUser
            );

        /*
         * Get Order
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
         * Ownership
         */
        if (
            (int) $order['customer_id']
            !==
            $customerId
        ) {

            throw new RuntimeException(
                'You are not authorized to view this payment',
                403
            );
        }

        /*
         * Get Payment Transaction
         */
        return $this->paymentTransaction
            ->where(
                'order_id',
                '=',
                $orderId
            )
            ->orderBy(
                'payment_transactions_id',
                'DESC'
            )
            ->first();
    }

    /**
     * Get payment status
     */
    public function getPaymentStatus(
        array $authUser,
        int $orderId
    ): array {

        $payment =
            $this->getOrderPayment(
                $authUser,
                $orderId
            );

        if (!$payment) {

            throw new RuntimeException(
                'Payment transaction not found',
                404
            );
        }

        $status =
            $this->paymentStatus
                ->find(
                    $payment[
                        'payment_statuses_id'
                    ]
                );

        if (!$status) {

            throw new RuntimeException(
                'Payment status not found',
                404
            );
        }

        return [
            'payment' => $payment,
            'status' => $status
        ];
    }

    /**
     * Change payment status
     *
     * This will be used later by:
     *
     * - Cash on Delivery
     * - Online Payment Gateway
     * - Payment Callback
     * - Refund
     */
    public function updatePaymentStatus(
        array $authUser,
        int $orderId,
        string $statusCode
    ): array {

        $customerId =
            $this->currentCustomerId(
                $authUser
            );

        /*
         * Get Order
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
         * Check ownership
         */
        if (
            (int) $order['customer_id']
            !==
            $customerId
        ) {

            throw new RuntimeException(
                'You are not authorized to update this payment',
                403
            );
        }

        /*
         * Normalize status
         */
        $statusCode =
            strtoupper(
                trim($statusCode)
            );

        /*
         * Get Status
         */
        $status =
            $this->paymentStatus
                ->where(
                    'payment_status_code',
                    '=',
                    $statusCode
                )
                ->where(
                    'is_active',
                    '=',
                    1
                )
                ->first();

        if (!$status) {

            throw new RuntimeException(
                'Invalid or inactive payment status',
                422
            );
        }

        $protectedStatuses = [
            'PAID',
            'FAILED',
            'REFUNDED',
            'CANCELLED',
        ];

        if (in_array($statusCode, $protectedStatuses, true)) {
            throw new RuntimeException(
                'This payment status cannot be changed manually',
                403
            );
        }

        /*
         * Get existing transaction
         */
        $payment =
            $this->paymentTransaction
                ->where(
                    'order_id',
                    '=',
                    $orderId
                )
                ->orderBy(
                    'payment_transactions_id',
                    'DESC'
                )
                ->first();

        if (!$payment) {

            throw new RuntimeException(
                'Payment transaction not found',
                404
            );
        }

        /*
         * Update payment transaction
         */
        $updated =
            $this->paymentTransaction->update(
                $payment[
                    'payment_transactions_id'
                ],
                [
                    'payment_statuses_id' =>
                        $status[
                            'payment_statuses_id'
                        ]
                ]
            );

        if (!$updated) {

            throw new RuntimeException(
                'Failed to update payment status',
                500
            );
        }

        /*
         * Update order payment status
         *
         * Current DB contains payment_status
         * in shop_stores_orders.
         */
        $this->order->update(
            $orderId,
            [
                'payment_status' =>
                    $statusCode
            ]
        );

        /*
         * Return updated payment
         */
        return $this->paymentTransaction
            ->find(
                $payment[
                    'payment_transactions_id'
                ]
            ) ?? [];
    }

    /**
     * Change payment method
     *
     * Can be used before payment is completed.
     */
    public function changePaymentMethod(
        array $authUser,
        int $orderId,
        int $paymentMethodId
    ): array {

        $customerId =
            $this->currentCustomerId(
                $authUser
            );

        /*
         * Get Order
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
         * Ownership
         */
        if (
            (int) $order['customer_id']
            !==
            $customerId
        ) {

            throw new RuntimeException(
                'You are not authorized to change this payment method',
                403
            );
        }

        // Do not change payment method after the order is paid.
if (
    strtoupper(trim((string) ($order['payment_status'] ?? '')))
    === 'PAID'
) {
    throw new RuntimeException(
        'Payment method cannot be changed after payment is completed',
        422
    );
}

// Do not modify a transaction that has already started
// a gateway payment attempt.
$attempts = $this->paymentTransaction
    ->where('order_id', '=', $orderId)
    ->get();

foreach ($attempts as $attempt) {
    if (
        strtolower(trim((string) ($attempt['gateway_name'] ?? ''))) === 'paymob'
        && (
            !empty($attempt['transaction_reference'])
            || !empty($attempt['gateway_transaction_id'])
        )
    ) {
        throw new RuntimeException(
            'Payment method cannot be changed after a Paymob attempt has started',
            422
        );
    }
}

        /*
         * Payment Method must be active
         */
        $method =
            $this->paymentMethod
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

        if (!$method) {

            throw new RuntimeException(
                'Payment method not found or inactive',
                422
            );
        }

        /*
         * Get payment transaction
         */
        $payment =
            $this->paymentTransaction
                ->where(
                    'order_id',
                    '=',
                    $orderId
                )
                ->orderBy(
                    'payment_transactions_id',
                    'DESC'
                )
                ->first();

        if (!$payment) {

            throw new RuntimeException(
                'Payment transaction not found',
                404
            );
        }

        /*
         * Don't allow changing method
         * after payment is completed.
         */
        $paidStatus =
            $this->paymentStatus
                ->where(
                    'payment_status_code',
                    '=',
                    'PAID'
                )
                ->first();

        if (
            $paidStatus &&
            (int) $payment[
                'payment_statuses_id'
            ]
            ===
            (int) $paidStatus[
                'payment_statuses_id'
            ]
        ) {

            throw new RuntimeException(
                'Payment method cannot be changed after payment is completed',
                422
            );
        }

        /*
         * Database transaction
         */
        $db =
            Database::connection();

        try {

            $db->beginTransaction();

            /*
             * Update payment transaction
             */
            $this->paymentTransaction->update(
                $payment[
                    'payment_transactions_id'
                ],
                [
                    'payment_method_id' =>
                        $paymentMethodId
                ]
            );

            /*
             * Update Order
             */
            $this->order->update(
                $orderId,
                [
                    'payment_method_id' =>
                        $paymentMethodId
                ]
            );

            $db->commit();

        } catch (\Throwable $e) {

            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }

        return $this->paymentTransaction
            ->find(
                $payment[
                    'payment_transactions_id'
                ]
            ) ?? [];
    }

    /**
     * Start Paymob payment for an existing order
     */
    public function startPaymobPayment(
        array $authUser,
        int $orderId
    ): array {

        $customerId = $this->currentCustomerId($authUser);

        /*
        * Get Order
        */
        $order = $this->order->find($orderId);

        if (!$order) {
            throw new RuntimeException(
                'Order not found',
                404
            );
        }

        /*
        * Check ownership
        */
        if ((int) $order['customer_id'] !== $customerId) {
            throw new RuntimeException(
                'You are not authorized to pay for this order',
                403
            );
        }

        /*
        * Get Customer
        */
        $customer = $this->customer->find($customerId);

        if (!$customer) {
            throw new RuntimeException(
                'Customer not found',
                404
            );
        }

        /*
        * Customer email is required by Paymob
        */
        $email = trim((string) ($customer['email'] ?? ''));

        if ($email === '') {
            throw new RuntimeException(
                'Customer email is required before starting payment',
                422
            );
        }

        /*
        * Get latest payment transaction
        */
        $payment = $this->paymentTransaction
            ->where(
                'order_id',
                '=',
                $orderId
            )
            ->orderBy(
                'payment_transactions_id',
                'DESC'
            )
            ->first();

        if (!$payment) {
            throw new RuntimeException(
                'Payment transaction not found',
                404
            );
        }
        // Reject payment if the order is already paid or cancelled.
$orderPaymentStatus = strtoupper(
    trim((string) ($order['payment_status'] ?? ''))
);

$orderStatus = strtoupper(
    trim((string) ($order['order_status'] ?? ''))
);

if ($orderPaymentStatus === 'PAID') {
    throw new RuntimeException(
        'This order has already been paid',
        422
    );
}

if ($orderStatus === 'CANCELLED') {
    throw new RuntimeException(
        'Cannot pay for a cancelled order',
        422
    );
}

// Check all previous attempts to prevent duplicate payment.
$attempts = $this->paymentTransaction
    ->where('order_id', '=', $orderId)
    ->orderBy('payment_transactions_id', 'DESC')
    ->get();

foreach ($attempts as $attempt) {
    $attemptStatus = $this->paymentStatus->find(
        (int) $attempt['payment_statuses_id']
    );

    if (
        $attemptStatus &&
        strtoupper(trim($attemptStatus['payment_status_code'])) === 'PAID'
    ) {
        throw new RuntimeException(
            'This order already has a successful payment attempt',
            422
        );
    }
}

// Check the latest attempt status.
$latestStatus = $this->paymentStatus->find(
    (int) $payment['payment_statuses_id']
);

if (!$latestStatus) {
    throw new RuntimeException(
        'Payment status not found',
        404
    );
}

$latestStatusCode = strtoupper(
    trim($latestStatus['payment_status_code'])
);

// A Paymob attempt that has started and is not FAILED
// must not be started again.
$hasPaymobReference =
    strtolower(trim((string) ($payment['gateway_name'] ?? ''))) === 'paymob'
    && (
        !empty($payment['transaction_reference'])
        || !empty($payment['gateway_transaction_id'])
    );

if ($hasPaymobReference && $latestStatusCode !== 'FAILED') {
    throw new RuntimeException(
        'A Paymob payment attempt is already in progress',
        409
    );
}

// If the previous attempt failed, create a NEW transaction.
// Never reuse or overwrite the failed attempt.
if ($latestStatusCode === 'FAILED') {
    $unpaidStatus = $this->getPaymentStatusByCode('UNPAID');

    $newPaymentId = $this->paymentTransaction->createAndGetId([
        'order_id' => $orderId,
        'payment_method_id' => (int) $payment['payment_method_id'],
        'payment_statuses_id' => (int) $unpaidStatus['payment_statuses_id'],
        'total' => $payment['total'],
        'currency_type_id' => $payment['currency_type_id'],
    ]);

    if (!$newPaymentId) {
        throw new RuntimeException(
            'Failed to create a new payment attempt',
            500
        );
    }

    $payment = $this->paymentTransaction->find(
        (int) $newPaymentId
    );

    if (!$payment) {
        throw new RuntimeException(
            'New payment attempt could not be retrieved',
            500
        );
    }
}

        $paymentMethod = $this->paymentMethod
    ->where(
        'payment_method_id',
        '=',
        (int) ($payment['payment_method_id'] ?? 0)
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

$paymentCode = strtolower(
    trim(
        (string) ($paymentMethod['payment_code'] ?? '')
    )
);

if ($paymentCode !== 'paymob_card') {
    throw new RuntimeException(
        'This payment method is not configured for Paymob card payments',
        422
    );
}

        /*
        * Get currency
        */
        $currencyId = (int) (
            $payment['currency_type_id'] ?? 0
        );

        if ($currencyId <= 0) {
            throw new RuntimeException(
                'Payment currency is not configured',
                422
            );
        }

        $currency = $this->currency->find($currencyId);

        if (!$currency) {
            throw new RuntimeException(
                'Payment currency not found',
                422
            );
        }

        /*
        * Paymob expects the currency code
        */
        $currencyCode = strtoupper(
            trim(
                (string) (
                    $currency['currency_abbre']
                    ?? $currency['currency_abbrev']
                    ?? ''
                )
            )
        );

        if ($currencyCode === '') {
            throw new RuntimeException(
                'Currency code is not configured',
                422
            );
        }

        /*
        * Get payment amount
        */
        $total = (float) (
            $payment['total']
            ?? $order['total_amount']
            ?? 0
        );

        if ($total <= 0) {
            throw new RuntimeException(
                'Invalid payment amount',
                422
            );
        }

        /*
        * Paymob amount is sent in the smallest currency unit.
        *
        * Example:
        * 100.00 EGP => 10000
        */
        $amountCents = (int) round(
            $total * 100
        );

        /*
        * Customer information
        */
        $firstName = trim(
            (string) ($customer['first_name'] ?? '')
        );

        $lastName = trim(
            (string) ($customer['last_name'] ?? '')
        );

        $phone = trim(
            (string) ($customer['phone'] ?? '')
        );

        /*
        * Create Paymob Payment Intention
        */
        $intention = $this->paymob()->createIntention(
            $amountCents,
            $currencyCode,
            (string) $order['order_code'],
            $email,
            $firstName,
            $lastName,
            $phone
        );

        /*
        * Paymob returns client_secret for Unified Checkout
        */
        $clientSecret = trim(
            (string) (
                $intention['client_secret']
                ?? ''
            )
        );

        if ($clientSecret === '') {
            throw new RuntimeException(
                'Paymob did not return a client secret',
                502
            );
        }

        /*
        * Paymob intention information
        */
       $intentionOrderId = trim(
    (string) ($intention['intention_order_id'] ?? '')
);

$intentionId = trim(
    (string) ($intention['id'] ?? '')
);

if ($intentionOrderId === '' || $intentionId === '') {
    throw new RuntimeException(
        'Paymob did not return valid intention identifiers',
        502
    );
}
        /*
        * Save Paymob reference on our transaction
        */
        $transactionUpdate = [
    'gateway_name' => 'paymob',
    'gateway_intention_id' => $intentionId,
    'transaction_reference' => $intentionOrderId,
];

$updated = $this->paymentTransaction->update(
    $payment['payment_transactions_id'],
    $transactionUpdate
);

if (!$updated) {
    throw new RuntimeException(
        'Failed to save Paymob intention references',
        500
    );
}

        /*
        * Create Unified Checkout URL
        */
        $checkoutUrl = $this->paymob()->getCheckoutUrl(
            $clientSecret
        );

        return [
            'order_id' => (int) $order['order_id'],
            'order_code' => $order['order_code'],

            'payment_transaction_id' =>
                (int) $payment['payment_transactions_id'],

            'amount' => round($total, 2),
            'currency' => $currencyCode,

            'gateway' => 'paymob',

            'intention_id' => $intentionId,
            'intention_order_id' => $intentionOrderId,

            'checkout_url' => $checkoutUrl
        ];
    }



/**
 * Confirm Cash on Delivery payment.
 * Vendor only, after order delivery.
 */
public function confirmCashPayment(
    array $authUser,
    int $orderId
): array {

    // Verify vendor account
    if (($authUser['account_type'] ?? null) !== 'vendor') {
        throw new RuntimeException(
            'Only vendor accounts can confirm cash payments',
            403
        );
    }

    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0) {
        throw new RuntimeException(
            'Vendor account is not linked to a company',
            403
        );
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // Lock order to prevent duplicate confirmation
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

        // Verify store ownership
$store = $this->store->find(
    (int) $order['store_id']
);
        if (
            !$store ||
            (int) $store['Vendors_com_id'] !== $vendorId
        ) {
            throw new RuntimeException(
                'You are not authorized to confirm this payment',
                403
            );
        }

        // Cash can only be confirmed after delivery
        if (strtoupper(trim($order['order_status'] ?? '')) !== 'DELIVERED') {
            throw new RuntimeException(
                'Cash payment can only be confirmed after order delivery',
                422
            );
        }

        if (
    strtoupper(trim((string) ($order['payment_status'] ?? '')))
    !== 'UNPAID'
) {
    throw new RuntimeException(
        'Order payment status is not UNPAID',
        422
    );
}

        // Lock latest payment transaction
        $stmt = $db->prepare(
            'SELECT *
             FROM shop_payment_transactions
             WHERE order_id = ?
             ORDER BY payment_transactions_id DESC
             LIMIT 1
             FOR UPDATE'
        );

        $stmt->execute([$orderId]);
        $payment = $stmt->fetch(\PDO::FETCH_ASSOC);

        if (!$payment) {
            throw new RuntimeException(
                'Payment transaction not found',
                404
            );
        }

        // Verify payment method
        $method = $this->paymentMethod->find(
            (int) $payment['payment_method_id']
        );

        if (
            !$method ||
            strtolower(trim($method['payment_code'] ?? '')) !== 'cash'
        ) {
            throw new RuntimeException(
                'This order does not use Cash on Delivery',
                422
            );
        }

        // Make sure order and transaction use the same method
        if (
            (int) $order['payment_method_id'] !==
            (int) $payment['payment_method_id']
        ) {
            throw new RuntimeException(
                'Order and payment method do not match',
                422
            );
        }

        // Verify current payment status
        $currentPaymentStatus = $this->paymentStatus->find(
            (int) $payment['payment_statuses_id']
        );

        if (!$currentPaymentStatus) {
            throw new RuntimeException(
                'Payment status not found',
                404
            );
        }

        if (
            strtoupper(trim($currentPaymentStatus['payment_status_code'])) !== 'UNPAID'
        ) {
            throw new RuntimeException(
                'Payment is not in UNPAID status',
                422
            );
        }

        // Get PAID status
        $paidStatus = $this->paymentStatus
            ->where('payment_status_code', '=', 'PAID')
            ->where('is_active', '=', 1)
            ->first();

        if (!$paidStatus) {
            throw new RuntimeException(
                'PAID payment status is not configured',
                500
            );
        }

        // Update payment transaction
        $updated = $this->paymentTransaction->update(
            (int) $payment['payment_transactions_id'],
            [
                'payment_statuses_id' =>
                    (int) $paidStatus['payment_statuses_id']
            ]
        );

        if (!$updated) {
            throw new RuntimeException(
                'Failed to confirm payment transaction',
                500
            );
        }

        // Update order payment status
        $orderUpdated = $this->order->update(
            $orderId,
            [
                'payment_status' => 'PAID'
            ]
        );

        if (!$orderUpdated) {
            throw new RuntimeException(
                'Failed to update order payment status',
                500
            );
        }

        $db->commit();

        return [
            'order_id' => $orderId,
            'order_status' => $order['order_status'],
            'payment_status' => 'PAID',
            'payment_method' => 'cash',
            'payment_transaction_id' =>
                (int) $payment['payment_transactions_id']
        ];

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}
    /**
     * Get current customer ID
     */
    private function currentCustomerId(
        array $authUser
    ): int {

        /*
         * Direct customer_id
         */
        $customerId =
            $authUser['customer_id']
            ??
            $authUser['customer']['customer_id']
            ??
            null;

        if (
            $customerId === null ||
            filter_var(
                $customerId,
                FILTER_VALIDATE_INT
            ) === false
        ) {

            throw new RuntimeException(
                'Customer authentication is required',
                401
            );
        }

        return (int) $customerId;
    }

    /**
     * جلب حالة دفع بكودها (زي PAID أو FAILED) من جدول الحالات
     */
    private function getPaymentStatusByCode(string $code): array
    {
        $status = $this->paymentStatus
            ->where('payment_status_code', '=', $code)
            ->where('is_active', '=', 1)
            ->first();

        if (!$status) {
            throw new RuntimeException(
                "{$code} payment status is not configured",
                500
            );
        }

        return $status;
    }


    

private function paymobBool($value): bool
{
    if (is_bool($value)) {
        return $value;
    }

    if (is_int($value) || is_float($value)) {
        if ($value === 1 || $value === 1.0) {
            return true;
        }

        if ($value === 0 || $value === 0.0) {
            return false;
        }
    }

    if (is_string($value)) {
        $normalized = strtolower(trim($value));

        if (in_array($normalized, ['1', 'true', 'yes'], true)) {
            return true;
        }

        if (in_array($normalized, ['0', 'false', 'no'], true)) {
            return false;
        }
    }

    throw new RuntimeException(
        'Invalid boolean value received from Paymob',
        422
    );
}



    /**
     * معالجة الـ Webhook القادم من Paymob بعد ما العميل يخلّص
     * عملية الدفع (نجاح أو فشل). لازم يتحقق أولًا من الـ HMAC
     * قبل ما يصدّق أي بيانات جواه.
     *
     * POST /api/payment/paymob/webhook
     */
    public function handlePaymobWebhook(array $payload): void
    {
        /*
         * Paymob بيبعت بيانات المعاملة جوه "obj"، والتوقيع في "hmac"
         */
        $obj = $payload['obj'] ?? null;
        $receivedHmac = (string) ($payload['hmac'] ?? '');

        if (!is_array($obj)) {
            throw new RuntimeException(
                'Invalid webhook payload',
                422
            );
        }

        /*
         * التحقق من التوقيع - أهم خطوة أمان هنا، لو فشلت نرفض
         * الطلب فورًا وميتحدّثش أي حاجة في قاعدة البيانات
         */
        if (!$this->paymob()->verifyHmac($obj, $receivedHmac)) {
            throw new RuntimeException(
                'Invalid webhook signature',
                401
            );
        }

        /*
         * بس بنعالج TRANSACTION callbacks (مش TOKEN callbacks
         * الخاصة بحفظ الكروت)
         */
        $callbackType = (string) ($payload['type'] ?? '');

        if ($callbackType !== '' && $callbackType !== 'TRANSACTION') {
            return;
        }

        /*
         * special_reference اللي بعتناه وقت إنشاء الـ Intention
         * هو order_code بتاعنا، وده بيرجع في order.merchant_order_id
         * أو نستخدم order.id (Paymob's order id) اللي حفظناه إحنا
         * كـ transaction_reference وقت startPaymobPayment
         */
        $paymobOrderId = trim(
    (string) ($obj['order']['id'] ?? '')
);

$merchantOrderId = trim(
    (string) ($obj['order']['merchant_order_id'] ?? '')
);

if ($paymobOrderId === '') {
    throw new RuntimeException(
        'Missing Paymob order ID',
        422
    );
}

// Check whether this Paymob transaction belongs to a store rental.
$rentPaymentAttempt = null;

if ($merchantOrderId !== '') {
    $rentPaymentAttempt = (new VendorStoreRentPaymentAttempt())
        ->where('transaction_reference', '=', $merchantOrderId)
        ->where('gateway_name', '=', 'paymob')
        ->first();
}


if ($rentPaymentAttempt) {
    // 1. Validate Paymob transaction ID
    $transactionId = trim(
        (string) ($obj['id'] ?? '')
    );

    if ($transactionId === '') {
        throw new RuntimeException(
            'Missing Paymob transaction ID for rental payment',
            422
        );
    }

    // 2. Validate integration ID
    $integrationId = (int) ($obj['integration_id'] ?? 0);

    if (
        $integrationId <= 0 ||
        $integrationId !== (int) $this->paymob()->getIntegrationId()
    ) {
        throw new RuntimeException(
            'Invalid Paymob integration ID for rental payment',
            422
        );
    }

    // 3. Get the original rent payment
    $rentPayment = (new VendorStoreRentPayment())->find(
        (int) $rentPaymentAttempt['rent_payment_id']
    );

    if (!$rentPayment) {
        throw new RuntimeException(
            'Rental payment record not found',
            404
        );
    }

    // 4. Validate amount
    $expectedAmountCents = (int) round(
        (float) $rentPayment['amount'] * 100
    );

    $receivedAmountCents = (int) (
        $obj['amount_cents'] ?? 0
    );

    if (
        $receivedAmountCents <= 0 ||
        $receivedAmountCents !== $expectedAmountCents
    ) {
        throw new RuntimeException(
            'Paymob amount does not match rental payment amount',
            422
        );
    }

    // 5. Validate currency
    $receivedCurrency = strtoupper(
        trim((string) ($obj['currency'] ?? ''))
    );

    if ($receivedCurrency !== 'EGP') {
        throw new RuntimeException(
            'Invalid currency for rental payment',
            422
        );
    }
    // Independently verify the transaction with Paymob.

$verifiedTransaction = $this->paymob()->getTransaction(
    (int) $transactionId
);

// Required fields must exist in Paymob's verified response.
$requiredFields = [
    'id',
    'integration_id',
    'amount_cents',
    'currency',
    'success',
    'pending',
    'is_refunded',
    'is_voided',
];

foreach ($requiredFields as $field) {
    if (!array_key_exists($field, $verifiedTransaction)) {
        throw new RuntimeException(
            'Missing field in verified Paymob transaction: ' . $field,
            422
        );
    }
}

// Verify transaction identity.
if (
    (int) $verifiedTransaction['id']
    !== (int) $transactionId
) {
    throw new RuntimeException(
        'Paymob transaction ID verification failed',
        422
    );
}

// Verify merchant order reference independently with Paymob.
$verifiedMerchantOrderId = trim(
    (string) (
        $verifiedTransaction['order']['merchant_order_id']
        ?? ''
    )
);

if (
    $verifiedMerchantOrderId === '' ||
    !hash_equals($merchantOrderId, $verifiedMerchantOrderId)
) {
    throw new RuntimeException(
        'Paymob merchant order reference verification failed',
        422
    );
}

// Verify integration.
if (
    (int) $verifiedTransaction['integration_id']
    !== (int) $this->paymob()->getIntegrationId()
) {
    throw new RuntimeException(
        'Invalid verified Paymob integration ID',
        422
    );
}

// Verify amount.
if (
    (int) $verifiedTransaction['amount_cents']
    !== $expectedAmountCents
) {
    throw new RuntimeException(
        'Verified Paymob amount does not match rental payment',
        422
    );
}

// Verify currency.
$verifiedCurrency = strtoupper(
    trim((string) $verifiedTransaction['currency'])
);

if ($verifiedCurrency !== 'EGP') {
    throw new RuntimeException(
        'Verified Paymob currency is invalid',
        422
    );
}

// Read verified transaction state.
$success = $this->paymobBool(
    $verifiedTransaction['success']
);

$pending = $this->paymobBool(
    $verifiedTransaction['pending']
);

$isRefunded = $this->paymobBool(
    $verifiedTransaction['is_refunded']
);

$isVoided = $this->paymobBool(
    $verifiedTransaction['is_voided']
);
// Do not accept a contradictory transaction state.
if ($success && $pending) {
    throw new RuntimeException(
        'Invalid Paymob transaction state',
        422
    );
}
// A pending transaction must not change local payment status.
if ($pending) {
    return;
}

// A successful transaction cannot also be refunded or voided.
if ($success && ($isRefunded || $isVoided)) {
    throw new RuntimeException(
        'Paymob transaction is refunded or voided',
        422
    );
}

if ($success) {
    $this->rentalService()->markRentPaymentAsPaidByOrderId(
    $merchantOrderId,
    $transactionId
);
} else {
    $this->rentalService()->markRentPaymentAsFailedByOrderId(
        $merchantOrderId,
        $transactionId
    );
}

return;


}

/*
 * Not a rental payment.
 * Continue with the existing product-order payment flow.
 */

/*
 * Product-order payment webhook.
 * Rental payments have already been handled above.
 */

// 1. Find the exact Paymob payment attempt.
$payment = $this->paymentTransaction
    ->where('transaction_reference', '=', $paymobOrderId)
    ->where('gateway_name', '=', 'paymob')
    ->first();

if (!$payment) {
    throw new RuntimeException(
        'Paymob payment transaction not found',
        404
    );
}

// 2. Validate Paymob transaction ID.
$transactionId = trim(
    (string) ($obj['id'] ?? '')
);

if ($transactionId === '') {
    throw new RuntimeException(
        'Missing Paymob transaction ID',
        422
    );
}

// 3. Validate integration ID.
$integrationId = (int) ($obj['integration_id'] ?? 0);

if (
    $integrationId <= 0 ||
    $integrationId !== (int) $this->paymob()->getIntegrationId()
) {
    throw new RuntimeException(
        'Invalid Paymob integration ID',
        422
    );
}

// 4. Read Paymob transaction state.
$success = $this->paymobBool(
    $obj['success'] ?? false
);

$pending = $this->paymobBool(
    $obj['pending'] ?? false
);

$errorOccurred = $this->paymobBool(
    $obj['error_occured'] ?? false
);
if ($success && $errorOccurred) {
    throw new RuntimeException(
        'Invalid Paymob transaction state',
        422
    );
}
// Ignore transactions that are still pending.
if ($pending) {
    return;
}

// 5. Get order ID before opening the transaction.
$orderId = (int) ($payment['order_id'] ?? 0);

$paymentId = (int) ($payment['payment_transactions_id'] ?? 0);

if ($orderId <= 0 || $paymentId <= 0) {
    throw new RuntimeException(
        'Invalid payment or order reference',
        422
    );
}

$db = Database::connection();

try {
    $db->beginTransaction();

    /*
     * Lock order first.
     * This serializes webhook processing for the same order.
     */
    $stmt = $db->prepare(
        'SELECT *
         FROM shop_stores_orders
         WHERE order_id = ?
         LIMIT 1
         FOR UPDATE'
    );

    $stmt->execute([$orderId]);

    $lockedOrder = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$lockedOrder) {
        throw new RuntimeException(
            'Order not found',
            404
        );
    }

    /*
     * Lock the exact payment attempt.
     */
    $stmt = $db->prepare(
        'SELECT *
         FROM shop_payment_transactions
         WHERE payment_transactions_id = ?
           AND order_id = ?
           AND transaction_reference = ?
           AND gateway_name = ?
         LIMIT 1
         FOR UPDATE'
    );

    $stmt->execute([
        $paymentId,
        $orderId,
        $paymobOrderId,
        'paymob'
    ]);

    $lockedPayment = $stmt->fetch(\PDO::FETCH_ASSOC);

    if (!$lockedPayment) {
        throw new RuntimeException(
            'Payment attempt could not be verified',
            404
        );
    }

    /*
     * 6. Validate amount against the locked payment attempt.
     */
    $expectedAmountCents = (int) round(
        (float) $lockedPayment['total'] * 100
    );

    $receivedAmountCents = (int) (
        $obj['amount_cents'] ?? 0
    );

    if (
        $expectedAmountCents <= 0 ||
        $receivedAmountCents !== $expectedAmountCents
    ) {
        throw new RuntimeException(
            'Paymob amount does not match payment amount',
            422
        );
    }

    /*
     * 7. Validate currency against the payment currency.
     */
    $currencyId = (int) (
        $lockedPayment['currency_type_id'] ?? 0
    );

    $currency = $currencyId > 0
        ? $this->currency->find($currencyId)
        : null;

    if (!$currency) {
        throw new RuntimeException(
            'Payment currency not found',
            422
        );
    }

    $expectedCurrency = strtoupper(
        trim(
            (string) (
                $currency['currency_abbre']
                ?? $currency['currency_abbrev']
                ?? ''
            )
        )
    );

    $receivedCurrency = strtoupper(
        trim((string) ($obj['currency'] ?? ''))
    );

    if (
        $expectedCurrency === '' ||
        $receivedCurrency !== $expectedCurrency
    ) {
        throw new RuntimeException(
            'Paymob currency does not match payment currency',
            422
        );
    }

    /*
     * 8. Get current payment status.
     */
    $currentStatus = $this->paymentStatus->find(
        (int) $lockedPayment['payment_statuses_id']
    );

    if (!$currentStatus) {
        throw new RuntimeException(
            'Payment status not found',
            404
        );
    }

    $currentStatusCode = strtoupper(
        trim((string) $currentStatus['payment_status_code'])
    );

    /*
     * Idempotency:
     * A repeated callback for the same transaction is ignored.
     * A different transaction ID cannot overwrite a final attempt.
     */
    if (
        in_array(
            $currentStatusCode,
            ['PAID', 'FAILED'],
            true
        )
    ) {
        $savedTransactionId = trim(
            (string) ($lockedPayment['gateway_transaction_id'] ?? '')
        );

        if (
            $savedTransactionId === '' ||
            $savedTransactionId !== $transactionId
        ) {
            throw new RuntimeException(
                'Paymob transaction ID does not match the processed attempt',
                409
            );
        }

        $db->commit();
        return;
    }

    if (
        in_array(
            $currentStatusCode,
            ['CANCELLED', 'REFUNDED'],
            true
        )
    ) {
        throw new RuntimeException(
            'This payment attempt cannot be processed in its current state',
            409
        );
    }

    /*
     * 9. Find the latest attempt for this order.
     */
    $stmt = $db->prepare(
        'SELECT payment_transactions_id
         FROM shop_payment_transactions
         WHERE order_id = ?
         ORDER BY payment_transactions_id DESC
         LIMIT 1
         FOR UPDATE'
    );

    $stmt->execute([$orderId]);

    $latestPayment = $stmt->fetch(\PDO::FETCH_ASSOC);

    $isLatestAttempt = $latestPayment &&
        (int) $latestPayment['payment_transactions_id'] === $paymentId;

    /*
     * 10. Check whether another attempt has already succeeded.
     */
    $paidStatus = $this->getPaymentStatusByCode('PAID');

    $stmt = $db->prepare(
        'SELECT payment_transactions_id
         FROM shop_payment_transactions
         WHERE order_id = ?
           AND payment_statuses_id = ?
           AND payment_transactions_id <> ?
         LIMIT 1
         FOR UPDATE'
    );

    $stmt->execute([
        $orderId,
        (int) $paidStatus['payment_statuses_id'],
        $paymentId
    ]);

    $otherSuccessfulAttempt = $stmt->fetch(\PDO::FETCH_ASSOC);

    /*
     * A successful Paymob callback must not overwrite
     * a payment already completed by another method/attempt.
     */
    $orderPaymentStatus = strtoupper(
        trim((string) ($lockedOrder['payment_status'] ?? ''))
    );

    if (
        $success &&
        (
            $otherSuccessfulAttempt ||
            $orderPaymentStatus === 'PAID'
        )
    ) {
        throw new RuntimeException(
            'Another payment has already completed this order',
            409
        );
    }

    /*
     * 11. Determine final payment status.
     */
    $newStatusCode = $success ? 'PAID' : 'FAILED';

    $newStatus = $this->getPaymentStatusByCode(
        $newStatusCode
    );

    /*
     * 12. Update this exact payment attempt.
     */
    $updated = $this->paymentTransaction->update(
        $paymentId,
        [
            'gateway_transaction_id' => $transactionId,
            'payment_statuses_id' =>
                (int) $newStatus['payment_statuses_id']
        ]
    );

    if (!$updated) {
        throw new RuntimeException(
            'Failed to update payment transaction',
            500
        );
    }

    /*
     * 13. Update order status.
     *
     * Success on any valid attempt means the order is paid.
     * Failure updates the order only when this is the latest
     * attempt and no other attempt has succeeded.
     */
    if ($success) {
        $orderUpdated = $this->order->update(
            $orderId,
            [
                'payment_status' => 'PAID'
            ]
        );

        if (!$orderUpdated) {
            throw new RuntimeException(
                'Failed to update order payment status',
                500
            );
        }
    } elseif (
        $isLatestAttempt &&
        !$otherSuccessfulAttempt &&
        $orderPaymentStatus !== 'PAID'
    ) {
        $orderUpdated = $this->order->update(
            $orderId,
            [
                'payment_status' => 'FAILED'
            ]
        );

        if (!$orderUpdated) {
            throw new RuntimeException(
                'Failed to update order payment status',
                500
            );
        }
    }

    $db->commit();

} catch (\Throwable $e) {

    if ($db->inTransaction()) {
        $db->rollBack();
    }

    throw $e;
}

    }
}