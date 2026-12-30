<?php

namespace App\Services;

use App\Services\PaymobService;
use App\Core\Database;
use App\Models\PaymentMethod;
use App\Models\PaymentStatus;
use App\Models\PaymentTransaction;
use App\Models\Order;
use App\Models\Customer;
use App\Models\Currency;
use App\Models\Store;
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

        // The attempt that paid the order, else the latest one: a person can go back
        // to an older Paymob page and pay there.
        $attempts = $this->paymentTransaction
            ->where('order_id', '=', $orderId)
            ->orderBy('payment_transactions_id', 'DESC')
            ->get();
        $paidId = (int) $this->getPaymentStatusByCode('PAID')['payment_statuses_id'];
        foreach ($attempts as $attempt) {
            if ((int) $attempt['payment_statuses_id'] === $paidId) {
                return $attempt;
            }
        }

        return $attempts[0] ?? null;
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

// Before a new attempt is saved: throws when payment is not set up.
$this->paymob();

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
            !StoreAccess::managesOrder($store, $order, $vendorId)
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
     * Applies a transaction to the product order it pays. Called only by
     * PaymobNotificationService, which has checked it with Paymob.
     */
    public function applyOrderTransaction(
        array $transaction,
        string $paymobOrderId,
        string $transactionId
    ): void {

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

// 2. Read Paymob transaction state.
$success = $this->paymobBool(
    $transaction['success'] ?? false
);

$pending = $this->paymobBool(
    $transaction['pending'] ?? false
);

// Ignore transactions that are still pending.
if ($pending) {
    return;
}

// 3. Get order ID before opening the transaction.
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

    // our own reference went to Paymob with the order and must come back the same
    $reference = trim((string) ($transaction['order']['merchant_order_id'] ?? $transaction['merchant_order_id'] ?? ''));
    if ($reference !== (string) $lockedOrder['order_code']) {
        throw new RuntimeException('Paymob reference does not match the order', 422);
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
        $transaction['amount_cents'] ?? 0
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
        trim((string) ($transaction['currency'] ?? ''))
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
     * A refusal never undoes a success, and another refusal adds nothing.
     * A FAILED attempt can still be paid: Paymob's page lets the payer try
     * another card, and that is another transaction for the same reference.
     */
    if (
        $currentStatusCode === 'PAID' ||
        ($currentStatusCode === 'FAILED' && !$success)
    ) {
        if ($success && trim((string) $lockedPayment['gateway_transaction_id']) !== $transactionId) {
            throw new RuntimeException('Another transaction has already paid this order', 409);
        }

        $db->commit();
        return;
    }

    if ($success && strtoupper(trim((string) $lockedOrder['order_status'])) === 'CANCELLED') {
        throw new RuntimeException('The order was cancelled before it was paid', 409);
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