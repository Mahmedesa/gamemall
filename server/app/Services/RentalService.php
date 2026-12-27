<?php

namespace App\Services;

use PDO;
use App\Core\Database;

use App\Models\Store;
use App\Models\VendorStoreRental;
use App\Models\ShopStoreVendorAssignment;
use App\Models\VendorStoreRentPayment;
use App\Models\Currency;
use App\Models\PaymentMethod;
use App\Models\PaymentTransaction;
use App\Services\PaymobService;
use App\Models\VendorStoreRentPaymentAttempt;
use App\Services\NotificationService;
use App\Models\StoreAdvertisementSubscription;
use RuntimeException;

class RentalService
{
    private Store $store;
    private VendorStoreRental $rental;
    private ShopStoreVendorAssignment $assignment;
    private VendorStoreRentPayment $rentPayment;
    private Currency $currency;
    private PaymentMethod $paymentMethod;
    private PaymentTransaction $paymentTransaction;
    private VendorStoreRentPaymentAttempt $rentPaymentAttempt;
    private StoreAdvertisementSubscription $advertisementSubscription;
    private ?PaymobService $paymob = null;

    public function __construct()
    {
        $this->store = new Store();
        $this->rental = new VendorStoreRental();
        $this->assignment = new ShopStoreVendorAssignment();
        $this->rentPayment = new VendorStoreRentPayment();
        $this->currency = new Currency();
        $this->paymentMethod = new PaymentMethod();
        $this->rentPaymentAttempt = new VendorStoreRentPaymentAttempt();
        $this->paymentTransaction = new PaymentTransaction();
        $this->advertisementSubscription = new StoreAdvertisementSubscription();
    }

    /**
     * Get stores available for rental
     */
    public function availableStores(): array
    {
        return $this->store
            ->where('is_active', '=', 1)
            ->where('store_status', '=', 'AVAILABLE')
            ->get();
    }

    /**
     * Get vendor rentals
     */
    
public function myRentals(array $authUser): array
{
    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0) {
        throw new RuntimeException('Vendor ID not found', 401);
    }

    $db = Database::connection();

    $stmt = $db->prepare("
        SELECT
            r.*,
            c.currency_type_name,
            c.currency_abbre,
            c.Name_EN AS currency_name_en
        FROM vendor_store_rentals r
        LEFT JOIN currency c
            ON c.currency_type_id = r.currency_type_id
        WHERE r.Vendors_com_id = ?
        ORDER BY r.rental_id DESC
    ");

    $stmt->execute([$vendorId]);

    $rentals = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $today = new \DateTimeImmutable('today');

    foreach ($rentals as &$rental) {

        $rental['can_renew'] = false;
        $rental['renewal_window_start'] = null;
        $rental['renewal_window_end'] = null;

        $status = strtoupper(
            trim((string) ($rental['rental_status'] ?? ''))
        );

        $endDate = trim(
            (string) ($rental['end_date'] ?? '')
        );

        if ($status !== 'ACTIVE' || $endDate === '') {
            continue;
        }

        try {
            $end = new \DateTimeImmutable($endDate);

            // يبدأ التجديد قبل نهاية العقد بخمسة أيام.
            $windowStart = $end->modify('-5 days');

            // آخر يوم للتجديد هو اليوم الثالث بعد نهاية العقد.
            $windowEnd = $end->modify('+3 days');

            $rental['renewal_window_start'] =
                $windowStart->format('Y-m-d');

            $rental['renewal_window_end'] =
                $windowEnd->format('Y-m-d');

            $rental['can_renew'] = (
                $today >= $windowStart &&
                $today <= $windowEnd
            );

        } catch (\Throwable $e) {
            $rental['can_renew'] = false;
        }
    }

    unset($rental);

    return $rentals;
}

    /**
     * Create rental request
     *
     * Rental starts as PENDING.
     * First rent payment starts as UNPAID.
     *
     * Assignment is NOT created yet.
     * It will be created after successful payment.
     */
    
public function createRental(
    array $authUser,
    array $data
): array {

    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0) {
        throw new RuntimeException(
            'Vendor ID not found',
            401
        );
    }

    $storeId = (int) ($data['store_id'] ?? 0);

    if ($storeId <= 0) {
        throw new RuntimeException(
            'store_id is required',
            422
        );
    }

    /*
     * Validate store
     */
    $store = $this->store
        ->where('store_id', '=', $storeId)
        ->where('is_active', '=', 1)
        ->first();

    if (!$store) {
        throw new RuntimeException(
            'Store not found or inactive',
            404
        );
    }

    /*
     * Get monthly rent and currency from store
     */
    $monthlyRent = (float) ($store['monthly_rent'] ?? 0);

    $currencyId = (int) ($store['rent_currency_type_id'] ?? 0);

    if ($monthlyRent <= 0) {
        throw new RuntimeException(
            'Store monthly rent is not configured',
            422
        );
    }

    if ($currencyId <= 0) {
        throw new RuntimeException(
            'Store rental currency is not configured',
            422
        );
    }

    /*
     * Validate currency
     */
    $currency = $this->currency
        ->where('currency_type_id', '=', $currencyId)
        ->first();

    if (!$currency) {
        throw new RuntimeException(
            'Currency not found',
            422
        );
    }

    /*
 * Validate payment method
 */
$paymentMethodId = (int) ($data['payment_method_id'] ?? 0);

if ($paymentMethodId <= 0) {
    throw new RuntimeException(
        'Payment method is required',
        422
    );
}

$paymentMethodRecord = $this->paymentMethod
    ->where('payment_method_id', '=', $paymentMethodId)
    ->where('is_active', '=', 1)
    ->first();

if (!$paymentMethodRecord) {
    throw new RuntimeException(
        'Payment method not found or inactive',
        422
    );
}

/*
 * Current rental payment supports Paymob Card only
 */
$paymentCode = strtolower(
    trim((string) ($paymentMethodRecord['payment_code'] ?? ''))
);

if ($paymentCode !== 'paymob_card') {
    throw new RuntimeException(
        'Only Paymob Card is currently supported for rental payments',
        422
    );
}

    /*
     * Store must be AVAILABLE
     */
    if (
        strtoupper(
            (string) ($store['store_status'] ?? '')
        ) !== 'AVAILABLE'
    ) {
        throw new RuntimeException(
            'Store is not available for rental',
            409
        );
    }

    /*
     * Check active assignment
     */
    $activeAssignment = $this->assignment
        ->where('store_id', '=', $storeId)
        ->where('assignment_status', '=', 'ACTIVE')
        ->first();

    if ($activeAssignment) {
        throw new RuntimeException(
            'Store is already assigned to another vendor',
            409
        );
    }

    /*
     * Check existing PENDING rental
     */
    $pendingRental = $this->rental
        ->where('Vendors_com_id', '=', $vendorId)
        ->where('store_id', '=', $storeId)
        ->where('rental_status', '=', 'PENDING')
        ->first();

    if ($pendingRental) {
        throw new RuntimeException(
            'Vendor already has a pending rental request for this store',
            409
        );
    }

    /*
     * Check existing ACTIVE rental
     */
    $existingRental = $this->rental
        ->where('Vendors_com_id', '=', $vendorId)
        ->where('store_id', '=', $storeId)
        ->where('rental_status', '=', 'ACTIVE')
        ->first();

    if ($existingRental) {
        throw new RuntimeException(
            'Vendor already has an active rental for this store',
            409
        );
    }

    /*
     * Contract starts only after successful Paymob payment.
     * Temporary dates until payment confirmation.
     */
    $startDate = date('Y-m-d');
    $endDate = null;

    $billingPeriod = $startDate;
    $dueDate = $startDate;

    /*
     * Create rental and first payment atomically
     */
    $db = Database::connection();

    try {

        $db->beginTransaction();

        /*
         * Create PENDING rental and get its ID
         */
        $rentalId = $this->rental->createAndGetId([
            'assignment_id' => null,
            'store_id' => $storeId,
            'Vendors_com_id' => $vendorId,
            'start_date' => $startDate,
            'end_date' => $endDate,
            'monthly_rent' => $monthlyRent,
            'currency_type_id' => $currencyId,
            'billing_cycle' => 'MONTHLY',
            'rental_status' => 'PENDING',
        ]);

        if (!$rentalId) {
            throw new RuntimeException(
                'Failed to create rental',
                500
            );
        }

        /*
         * Create first rent payment and get its ID
         */
        $paymentId = $this->rentPayment->createAndGetId([
            'rental_id' => (int) $rentalId,
            'billing_period' => $billingPeriod,
            'due_date' => $dueDate,
            'rent_amount' =>
    $monthlyRent,
'advertisement_amount' =>
    0.00,
'amount' =>
    $monthlyRent,
            'currency_type_id' => $currencyId,
            'payment_status' => 'UNPAID',
            'payment_method_id' => $paymentMethodId,
        ]);

        if (!$paymentId) {
            throw new RuntimeException(
                'Failed to create first rent payment',
                500
            );
        }

        /*
         * Retrieve exact records by their IDs
         */
        $rental = $this->rental->find($rentalId);

        if (!$rental) {
            throw new RuntimeException(
                'Created rental could not be retrieved',
                500
            );
        }

        $payment = $this->rentPayment->find($paymentId);

        if (!$payment) {
            throw new RuntimeException(
                'Created rent payment could not be retrieved',
                500
            );
        }

        $db->commit();

        return [
            'rental' => $rental,
            'first_payment' => $payment,
        ];

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

/**
 * Get the currently active advertisement package.
 */
public function getActiveAdvertisementPackage(): array
{
    $db = Database::connection();

    $stmt = $db->prepare("
        SELECT
            ap.package_id,
            ap.package_name,
            ap.monthly_price,
            ap.currency_type_id,
            c.currency_type_name,
            c.Name_EN AS currency_name_en,
            c.currency_abbre AS currency_code,
            ap.is_active
        FROM advertisement_packages ap
        INNER JOIN currency c
            ON c.currency_type_id = ap.currency_type_id
        WHERE ap.is_active = 1
        ORDER BY ap.package_id ASC
        LIMIT 1
    ");

    $stmt->execute();

    $package = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$package) {
        throw new RuntimeException(
            'No active advertisement package is available',
            404
        );
    }

    $package['package_id'] = (int) $package['package_id'];
    $package['monthly_price'] = (float) $package['monthly_price'];
    $package['currency_type_id'] = (int) $package['currency_type_id'];
    $package['is_active'] = (bool) $package['is_active'];

    return $package;
}

/**
 * Get advertisement subscription status for a vendor rental.
 */
public function getAdvertisementSubscriptionStatus(
    array $authUser,
    int $rentalId
): array {

    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0 || $rentalId <= 0) {
        throw new RuntimeException(
            'Invalid vendor or rental ID',
            422
        );
    }

    $db = Database::connection();

    // Verify rental ownership.
    $rentalStmt = $db->prepare("
        SELECT rental_id, store_id
        FROM vendor_store_rentals
        WHERE rental_id = ?
          AND Vendors_com_id = ?
        LIMIT 1
    ");

    $rentalStmt->execute([
        $rentalId,
        $vendorId
    ]);

    $rental = $rentalStmt->fetch(PDO::FETCH_ASSOC);

    if (!$rental) {
        throw new RuntimeException(
            'Rental not found',
            404
        );
    }

    // Find the latest active or pending subscription.
    $subscriptionStmt = $db->prepare("
        SELECT
            subscription_id,
            store_id,
            rental_id,
            package_id,
            subscription_status,
            starts_at,
            ends_at,
            auto_renew,
            cancel_at_period_end
        FROM store_advertisement_subscriptions
        WHERE rental_id = ?
          AND store_id = ?
          AND Vendors_com_id = ?
          AND (
              subscription_status = 'PENDING_PAYMENT'
              OR (
                  subscription_status = 'ACTIVE'
                  AND (ends_at IS NULL OR ends_at > NOW())
              )
          )
        ORDER BY subscription_id DESC
        LIMIT 1
    ");

    $subscriptionStmt->execute([
        $rentalId,
        (int) $rental['store_id'],
        $vendorId
    ]);

    $subscription = $subscriptionStmt->fetch(PDO::FETCH_ASSOC);

    return [
        'rental_id' => $rentalId,
        'store_id' => (int) $rental['store_id'],
        'has_subscription' => (bool) $subscription,
        'subscription' => $subscription ?: null
    ];
}


/**
 * Subscribe an active rented store to the monthly advertising package.
 * The next unpaid rent invoice is updated atomically.
 */

public function subscribeStoreToAdvertisement(
    array $authUser,
    int $rentalId
): array {

    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0 || $rentalId <= 0) {
        throw new RuntimeException('Invalid vendor or rental', 422);
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // 1. Lock and validate rental.
        $stmt = $db->prepare("
            SELECT *
            FROM vendor_store_rentals
            WHERE rental_id = ?
              AND Vendors_com_id = ?
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([$rentalId, $vendorId]);
        $rental = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$rental) {
            throw new RuntimeException('Rental not found', 404);
        }

        if (strtoupper($rental['rental_status']) !== 'ACTIVE') {
            throw new RuntimeException(
                'Advertising subscription requires an active rental',
                409
            );
        }

        $endDate = trim((string) ($rental['end_date'] ?? ''));

        if ($endDate === '') {
            throw new RuntimeException('Invalid rental end date', 409);
        }

        $graceEnd = (new \DateTimeImmutable($endDate))
            ->modify('+3 days')
            ->setTime(23, 59, 59);

        if (new \DateTimeImmutable() > $graceEnd) {
            throw new RuntimeException('Rental has expired', 409);
        }

        $storeId = (int) $rental['store_id'];

        // 2. Lock store.
        $storeStmt = $db->prepare("
            SELECT store_id, Vendors_com_id
            FROM shop_vendors_stores
            WHERE store_id = ?
            LIMIT 1
            FOR UPDATE
        ");
        $storeStmt->execute([$storeId]);
        $store = $storeStmt->fetch(PDO::FETCH_ASSOC);

        if (!$store) {
            throw new RuntimeException('Store not found', 404);
        }

       
// 3. Check existing subscription.
$existingStmt = $db->prepare("
    SELECT
        subscription_id,
        subscription_status
    FROM store_advertisement_subscriptions
    WHERE store_id = ?
      AND rental_id = ?
      AND Vendors_com_id = ?
      AND subscription_status IN ('PENDING_PAYMENT', 'ACTIVE')
    ORDER BY subscription_id DESC
    LIMIT 1
    FOR UPDATE
");

$existingStmt->execute([
    $storeId,
    $rentalId,
    $vendorId
]);

$existingSubscription = $existingStmt->fetch(PDO::FETCH_ASSOC);

if ($existingSubscription) {

    $existingSubscriptionId =
        (int) $existingSubscription['subscription_id'];

    $existingStatus =
        strtoupper($existingSubscription['subscription_status']);

    // Active subscription must not be duplicated.
    if ($existingStatus === 'ACTIVE') {
        throw new RuntimeException(
            'This store already has an active advertising subscription',
            409
        );
    }

    // Lock the existing independent advertisement invoice.
    $existingInvoiceStmt = $db->prepare("
        SELECT
            ad_payment_id,
            amount,
            currency_type_id,
            payment_status
        FROM store_advertisement_payments
        WHERE subscription_id = ?
        ORDER BY ad_payment_id DESC
        LIMIT 1
        FOR UPDATE
    ");

    $existingInvoiceStmt->execute([
        $existingSubscriptionId
    ]);

    $existingInvoice = $existingInvoiceStmt->fetch(PDO::FETCH_ASSOC);

    if (!$existingInvoice) {
        throw new RuntimeException(
            'Pending advertisement subscription has no independent invoice',
            409
        );
    }

    $existingAdPaymentId =
        (int) $existingInvoice['ad_payment_id'];

    // Check whether a Paymob attempt is still pending.
    $pendingAttemptStmt = $db->prepare("
        SELECT attempt_id
        FROM store_advertisement_payment_attempts
        WHERE ad_payment_id = ?
          AND payment_status = 'PENDING'
        LIMIT 1
        FOR UPDATE
    ");

    $pendingAttemptStmt->execute([
        $existingAdPaymentId
    ]);

    if ($pendingAttemptStmt->fetch(PDO::FETCH_ASSOC)) {
        throw new RuntimeException(
            'Advertisement payment is already in progress',
            409
        );
    }

    $invoiceStatus =
        strtoupper($existingInvoice['payment_status']);

    // Reuse the existing unpaid invoice.
    if (in_array($invoiceStatus, ['UNPAID', 'FAILED'], true)) {

        if ($invoiceStatus === 'FAILED') {
            $resetInvoiceStmt = $db->prepare("
                UPDATE store_advertisement_payments
                SET payment_status = 'UNPAID'
                WHERE ad_payment_id = ?
                  AND payment_status = 'FAILED'
            ");

            $resetInvoiceStmt->execute([
                $existingAdPaymentId
            ]);
        }

        $db->commit();

        return [
            'subscription_id' => $existingSubscriptionId,
            'subscription_status' => 'PENDING_PAYMENT',
            'ad_payment_id' => $existingAdPaymentId,
            'advertisement_amount' => (float) $existingInvoice['amount'],
            'currency_type_id' => (int) $existingInvoice['currency_type_id'],
            'payment_status' => 'UNPAID',
            'reused_existing_subscription' => true,
        ];
    }

    throw new RuntimeException(
        'Existing advertisement invoice cannot be reused in its current payment state',
        409
    );
}

        // 4. Lock active package.
        $packageStmt = $db->prepare("
            SELECT *
            FROM advertisement_packages
            WHERE is_active = 1
            ORDER BY package_id ASC
            LIMIT 1
            FOR UPDATE
        ");
        $packageStmt->execute();
        $package = $packageStmt->fetch(PDO::FETCH_ASSOC);

        if (!$package) {
            throw new RuntimeException(
                'No active advertising package is available',
                404
            );
        }

        $advertisementPrice = (float) $package['monthly_price'];
        $currencyId = (int) $package['currency_type_id'];

        if ($advertisementPrice <= 0) {
            throw new RuntimeException(
                'Advertising package price is invalid',
                409
            );
        }

        if ($currencyId !== (int) $rental['currency_type_id']) {
            throw new RuntimeException(
                'Advertising package currency does not match rental currency',
                422
            );
        }

        // 5. Create independent pending subscription.
        $subscriptionId = $this->advertisementSubscription->createAndGetId([
            'store_id' => $storeId,
            'Vendors_com_id' => $vendorId,
            'rental_id' => $rentalId,
            'rent_payment_id' => null,
            'package_id' => (int) $package['package_id'],
            'monthly_price' => $advertisementPrice,
            'currency_type_id' => $currencyId,
            'subscription_status' => 'PENDING_PAYMENT',
            'starts_at' => null,
            'ends_at' => null,
            'auto_renew' => 1,
            'cancel_at_period_end' => 0,
        ]);

        if (!$subscriptionId) {
            throw new RuntimeException(
                'Failed to create advertising subscription',
                500
            );
        }

        // 6. Create independent advertisement invoice.
        $invoiceStmt = $db->prepare("
            INSERT INTO store_advertisement_payments (
                subscription_id,
                billing_period,
                due_date,
                amount,
                currency_type_id,
                payment_status
            ) VALUES (?, CURDATE(), CURDATE(), ?, ?, 'UNPAID')
        ");

        $invoiceStmt->execute([
            $subscriptionId,
            $advertisementPrice,
            $currencyId,
        ]);

        $adPaymentId = (int) $db->lastInsertId();

        if ($adPaymentId <= 0) {
            throw new RuntimeException(
                'Failed to create advertisement invoice',
                500
            );
        }

        $db->commit();

        return [
            'subscription_id' => (int) $subscriptionId,
            'subscription_status' => 'PENDING_PAYMENT',
            'ad_payment_id' => $adPaymentId,
            'advertisement_amount' => $advertisementPrice,
            'currency_type_id' => $currencyId,
            'payment_status' => 'UNPAID',
        ];

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

public function cancelStoreAdvertisementSubscription(
    array $authUser,
    int $rentalId
): array {

    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0 || $rentalId <= 0) {
        throw new RuntimeException('Invalid vendor or rental ID', 400);
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // 1. Validate rental ownership and status.
        $rentalStmt = $db->prepare("
            SELECT rental_id, rental_status
            FROM vendor_store_rentals
            WHERE rental_id = ?
              AND Vendors_com_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $rentalStmt->execute([$rentalId, $vendorId]);
        $rental = $rentalStmt->fetch(PDO::FETCH_ASSOC);

        if (!$rental) {
            throw new RuntimeException('Rental not found', 404);
        }

        if (strtoupper($rental['rental_status']) !== 'ACTIVE') {
            throw new RuntimeException(
                'Advertisement cancellation requires an active rental',
                409
            );
        }

        // 2. Lock the active advertisement subscription.
        $subscriptionStmt = $db->prepare("
            SELECT subscription_id, ends_at, auto_renew,
                   cancel_at_period_end
            FROM store_advertisement_subscriptions
            WHERE rental_id = ?
              AND Vendors_com_id = ?
              AND subscription_status = 'ACTIVE'
            ORDER BY subscription_id DESC
            LIMIT 1
            FOR UPDATE
        ");

        $subscriptionStmt->execute([$rentalId, $vendorId]);
        $subscription = $subscriptionStmt->fetch(PDO::FETCH_ASSOC);

        if (!$subscription) {
            throw new RuntimeException(
                'No active advertisement subscription found',
                404
            );
        }

        $subscriptionId = (int) $subscription['subscription_id'];

        if (
            (int) $subscription['auto_renew'] === 0 &&
            (int) $subscription['cancel_at_period_end'] === 1
        ) {
            $db->commit();

            return [
                'success' => true,
                'message' => 'Advertisement auto-renewal is already cancelled',
                'subscription_id' => $subscriptionId,
                'ends_at' => $subscription['ends_at'],
            ];
        }

        // 3. Cancel future renewal only.
        // The paid advertisement period remains active until ends_at.
        $cancelStmt = $db->prepare("
            UPDATE store_advertisement_subscriptions
            SET auto_renew = 0,
                cancel_at_period_end = 1
            WHERE subscription_id = ?
              AND subscription_status = 'ACTIVE'
        ");

        $cancelStmt->execute([$subscriptionId]);

        if ($cancelStmt->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to cancel advertisement auto-renewal',
                500
            );
        }

        $db->commit();

        return [
            'success' => true,
            'message' => 'Advertisement auto-renewal cancelled successfully',
            'subscription_id' => $subscriptionId,
            'ends_at' => $subscription['ends_at'],
        ];

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

/**
 * Approve a pending rental request and notify its vendor.
 */
public function approveRental(int $rentalId): array
{
    if ($rentalId <= 0) {
        throw new RuntimeException(
            'Invalid rental ID',
            422
        );
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // Lock rental request
        $stmt = $db->prepare("
            SELECT *
            FROM vendor_store_rentals
            WHERE rental_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $stmt->execute([$rentalId]);

        $rental = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$rental) {
            throw new RuntimeException(
                'Rental request not found',
                404
            );
        }

        if (
            strtoupper(trim($rental['rental_status']))
            !== 'PENDING'
        ) {
            throw new RuntimeException(
                'Only pending rental requests can be approved',
                409
            );
        }

        $vendorId = (int) $rental['Vendors_com_id'];

        if ($vendorId <= 0) {
            throw new RuntimeException(
                'Invalid rental vendor',
                422
            );
        }

        // Lock store
        $storeStmt = $db->prepare("
            SELECT *
            FROM shop_vendors_stores
            WHERE store_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $storeStmt->execute([
            (int) $rental['store_id']
        ]);

        $store = $storeStmt->fetch(PDO::FETCH_ASSOC);

        if (!$store) {
            throw new RuntimeException(
                'Store not found',
                404
            );
        }

        if (
            (int) $store['is_active'] !== 1 ||
            strtoupper(trim($store['store_status'])) !== 'AVAILABLE'
        ) {
            throw new RuntimeException(
                'Store is no longer available for rental',
                409
            );
        }

        // Ensure there is no active assignment
        $assignmentStmt = $db->prepare("
            SELECT assignment_id
            FROM shop_store_vendor_assignments
            WHERE store_id = ?
              AND assignment_status = 'ACTIVE'
            LIMIT 1
            FOR UPDATE
        ");

        $assignmentStmt->execute([
            (int) $rental['store_id']
        ]);

        if ($assignmentStmt->fetch()) {
            throw new RuntimeException(
                'Store is already assigned to a vendor',
                409
            );
        }

        // Approve rental
        $updateStmt = $db->prepare("
            UPDATE vendor_store_rentals
            SET rental_status = 'APPROVED'
            WHERE rental_id = ?
              AND rental_status = 'PENDING'
        ");

        $updateStmt->execute([$rentalId]);

        if ($updateStmt->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to approve rental request',
                409
            );
        }

        // Notify vendor
        $notificationService = new NotificationService();

        $notificationService->create([
            'recipient_type' => 'VENDOR',
            'recipient_id' => $vendorId,
            'notification_type' => 'RENTAL_APPROVED',
            'title' => 'تمت الموافقة على طلب الإيجار',
            'message' => sprintf(
                'تمت الموافقة على طلب استئجار المحل %s. يمكنك الآن دفع الإيجار لتفعيل المحل.',
                $store['shop_name'] ?? ''
            ),
            'related_type' => 'RENTAL',
            'related_id' => $rentalId,
            'event_key' => sprintf(
                'RENTAL_APPROVED_VENDOR_%d_RENTAL_%d',
                $vendorId,
                $rentalId
            ),
        ]);

        $db->commit();

        return [
            'rental_id' => $rentalId,
            'rental_status' => 'APPROVED',
            'notification_sent' => true,
        ];

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}


    /**
     * Start Paymob payment for vendor store rental
     */
    public function startRentPaymobPayment(
        array $authUser,
        int $rentalId
    ): array {

        $vendorId = (int) ($authUser['vendor_id'] ?? 0);

        if ($vendorId <= 0) {
            throw new RuntimeException(
                'Vendor ID not found',
                401
            );
        }

        if ($rentalId <= 0) {
            throw new RuntimeException(
                'A valid rental_id is required',
                422
            );
        }

        /*
         * Get rental owned by current vendor
         */
        $rental = $this->rental
            ->where(
                'rental_id',
                '=',
                $rentalId
            )
            ->where(
                'Vendors_com_id',
                '=',
                $vendorId
            )
            ->first();

        if (!$rental) {
            throw new RuntimeException(
                'Rental not found',
                404
            );
        }

        
/*
 * Validate rental status for initial payment or renewal.
 */
$rentalStatus = strtoupper(
    trim((string) ($rental['rental_status'] ?? ''))
);

$rentalEndDate = trim(
    (string) ($rental['end_date'] ?? '')
);

$isInitialPayment = ($rentalStatus === 'APPROVED');
$isRenewalPayment = ($rentalStatus === 'ACTIVE');

if (!$isInitialPayment && !$isRenewalPayment) {
    throw new RuntimeException(
        'Rental is not eligible for payment',
        409
    );
}

/*
 * Renewal requires a valid contract end date.
 */
if ($isRenewalPayment) {

    if ($rentalEndDate === '') {
        throw new RuntimeException(
            'Active rental has no valid end date',
            409
        );
    }

    $gracePeriodEnd = (
        new \DateTimeImmutable($rentalEndDate)
    )->modify('+3 days')->setTime(23, 59, 59);

    $now = new \DateTimeImmutable();

    if ($now > $gracePeriodEnd) {
        throw new RuntimeException(
            'Rental renewal period has expired',
            409
        );
    }
}
/*
 * Get the latest unpaid or pending rent payment.
 */
$db = Database::connection();

$stmt = $db->prepare("
    SELECT *
    FROM vendor_store_rent_payments
    WHERE rental_id = ?
      AND payment_status IN ('UNPAID', 'PENDING')
    ORDER BY billing_period ASC, rent_payment_id ASC
    LIMIT 1
");

$stmt->execute([$rentalId]);

$payment = $stmt->fetch(PDO::FETCH_ASSOC);

if (!$payment) {
    throw new RuntimeException(
        'No unpaid rent payment found',
        404
    );
}

$paymentStatus = strtoupper(
    trim((string) ($payment['payment_status'] ?? ''))
);

if ($paymentStatus === 'PENDING') {
    throw new RuntimeException(
        'A payment attempt is already in progress for this rent period',
        409
    );
}
        /*
 * Prevent another payment attempt while
 * a previous Paymob attempt is still pending.
 */
$pendingAttempt = $this->rentPaymentAttempt
    ->where(
        'rent_payment_id',
        '=',
        (int) $payment['rent_payment_id']
    )
    ->where(
        'payment_status',
        '=',
        'PENDING'
    )
    ->first();

if ($pendingAttempt) {
    throw new RuntimeException(
        'There is already a pending payment attempt for this rent period',
        409
    );
}

        /*
         * Payment method
         */
        $paymentMethodId = (int) (
            $payment['payment_method_id'] ?? 0
        );

        if ($paymentMethodId <= 0) {
            throw new RuntimeException(
                'Payment method is required',
                422
            );
        }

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

        /*
         * Only Paymob Card for now
         */
        $paymentCode = strtolower(
            trim(
                (string) (
                    $paymentMethod['payment_code'] ?? ''
                )
            )
        );

        if ($paymentCode !== 'paymob_card') {
            throw new RuntimeException(
                'This payment method is not configured for Paymob card payments',
                422
            );
        }

        /*
         * Currency
         */
        $currencyId = (int) (
            $payment['currency_type_id'] ?? 0
        );

        $currency = $this->currency
            ->where(
                'currency_type_id',
                '=',
                $currencyId
            )
            ->first();

        if (!$currency) {
            throw new RuntimeException(
                'Currency not found',
                422
            );
        }

        $currencyCode = strtoupper(
            trim(
                (string) (
                    $currency['currency_abbre']
                    ?? $currency['currency_abbrev']
                    ?? ''
                )
            )
        );

        /*
         * Current Paymob integration
         * works with EGP
         */
        if ($currencyCode !== 'EGP') {
            throw new RuntimeException(
                'Paymob rental payments currently require EGP',
                422
            );
        }

        /*
         * Amount
         */
        $amount = (float) (
            $payment['amount'] ?? 0
        );

        if ($amount <= 0) {
            throw new RuntimeException(
                'Invalid rent payment amount',
                422
            );
        }

        $amountCents = (int) round(
            $amount * 100
        );

        /*
         * Create Paymob service
         */
        if ($this->paymob === null) {
            $this->paymob = new PaymobService();
        }

        /*
         * Merchant reference (Unique for each attempt)
         */
        $merchantReference = sprintf(
            'RENT-%06d-%06d-%s',
            (int) $rentalId,
            (int) $payment['rent_payment_id'],
            strtoupper(bin2hex(random_bytes(4)))
        );

        /*
         * Customer/vendor data
         *
         * We use available auth data.
         */
        $email = trim(
            (string) (
                $authUser['email'] ?? ''
            )
        );

        if ($email === '') {
            throw new RuntimeException(
                'Vendor email is required for Paymob payment',
                422
            );
        }

        $name = trim(
            (string) (
                $authUser['name']
                ?? $authUser['username']
                ?? 'Vendor'
            )
        );

        $nameParts = preg_split(
            '/\s+/',
            $name
        );

        $firstName =
            $nameParts[0] ?? 'Vendor';

        $lastName =
            count($nameParts) > 1
                ? implode(
                    ' ',
                    array_slice(
                        $nameParts,
                        1
                    )
                )
                : 'Vendor';

        $phone = trim(
            (string) (
                $authUser['phone'] ?? ''
            )
        );

        /*
 * Reserve the rent payment atomically
 * before creating a Paymob intention.
 */
$db = Database::connection();

$attemptId = null;

try {
    $db->beginTransaction();

    /*
 * 1. Lock rental FIRST.
 */
$rentalStmt = $db->prepare("
    SELECT *
    FROM vendor_store_rentals
    WHERE rental_id = ?
      AND Vendors_com_id = ?
    LIMIT 1
    FOR UPDATE
");

$rentalStmt->execute([
    $rentalId,
    $vendorId
]);

$lockedRental = $rentalStmt->fetch(PDO::FETCH_ASSOC);

if (!$lockedRental) {
    throw new RuntimeException('Rental not found', 404);
}

    /*
     * Lock the parent rent payment.
     */
    $stmt = $db->prepare("
        SELECT *
        FROM vendor_store_rent_payments
        WHERE rent_payment_id = ?
          AND rental_id = ?
        FOR UPDATE
    ");

    $stmt->execute([
        (int) $payment['rent_payment_id'],
        $rentalId,
    ]);

    $lockedPayment = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$lockedPayment) {
        throw new RuntimeException(
            'Rent payment not found',
            404
        );
    }
 

$lockedRentalStatus = strtoupper(
    trim((string) ($lockedRental['rental_status'] ?? ''))
);

$lockedRentalEndDate = trim(
    (string) ($lockedRental['end_date'] ?? '')
);

$lockedIsInitial = ($lockedRentalStatus === 'APPROVED');
$lockedIsRenewal = ($lockedRentalStatus === 'ACTIVE');

if (!$lockedIsInitial && !$lockedIsRenewal) {
    throw new RuntimeException(
        'Rental is no longer eligible for payment',
        409
    );
}

/*
 * Recheck renewal grace period while holding the rental lock.
 */
if ($lockedIsRenewal) {

    if ($lockedRentalEndDate === '') {
        throw new RuntimeException(
            'Active rental has no valid end date',
            409
        );
    }

    $lockedGraceEnd = (
        new \DateTimeImmutable($lockedRentalEndDate)
    )->modify('+3 days')->setTime(23, 59, 59);

    if (new \DateTimeImmutable() > $lockedGraceEnd) {
        throw new RuntimeException(
            'Rental renewal period has expired',
            409
        );
    }
}

/*
 * Make sure the locked invoice belongs to this rental.
 */
if ((int) $lockedPayment['rental_id'] !== $rentalId) {
    throw new RuntimeException(
        'Rent payment does not belong to this rental',
        409
    );
}

/*
 * Use the locked rental data from now on.
 */
$rental = $lockedRental;


    /*
     * Payment must still be UNPAID.
     */
    if (
        strtoupper(
            trim((string) $lockedPayment['payment_status'])
        ) !== 'UNPAID'
    ) {
        throw new RuntimeException(
            'This rent payment is not available for payment',
            409
        );
    }

    /*
 * Always use the latest invoice values after locking the row.
 * This prevents charging an outdated amount if advertising
 * was added before the payment reservation.
 */
$payment = $lockedPayment;
$lockedPaymentMethodId = (int) (
    $lockedPayment['payment_method_id'] ?? 0
);

$lockedCurrencyId = (int) (
    $lockedPayment['currency_type_id'] ?? 0
);

if (
    $lockedPaymentMethodId !== $paymentMethodId ||
    $lockedCurrencyId !== $currencyId
) {
    throw new RuntimeException(
        'Rent payment details changed; please try again',
        409
    );
}

$amount = (float) ($lockedPayment['amount'] ?? 0);

if ($amount <= 0) {
    throw new RuntimeException(
        'Invalid rent payment amount',
        422
    );
}

$amountCents = (int) round($amount * 100);

    /*
     * Check existing pending attempts.
     */
    $stmt = $db->prepare("
        SELECT attempt_id
        FROM vendor_store_rent_payment_attempts
        WHERE rent_payment_id = ?
          AND payment_status = 'PENDING'
        LIMIT 1
        FOR UPDATE
    ");

    $stmt->execute([
        (int) $payment['rent_payment_id']
    ]);

    if ($stmt->fetch(PDO::FETCH_ASSOC)) {
        throw new RuntimeException(
            'There is already a pending payment attempt for this rent period',
            409
        );
    }

    /*
     * Create placeholder attempt before Paymob.
     */
    $attemptId = $this->rentPaymentAttempt->createAndGetId([
        'rent_payment_id' =>
            (int) $payment['rent_payment_id'],

        'payment_method_id' =>
            $paymentMethodId,

        'payment_status' =>
            'PENDING',

        'gateway_name' =>
            'paymob',

        'gateway_intention_id' =>
            null,

        'gateway_transaction_id' =>
            null,

        'transaction_reference' =>
    $merchantReference,
    ]);

    if (!$attemptId) {
        throw new RuntimeException(
            'Failed to reserve payment attempt',
            500
        );
    }

    /*
     * Mark the parent payment as PENDING.
     */
    $stmt = $db->prepare("
        UPDATE vendor_store_rent_payments
        SET payment_status = 'PENDING'
        WHERE rent_payment_id = ?
          AND payment_status = 'UNPAID'
    ");

    $stmt->execute([
        (int) $payment['rent_payment_id']
    ]);

    if ($stmt->rowCount() !== 1) {
        throw new RuntimeException(
            'Failed to reserve rent payment',
            409
        );
    }

    $db->commit();

} catch (\Throwable $e) {

    if ($db->inTransaction()) {
        $db->rollBack();
    }

    throw $e;
}

        /*
 * Handle all operations after reserving the payment.
 */
try {

    /*
     * Create Paymob intention
     */
    $paymobResponse =
        $this->paymob->createIntention(
            $amountCents,
            'EGP',
            $merchantReference,
            $email,
            $firstName,
            $lastName,
            $phone
        );

        /*
         * Extract Intention Details Correctly from Paymob v1 Response
         */
        $intentionId      = $paymobResponse['id'] ?? null;
        $clientSecret     = $paymobResponse['client_secret'] ?? null;
        $intentionOrderId = $paymobResponse['intention_order_id'] ?? ($paymobResponse['order']['id'] ?? null);

        /*
 * Validate Paymob response
 */
$intentionId = trim((string) ($intentionId ?? ''));
$clientSecret = trim((string) ($clientSecret ?? ''));
$intentionOrderId = trim((string) ($intentionOrderId ?? ''));

if (
    $intentionId === '' ||
    $clientSecret === '' ||
    $intentionOrderId === ''
) {
    throw new RuntimeException(
        'Paymob returned incomplete intention data',
        502
    );
}

$attemptUpdated = $this->rentPaymentAttempt->update(
    (int) $attemptId,
    [
        'gateway_intention_id' => $intentionId,
        'gateway_order_id' => $intentionOrderId,
        'transaction_reference' => $merchantReference,
    ]
);

if (!$attemptUpdated) {
    throw new RuntimeException(
        'Failed to save Paymob intention information',
        500
    );
}

/*
 * Build Unified Checkout URL
 */
$checkoutUrl = $this->paymob->getCheckoutUrl($clientSecret);

if (
    !is_string($checkoutUrl) ||
    trim($checkoutUrl) === ''
) {
    throw new RuntimeException(
        'Failed to generate Paymob checkout URL',
        502
    );
}

/*
 * Save gateway information only after validation
 */

if (!$attemptId) {
    throw new RuntimeException(
        'Failed to create Paymob payment attempt',
        500
    );
}

$paymentAttempt = $this->rentPaymentAttempt->find(
    (int) $attemptId
);

if (!$paymentAttempt) {
    throw new RuntimeException(
        'Could not retrieve Paymob payment attempt',
        500
    );
}

return [
    'rental_id' => (int) $rental['rental_id'],
    'rent_payment_id' => (int) $payment['rent_payment_id'],
    'attempt_id' => (int) $attemptId,
    'amount' => $amount,
    'currency' => 'EGP',
    'gateway' => 'paymob',
    'intention_id' => $intentionId,
    'intention_order_id' => $intentionOrderId,
    'checkout_url' => $checkoutUrl,
    'payment' => $payment,
    'payment_attempt' => $paymentAttempt,
];
} 
catch (\Throwable $e) {

    /*
     * Clean up only the attempt reserved by this request.
     */
    if ($attemptId !== null) {

        try {
           $db->beginTransaction();

$rentPaymentId = (int) $payment['rent_payment_id'];

/*
 * 1. Lock rental FIRST.
 */
$cleanupRentalStmt = $db->prepare(
    "SELECT rental_id
     FROM vendor_store_rentals
     WHERE rental_id = ?
     AND Vendors_com_id = ?
     LIMIT 1
     FOR UPDATE"
);

$cleanupRentalStmt->execute([
    $rentalId,
    $vendorId,
]);

$cleanupRental = $cleanupRentalStmt->fetch(PDO::FETCH_ASSOC);

if (!$cleanupRental) {
    throw new RuntimeException(
        'Rental not found during payment cleanup',
        404
    );
}

/*
 * 2. Lock parent payment SECOND.
 */
$parentStmt = $db->prepare(
    "SELECT rent_payment_id, payment_status
     FROM vendor_store_rent_payments
     WHERE rent_payment_id = ?
     AND rental_id = ?
     LIMIT 1
     FOR UPDATE"
);

$parentStmt->execute([
    $rentPaymentId,
    $rentalId,
]);

$parent = $parentStmt->fetch(PDO::FETCH_ASSOC);

if (!$parent) {
    throw new RuntimeException(
        'Parent rent payment not found during cleanup',
        404
    );
}

/*
 * 3. Lock exact attempt THIRD.
 */
$attemptStmt = $db->prepare(
    "SELECT *
     FROM vendor_store_rent_payment_attempts
     WHERE attempt_id = ?
     AND rent_payment_id = ?
     LIMIT 1
     FOR UPDATE"
);

$attemptStmt->execute([
    (int) $attemptId,
    $rentPaymentId,
]);

$failedAttempt = $attemptStmt->fetch(PDO::FETCH_ASSOC);
            if ($failedAttempt) {

                $failedStatus = strtoupper(
                    trim((string) $failedAttempt['payment_status'])
                );

                /*
                 * Never downgrade a successful attempt.
                 */
                if ($failedStatus === 'PAID') {

                    $db->commit();

                } else {

                    /*
                     * Mark only this pending attempt as FAILED.
                     */
                    if ($failedStatus === 'PENDING') {

                        $attemptFailed = $this->rentPaymentAttempt->update(
                            (int) $attemptId,
                            [
                                'payment_status' => 'FAILED',
                            ]
                        );

                        if (!$attemptFailed) {
                            throw new RuntimeException(
                                'Failed to clean up Paymob payment attempt',
                                500
                            );
                        }
                    }

                    $parentStatus = strtoupper(
                        trim((string) $parent['payment_status'])
                    );

                    /*
                     * Never downgrade a successful parent payment.
                     */
                    if ($parentStatus === 'PENDING') {

                        /*
                         * Check whether another attempt is pending.
                         */
                        $pendingStmt = $db->prepare(
                            "SELECT attempt_id
                             FROM vendor_store_rent_payment_attempts
                             WHERE rent_payment_id = ?
                             AND payment_status = 'PENDING'
                             LIMIT 1
                             FOR UPDATE"
                        );

                        $pendingStmt->execute([
                            $rentPaymentId,
                        ]);

                        $otherPendingAttempt = $pendingStmt->fetch(
                            PDO::FETCH_ASSOC
                        );

                        if (!$otherPendingAttempt) {

                            $parentUpdated = $this->rentPayment->update(
                                $rentPaymentId,
                                [
                                    'payment_status' => 'UNPAID',
                                ]
                            );

                            if (!$parentUpdated) {
                                throw new RuntimeException(
                                    'Failed to reset parent rent payment status',
                                    500
                                );
                            }
                        }
                    }

                    $db->commit();
                }

            } else {
                $db->commit();
            }

        } catch (\Throwable $cleanupError) {

            if ($db->inTransaction()) {
                $db->rollBack();
            }

            error_log(
                'Rent payment cleanup failed: ' .
                $cleanupError->getMessage()
            );
        }
    }

    /*
     * Preserve the original Paymob error.
     */
    throw $e;
}

    }


public function startAdvertisementPaymobPayment(
    array $authUser,
    int $rentalId
): array {

    $vendorId = (int) ($authUser['vendor_id'] ?? 0);

    if ($vendorId <= 0 || $rentalId <= 0) {
        throw new RuntimeException('Invalid vendor or rental', 422);
    }

    $db = Database::connection();
    $attemptId = null;
    $adPaymentId = null;
    $merchantReference = null;

    // 1. Reserve advertisement invoice.
    try {
        $db->beginTransaction();

        // Lock rental.
        $stmt = $db->prepare("
            SELECT *
            FROM vendor_store_rentals
            WHERE rental_id = ?
              AND Vendors_com_id = ?
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([$rentalId, $vendorId]);
        $rental = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$rental) {
            throw new RuntimeException('Rental not found', 404);
        }

        if (strtoupper($rental['rental_status']) !== 'ACTIVE') {
            throw new RuntimeException(
                'An active rental is required for advertising payment',
                409
            );
        }

        // Check rental grace period.
        $endDate = trim((string) ($rental['end_date'] ?? ''));

        if ($endDate === '') {
            throw new RuntimeException('Invalid rental end date', 409);
        }

        $graceEnd = (new \DateTimeImmutable($endDate))
            ->modify('+3 days')
            ->setTime(23, 59, 59);

        if (new \DateTimeImmutable() > $graceEnd) {
            throw new RuntimeException('Rental has expired', 409);
        }

        // Lock pending advertisement subscription.
        $stmt = $db->prepare("
            SELECT *
            FROM store_advertisement_subscriptions
            WHERE rental_id = ?
              AND Vendors_com_id = ?
              AND subscription_status = 'PENDING_PAYMENT'
            ORDER BY subscription_id DESC
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([$rentalId, $vendorId]);
        $subscription = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$subscription) {
            throw new RuntimeException(
                'No pending advertisement subscription found',
                404
            );
        }

        // Lock its unpaid advertisement invoice.
        $stmt = $db->prepare("
            SELECT *
            FROM store_advertisement_payments
            WHERE subscription_id = ?
              AND payment_status = 'UNPAID'
            ORDER BY ad_payment_id ASC
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([
            (int) $subscription['subscription_id']
        ]);
        $payment = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$payment) {
            throw new RuntimeException(
                'No unpaid advertisement invoice found',
                404
            );
        }

        $adPaymentId = (int) $payment['ad_payment_id'];

        // Prevent duplicate pending attempts.
        $stmt = $db->prepare("
            SELECT attempt_id
            FROM store_advertisement_payment_attempts
            WHERE ad_payment_id = ?
              AND payment_status = 'PENDING'
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([$adPaymentId]);

        if ($stmt->fetch()) {
            throw new RuntimeException(
                'An advertisement payment is already in progress',
                409
            );
        }

        // Validate Paymob payment method.
        $paymentMethod = $this->paymentMethod
            ->where('payment_code', '=', 'paymob_card')
            ->where('is_active', '=', 1)
            ->first();

        if (!$paymentMethod) {
            throw new RuntimeException(
                'Paymob Card payment method is unavailable',
                422
            );
        }

        $paymentMethodId = (int) $paymentMethod['payment_method_id'];

        // Validate currency.
        $currency = $this->currency
            ->where(
                'currency_type_id',
                '=',
                (int) $payment['currency_type_id']
            )
            ->first();

        if (!$currency) {
            throw new RuntimeException('Currency not found', 422);
        }

        $currencyCode = strtoupper(trim((string) (
            $currency['currency_abbre']
            ?? $currency['currency_abbrev']
            ?? ''
        )));

        if ($currencyCode !== 'EGP') {
            throw new RuntimeException(
                'Paymob advertising payments currently require EGP',
                422
            );
        }

        $amount = (float) $payment['amount'];

        if ($amount <= 0) {
            throw new RuntimeException(
                'Invalid advertisement invoice amount',
                422
            );
        }

        $amountCents = (int) round($amount * 100);

        // before anything is reserved: throws when payment is not set up
        if ($this->paymob === null) {
            $this->paymob = new PaymobService();
        }

        $merchantReference = sprintf(
            'AD-%06d-%06d-%s',
            $rentalId,
            $adPaymentId,
            strtoupper(bin2hex(random_bytes(4)))
        );

        // Create independent advertisement payment attempt.
        $stmt = $db->prepare("
            INSERT INTO store_advertisement_payment_attempts (
                ad_payment_id,
                payment_method_id,
                payment_status,
                gateway_name,
                transaction_reference
            ) VALUES (?, ?, 'PENDING', 'paymob', ?)
        ");

        $stmt->execute([
            $adPaymentId,
            $paymentMethodId,
            $merchantReference,
        ]);

        $attemptId = (int) $db->lastInsertId();

        if ($attemptId <= 0) {
            throw new RuntimeException(
                'Failed to reserve advertisement payment attempt',
                500
            );
        }

        // Mark advertisement invoice as pending.
        $stmt = $db->prepare("
            UPDATE store_advertisement_payments
            SET payment_status = 'PENDING',
                payment_method_id = ?,
                gateway_name = 'paymob',
                transaction_reference = ?
            WHERE ad_payment_id = ?
              AND payment_status = 'UNPAID'
        ");

        $stmt->execute([
            $paymentMethodId,
            $merchantReference,
            $adPaymentId,
        ]);

        if ($stmt->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to reserve advertisement invoice',
                409
            );
        }

        $db->commit();

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }

    // 2. Create Paymob intention outside the transaction.
    try {

        $email = trim((string) ($authUser['email'] ?? ''));

        if ($email === '') {
            throw new RuntimeException(
                'Vendor email is required for Paymob payment',
                422
            );
        }

        $name = trim((string) (
            $authUser['name']
            ?? $authUser['username']
            ?? 'Vendor'
        ));

        $parts = preg_split('/\s+/', $name);

        $firstName = $parts[0] ?? 'Vendor';
        $lastName = count($parts) > 1
            ? implode(' ', array_slice($parts, 1))
            : 'Vendor';

        $phone = trim((string) ($authUser['phone'] ?? ''));

        $response = $this->paymob->createIntention(
            $amountCents,
            'EGP',
            $merchantReference,
            $email,
            $firstName,
            $lastName,
            $phone
        );

        $intentionId = trim((string) ($response['id'] ?? ''));
        $clientSecret = trim((string) ($response['client_secret'] ?? ''));
        $orderId = trim((string) (
            $response['intention_order_id']
            ?? $response['order']['id']
            ?? ''
        ));

        if (
            $intentionId === ''
            || $clientSecret === ''
            || $orderId === ''
        ) {
            throw new RuntimeException(
                'Paymob returned incomplete intention data',
                502
            );
        }

        $checkoutUrl = $this->paymob->getCheckoutUrl($clientSecret);

        if (!is_string($checkoutUrl) || trim($checkoutUrl) === '') {
            throw new RuntimeException(
                'Failed to generate Paymob checkout URL',
                502
            );
        }

        // Save intention details in the advertisement attempt.
        $stmt = $db->prepare("
            UPDATE store_advertisement_payment_attempts
            SET gateway_intention_id = ?,
                gateway_order_id = ?
            WHERE attempt_id = ?
              AND payment_status = 'PENDING'
        ");

        $stmt->execute([
            $intentionId,
            $orderId,
            $attemptId,
        ]);

        if ($stmt->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to save advertisement Paymob intention',
                500
            );
        }

        return [
            'rental_id' => $rentalId,
            'subscription_id' => (int) $subscription['subscription_id'],
            'ad_payment_id' => $adPaymentId,
            'attempt_id' => $attemptId,
            'amount' => $amount,
            'currency' => 'EGP',
            'gateway' => 'paymob',
            'merchant_reference' => $merchantReference,
            'intention_id' => $intentionId,
            'intention_order_id' => $orderId,
            'checkout_url' => $checkoutUrl,
        ];

    } catch (\Throwable $e) {

        // Reset only this advertisement payment attempt.
        try {
            $db->beginTransaction();

            $stmt = $db->prepare("
                SELECT payment_status
                FROM store_advertisement_payments
                WHERE ad_payment_id = ?
                FOR UPDATE
            ");
            $stmt->execute([$adPaymentId]);
            $parent = $stmt->fetch(PDO::FETCH_ASSOC);

            $stmt = $db->prepare("
                SELECT payment_status
                FROM store_advertisement_payment_attempts
                WHERE attempt_id = ?
                FOR UPDATE
            ");
            $stmt->execute([$attemptId]);
            $attempt = $stmt->fetch(PDO::FETCH_ASSOC);

            if (
                $attempt &&
                strtoupper($attempt['payment_status']) === 'PENDING'
            ) {
                $stmt = $db->prepare("
                    UPDATE store_advertisement_payment_attempts
                    SET payment_status = 'FAILED'
                    WHERE attempt_id = ?
                      AND payment_status = 'PENDING'
                ");
                $stmt->execute([$attemptId]);
            }

            if (
                $parent &&
                strtoupper($parent['payment_status']) === 'PENDING'
            ) {
                $stmt = $db->prepare("
                    UPDATE store_advertisement_payments
                    SET payment_status = 'UNPAID',
                        payment_method_id = NULL,
                        gateway_name = NULL,
                        transaction_reference = NULL
                    WHERE ad_payment_id = ?
                      AND payment_status = 'PENDING'
                ");
                $stmt->execute([$adPaymentId]);
            }

            $db->commit();

        } catch (\Throwable $cleanupError) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }

            error_log(
                'Advertisement payment cleanup failed: ' .
                $cleanupError->getMessage()
            );
        }

        throw $e;
    }
}

    /**
 * Mark rent payment as PAID and activate rental/store assignment.
 *
 * All operations run inside one database transaction.
 * Repeated successful webhooks can safely complete unfinished activation.
 */
/**
 * The lease starts on the day of payment as the calendar shows it in the mall
 * (Cairo). The server clock is UTC, so just after midnight its date is a day behind.
 */
public static function leaseStartDate(string $paidAt): string
{
    return (new \DateTimeImmutable($paidAt))
        ->setTimezone(new \DateTimeZone('Africa/Cairo'))
        ->format('Y-m-d');
}

public function markRentPaymentAsPaidByOrderId(
    string $orderId,
    string $transactionId
): bool {

    $orderId = trim($orderId);
    $transactionId = trim($transactionId);

    if ($orderId === '' || $transactionId === '') {
        throw new RuntimeException(
            'Invalid Paymob order or transaction ID',
            422
        );
    }

    $db = Database::connection();

    try {
        

$db->beginTransaction();

/*
 * 1. Read identifiers without locking.
 */
$lookupStmt = $db->prepare(
    "SELECT
        a.attempt_id,
        a.rent_payment_id,
        rp.rental_id
     FROM vendor_store_rent_payment_attempts a
     INNER JOIN vendor_store_rent_payments rp
        ON rp.rent_payment_id = a.rent_payment_id
     WHERE a.transaction_reference = :order_id
       AND a.gateway_name = 'paymob'
     LIMIT 1"
);

$lookupStmt->execute([
    'order_id' => $orderId,
]);

$lookup = $lookupStmt->fetch(PDO::FETCH_ASSOC);

if (!$lookup) {
    $db->commit();
    return false;
}

$attemptId = (int) $lookup['attempt_id'];
$rentPaymentId = (int) $lookup['rent_payment_id'];
$rentalId = (int) $lookup['rental_id'];

if ($rentalId <= 0) {
    throw new RuntimeException(
        'Invalid rental ID for rent payment',
        422
    );
}

/*
 * 2. Lock rental FIRST.
 */
$rentalStmt = $db->prepare(
    "SELECT *
     FROM vendor_store_rentals
     WHERE rental_id = ?
     LIMIT 1
     FOR UPDATE"
);

$rentalStmt->execute([$rentalId]);

$rental = $rentalStmt->fetch(PDO::FETCH_ASSOC);

if (!$rental) {
    throw new RuntimeException(
        'Rental record not found',
        404
    );
}
$storeId = (int) $rental['store_id'];
$vendorId = (int) $rental['Vendors_com_id'];

/*
 * 3. Lock parent payment SECOND.
 */
$parentStmt = $db->prepare(
    "SELECT
        rent_payment_id,
        payment_status,
        rental_id,
        advertisement_amount
     FROM vendor_store_rent_payments
     WHERE rent_payment_id = ?
       AND rental_id = ?
     LIMIT 1
     FOR UPDATE"
);

$parentStmt->execute([
    $rentPaymentId,
    $rentalId
]);

$parentPayment = $parentStmt->fetch(PDO::FETCH_ASSOC);

if (!$parentPayment) {
    throw new RuntimeException(
        'Parent rent payment not found',
        404
    );
}

/*
 * 4. Lock attempt THIRD and verify identity.
 */
$attemptStmt = $db->prepare(
    "SELECT *
     FROM vendor_store_rent_payment_attempts
     WHERE attempt_id = ?
       AND rent_payment_id = ?
       AND transaction_reference = ?
       AND gateway_name = 'paymob'
     LIMIT 1
     FOR UPDATE"
);

$attemptStmt->execute([
    $attemptId,
    $rentPaymentId,
    $orderId
]);

$attempt = $attemptStmt->fetch(PDO::FETCH_ASSOC);

if (!$attempt) {
    throw new RuntimeException(
        'Rent payment attempt could not be verified',
        404
    );
}

/*
 * Repeated successful webhook.
 */
$attemptStatus = strtoupper(
    trim((string) ($attempt['payment_status'] ?? ''))
);

if ($attemptStatus === 'PAID') {

    if (
        (string) ($attempt['gateway_transaction_id'] ?? '')
        !== $transactionId
    ) {
        throw new RuntimeException(
            'Transaction ID does not match the successful payment attempt',
            409
        );
    }

    $db->commit();
    return true;
}


/*
 * Allow PENDING attempts, or FAILED attempts
 * only when Paymob confirms the exact same transaction.
 */
if (!in_array($attemptStatus, ['PENDING', 'FAILED'], true)) {
    throw new RuntimeException(
        'This payment attempt cannot be marked as paid',
        409
    );
}

/*
 * A FAILED attempt can be recovered only if
 * its original Paymob transaction ID matches.
 */
if ($attemptStatus === 'FAILED') {

    $failedTransactionId = trim(
        (string) ($attempt['gateway_transaction_id'] ?? '')
    );

    if (
        $failedTransactionId === '' ||
        $failedTransactionId !== $transactionId
    ) {
        throw new RuntimeException(
            'Transaction ID does not match the failed payment attempt',
            409
        );
    }
}

/*
 * A PENDING attempt must belong to a pending parent payment.
 * A FAILED attempt may be recovered while its parent is
 * PENDING or UNPAID.
 */
$parentPaymentStatus = strtoupper(
    trim((string) ($parentPayment['payment_status'] ?? ''))
);

if ($parentPaymentStatus === 'PAID') {
    throw new RuntimeException(
        'This rent period has already been paid by another attempt',
        409
    );
}

if (
    $attemptStatus === 'PENDING' &&
    $parentPaymentStatus !== 'PENDING'
) {
    throw new RuntimeException(
        'Rent payment is not available for payment',
        409
    );
}

if (
    $attemptStatus === 'FAILED' &&
    !in_array($parentPaymentStatus, ['PENDING', 'UNPAID'], true)
) {
    throw new RuntimeException(
        'Failed payment cannot be recovered in the current payment state',
        409
    );
}

/*
 * A failed attempt can be recovered only when
 * no newer pending attempt exists for this period.
 */
if ($attemptStatus === 'FAILED') {

    $pendingAttemptStmt = $db->prepare(
        "SELECT attempt_id
         FROM vendor_store_rent_payment_attempts
         WHERE rent_payment_id = :payment_id
           AND attempt_id <> :attempt_id
           AND payment_status = 'PENDING'
         LIMIT 1
         FOR UPDATE"
    );

    $pendingAttemptStmt->execute([
        'payment_id' => $rentPaymentId,
        'attempt_id' => $attemptId,
    ]);

    if ($pendingAttemptStmt->fetch()) {
        throw new RuntimeException(
            'Another payment attempt is still pending for this rent period',
            409
        );
    }
}

/*
 * Extra protection: make sure no other attempt
 * has already successfully paid this rent period.
 */
$otherPaidStmt = $db->prepare(
    "SELECT attempt_id
     FROM vendor_store_rent_payment_attempts
     WHERE rent_payment_id = :payment_id
     AND attempt_id <> :attempt_id
     AND payment_status = 'PAID'
     LIMIT 1
     FOR UPDATE"
);

$otherPaidStmt->execute([
    'payment_id' => $rentPaymentId,
    'attempt_id' => $attemptId,
]);

if ($otherPaidStmt->fetch()) {
    throw new RuntimeException(
        'Another payment attempt has already paid this rent period',
        409
    );
}


$rentalStatus = strtoupper(
    trim((string) ($rental['rental_status'] ?? ''))
);

$previousEndDate = trim(
    (string) ($rental['end_date'] ?? '')
);

$isFirstPayment =
    $rentalStatus === 'APPROVED' &&
    $previousEndDate === '';

$isRenewal =
    $rentalStatus === 'ACTIVE' &&
    $previousEndDate !== '';

if (!$isFirstPayment && !$isRenewal) {
    throw new RuntimeException(
        'Rental is not eligible for this payment confirmation',
        409
    );
}

$paidAt = date('Y-m-d H:i:s');

/*
 * Add one calendar month without overflowing
 * dates such as January 31.
 */
$addMonthsClamped = static function (
    string $date,
    int $months
): string {

    $dateObject = new \DateTimeImmutable($date);

    $year = (int) $dateObject->format('Y');
    $month = (int) $dateObject->format('n');
    $day = (int) $dateObject->format('j');

    $targetMonth = $month + $months;

    $year += intdiv($targetMonth - 1, 12);
    $month = (($targetMonth - 1) % 12) + 1;

    $firstDay = new \DateTimeImmutable(
        sprintf('%04d-%02d-01', $year, $month)
    );

    $lastDay = (int) $firstDay
        ->modify('last day of this month')
        ->format('j');

    return sprintf(
        '%04d-%02d-%02d',
        $year,
        $month,
        min($day, $lastDay)
    );
};

/*
 * Calculate contract period.
 */
if ($isFirstPayment) {

    // Contract starts on the successful payment date.
    $contractStartDate = self::leaseStartDate($paidAt);

    $periodStartDate = $contractStartDate;

} else {

    // Renewal starts immediately after the previous period.
    $contractStartDate = substr(
        (string) $rental['start_date'],
        0,
        10
    );

    $periodStartDate = (
        new \DateTimeImmutable($previousEndDate)
    )->modify('+1 day')->format('Y-m-d');
}

$anchorDate = new \DateTimeImmutable($contractStartDate);
$currentPeriodDate = new \DateTimeImmutable($periodStartDate);

$monthOffset =
    ((int) $currentPeriodDate->format('Y')
        - (int) $anchorDate->format('Y')) * 12
    +
    ((int) $currentPeriodDate->format('n')
        - (int) $anchorDate->format('n'));

$nextPeriodStart = $addMonthsClamped(
    $contractStartDate,
    $monthOffset + 1
);

$contractEndDate = (
    new \DateTimeImmutable($nextPeriodStart)
)->modify('-1 day')->format('Y-m-d');

/*
 * Vendor access continues through the 3-day grace period.
 */
$assignmentEndDate = (
    new \DateTimeImmutable($contractEndDate)
)->modify('+3 days')->format('Y-m-d') . ' 23:59:59';

/*
 * Lock/check the next invoice BEFORE locking store,
 * assignment, or advertisement subscription.
 */
$nextPaymentStmt = $db->prepare("
    SELECT rent_payment_id
    FROM vendor_store_rent_payments
    WHERE rental_id = :rental_id
      AND billing_period = :billing_period
    LIMIT 1
    FOR UPDATE
");

$nextPaymentStmt->execute([
    'rental_id' => $rentalId,
    'billing_period' => $nextPeriodStart,
]);

$nextPaymentExists = (bool) $nextPaymentStmt->fetch(PDO::FETCH_ASSOC);

        /*
         * 3. Lock store row.
         * This also serializes concurrent activation attempts
         * for the same store.
         */
        $stmt = $db->prepare(
            "SELECT *
             FROM shop_vendors_stores
             WHERE store_id = :store_id
             LIMIT 1
             FOR UPDATE"
        );

        $stmt->execute([
            'store_id' => $storeId,
        ]);

        $store = $stmt->fetch();

        if (!$store) {
            throw new RuntimeException(
                "Store {$storeId} not found",
                404
            );
        }

        /*
         * 4. Find active assignment for this store
         */
        $stmt = $db->prepare(
            "SELECT *
             FROM shop_store_vendor_assignments
             WHERE store_id = :store_id
             AND assignment_status = 'ACTIVE'
             LIMIT 1
             FOR UPDATE"
        );

        $stmt->execute([
            'store_id' => $storeId,
        ]);

        $assignment = $stmt->fetch();

        if ($assignment) {

            if (
                (int) $assignment['Vendors_com_id'] !== $vendorId
            ) {
                throw new RuntimeException(
                    'Store is already assigned to another vendor',
                    409
                );
            }

        } else {

        $assignmentStartDate = $isFirstPayment
    ? $paidAt
    : $contractStartDate . ' 00:00:00';

            /*
             * Create assignment if it does not exist
             */
           $assignmentCreated = $this->assignment->create([
    'store_id' => $storeId,
    'Vendors_com_id' => $vendorId,
    'assignment_status' => 'ACTIVE',
    'start_date' => $assignmentStartDate,
    'end_date' => $assignmentEndDate,
]);

            if (!$assignmentCreated) {
                throw new RuntimeException(
                    'Failed to create store assignment',
                    500
                );
            }

            /*
             * Retrieve newly created assignment
             */
            $assignment = $this->assignment
                ->where('store_id', '=', $storeId)
                ->where('Vendors_com_id', '=', $vendorId)
                ->where('assignment_status', '=', 'ACTIVE')
                ->orderBy('assignment_id', 'DESC')
                ->first();

            if (!$assignment) {
                throw new RuntimeException(
                    'Assignment was created but could not be retrieved',
                    500
                );
            }
        }

        $assignmentId = (int) $assignment['assignment_id'];
        /*
 * Update assignment dates.
 * For renewal, preserve the original assignment start date.
 */
$assignmentData = [
    'end_date' => $assignmentEndDate,
];

if ($isFirstPayment) {
    $assignmentData['start_date'] = $paidAt;
}

$assignmentUpdated = $this->assignment->update(
    $assignmentId,
    $assignmentData
);

if (!$assignmentUpdated) {
    throw new RuntimeException(
        'Failed to update store assignment dates',
        500
    );
}

        /*
 * 5. Mark payment attempt as PAID
 */
$attemptUpdated = $this->rentPaymentAttempt->update(
    $attemptId,
    [
        'payment_status' => 'PAID',
        'gateway_transaction_id' => $transactionId,
    ]
);

if (!$attemptUpdated) {
    throw new RuntimeException(
        'Failed to update rent payment attempt',
        500
    );
}

/*
 * 6. Update parent rent payment
 */
$paymentUpdated = $this->rentPayment->update(
    $rentPaymentId,
    [
    'payment_status' => 'PAID',
    'payment_method_id' => $attempt['payment_method_id'],
    'billing_period' => $periodStartDate,
    'due_date' => $periodStartDate,
    'paid_at' => $paidAt,
]
);

if (!$paymentUpdated) {
    throw new RuntimeException(
        'Failed to update rent payment status',
        500
    );
}

        /*
         * 6. Activate rental and link assignment
         */
        $rentalUpdated = $this->rental->update(
            $rentalId,
            [
    'rental_status' => 'ACTIVE',
    'assignment_id' => $assignmentId,
    'start_date' => $contractStartDate,
    'end_date' => $contractEndDate,
]
        );

        if (!$rentalUpdated) {
            throw new RuntimeException(
                'Failed to activate rental',
                500
            );
        }

        /*
         * 7. Mark store as occupied
         */
        $storeUpdated = $this->store->update(
            $storeId,
            [
                'store_status' => 'OCCUPIED',
            ]
        );

        if (!$storeUpdated) {
            throw new RuntimeException(
                'Failed to update store status',
                500
            );
        }



        
/*
 * 8. Create the next monthly rent payment.
 * Rent invoices are independent from advertisement payments.
 */

if (!$nextPaymentExists) {

    $nextRentAmount = (float) $rental['monthly_rent'];

    $nextPaymentCreated = $this->rentPayment->create([
        'rental_id' => $rentalId,
        'billing_period' => $nextPeriodStart,
        'due_date' => $nextPeriodStart,

        'rent_amount' => $nextRentAmount,
        'advertisement_amount' => 0.00,
        'amount' => $nextRentAmount,

        'currency_type_id' => $rental['currency_type_id'],
        'payment_status' => 'UNPAID',
        'payment_method_id' => $attempt['payment_method_id'],
    ]);

    if (!$nextPaymentCreated) {
        throw new RuntimeException(
            'Failed to create the next monthly rent payment',
            500
        );
    }
}

/*
 * 9. Notify vendor about successful rent payment.
 */
$notificationService = new NotificationService();

$notificationService->create([
    'recipient_type' => 'VENDOR',
    'recipient_id' => $vendorId,

    'notification_type' => 'RENT_PAYMENT_PAID',

    'title' => 'تم تأكيد دفع الإيجار',

    'message' => sprintf(
        'تم تأكيد دفع إيجار المتجر بنجاح للفترة من %s إلى %s.',
        $periodStartDate,
        $contractEndDate
    ),

    'related_type' => 'RENTAL',
    'related_id' => $rentalId,

    'event_key' => sprintf(
        'RENT_PAYMENT_PAID_VENDOR_%d_PAYMENT_%d',
        $vendorId,
        $rentPaymentId
    ),
]);

        $db->commit();

        return true;

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

   /**
 * Mark a specific rent payment attempt as FAILED.
 * The parent rent payment remains UNPAID to allow retry.
 */

public function markRentPaymentAsFailedByOrderId(
    string $orderId,
    string $transactionId
): bool {

    $orderId = trim($orderId);
    $transactionId = trim($transactionId);

    if ($orderId === '' || $transactionId === '') {
        return false;
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        /*
         * 1. Read the attempt identifiers without locking.
         * We need rent_payment_id before acquiring any row lock.
         */
        $lookupStmt = $db->prepare(
    "SELECT
        a.attempt_id,
        a.rent_payment_id,
        rp.rental_id
     FROM vendor_store_rent_payment_attempts a
     INNER JOIN vendor_store_rent_payments rp
        ON rp.rent_payment_id = a.rent_payment_id
     WHERE a.transaction_reference = :order_id
     AND a.gateway_name = 'paymob'
     LIMIT 1"
);

        $lookupStmt->execute([
            'order_id' => $orderId,
        ]);

        $lookup = $lookupStmt->fetch(PDO::FETCH_ASSOC);

if (!$lookup) {
    $db->commit();
    return false;
}

$attemptId = (int) $lookup['attempt_id'];
$rentPaymentId = (int) $lookup['rent_payment_id'];
$rentalId = (int) $lookup['rental_id'];

if (
    $attemptId <= 0 ||
    $rentPaymentId <= 0 ||
    $rentalId <= 0
) {
    throw new RuntimeException('Invalid rent payment identifiers', 422);
}

        /*
 * 2. Lock rental FIRST.
 */
$rentalStmt = $db->prepare(
    "SELECT rental_id, Vendors_com_id
     FROM vendor_store_rentals
     WHERE rental_id = :rental_id
     LIMIT 1
     FOR UPDATE"
);

$rentalStmt->execute([
    'rental_id' => $rentalId,
]);

$rental = $rentalStmt->fetch();

if (!$rental) {
    throw new RuntimeException('Rental not found', 404);
}

$vendorId = (int) $rental['Vendors_com_id'];

if ($vendorId <= 0) {
    throw new RuntimeException('Rental vendor not found', 404);
}

/*
 * 3. Lock parent rent payment SECOND.
 */
$parentStmt = $db->prepare(
    "SELECT rent_payment_id, payment_status, rental_id
     FROM vendor_store_rent_payments
     WHERE rent_payment_id = :rent_payment_id
     AND rental_id = :rental_id
     LIMIT 1
     FOR UPDATE"
);

$parentStmt->execute([
    'rent_payment_id' => $rentPaymentId,
    'rental_id' => $rentalId,
]);

$parentPayment = $parentStmt->fetch();

if (!$parentPayment) {
    throw new RuntimeException('Parent rent payment not found', 404);
}

        /*
         * 3. Lock the specific attempt SECOND.
         * Revalidate its identifiers after acquiring the lock.
         */
        $attemptStmt = $db->prepare(
            "SELECT *
             FROM vendor_store_rent_payment_attempts
             WHERE attempt_id = :attempt_id
             AND rent_payment_id = :rent_payment_id
             AND transaction_reference = :order_id
             AND gateway_name = 'paymob'
             LIMIT 1
             FOR UPDATE"
        );

        $attemptStmt->execute([
            'attempt_id' => $attemptId,
            'rent_payment_id' => $rentPaymentId,
            'order_id' => $orderId,
        ]);

        $attempt = $attemptStmt->fetch();

        if (!$attempt) {
            $db->commit();
            return false;
        }

        $attemptStatus = strtoupper(
            trim((string) ($attempt['payment_status'] ?? ''))
        );

        /*
         * Never downgrade a successful attempt.
         */
        if ($attemptStatus === 'PAID') {
            if (
                (string) $attempt['gateway_transaction_id'] !== $transactionId
            ) {
                throw new RuntimeException(
                    'Transaction ID does not match the successful payment attempt',
                    409
                );
            }

            $db->commit();
            return true;
        }

        /*
         * Repeated failed webhook.
         */
        if ($attemptStatus === 'FAILED') {
            if (
                (string) $attempt['gateway_transaction_id'] !== $transactionId
            ) {
                throw new RuntimeException(
                    'Transaction ID does not match the failed payment attempt',
                    409
                );
            }

            $db->commit();
            return true;
        }

        if ($attemptStatus !== 'PENDING') {
            throw new RuntimeException(
                'This payment attempt cannot be marked as failed',
                409
            );
        }

        $parentStatus = strtoupper(
    trim((string) ($parentPayment['payment_status'] ?? ''))
);

/*
 * Never fail an attempt if the parent payment is already paid.
 */
if ($parentStatus === 'PAID') {
    $db->commit();
    return true;
}

        /*
         * 4. Mark this attempt as FAILED.
         */
        $updated = $this->rentPaymentAttempt->update(
            $attemptId,
            [
                'payment_status' => 'FAILED',
                'gateway_transaction_id' => $transactionId,
            ]
        );

        if (!$updated) {
            throw new RuntimeException(
                'Failed to update rent payment attempt',
                500
            );
        }

        /*
         * 5. Release the parent only if no other attempt is pending.
         */
        if ($parentStatus === 'PENDING') {

            $pendingStmt = $db->prepare(
                "SELECT attempt_id
                 FROM vendor_store_rent_payment_attempts
                 WHERE rent_payment_id = :rent_payment_id
                 AND payment_status = 'PENDING'
                 LIMIT 1
                 FOR UPDATE"
            );

            $pendingStmt->execute([
                'rent_payment_id' => $rentPaymentId,
            ]);

            $otherPendingAttempt = $pendingStmt->fetch();

            if (!$otherPendingAttempt) {

                $parentUpdated = $this->rentPayment->update(
                    $rentPaymentId,
                    [
                        'payment_status' => 'UNPAID',
                    ]
                );

                if (!$parentUpdated) {
                    throw new RuntimeException(
                        'Failed to reset parent rent payment status',
                        500
                    );
                }
            }
        }

        /*
 * 6. Notify vendor about failed payment attempt.
 * This runs only for a newly failed attempt.
 */

if ($vendorId <= 0) {
    throw new RuntimeException(
        'Rental vendor not found',
        404
    );
}

$notificationService = new NotificationService();

$notificationService->create([
    'recipient_type' => 'VENDOR',
    'recipient_id' => $vendorId,

    'notification_type' => 'RENT_PAYMENT_FAILED',

    'title' => 'فشل دفع الإيجار',

    'message' =>
        'تعذر تأكيد عملية دفع الإيجار. يمكنك إعادة المحاولة من صفحة إدارة الإيجار.',

    'related_type' => 'RENTAL',
    'related_id' => $rentalId,

    'event_key' => sprintf(
        'RENT_PAYMENT_FAILED_VENDOR_%d_ATTEMPT_%d',
        $vendorId,
        $attemptId
    ),
]);

        $db->commit();

        return true;

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}


public function markAdvertisementPaymentAsPaidByOrderId(
    string $orderId,
    string $transactionId
): bool {

    $orderId = trim($orderId);
    $transactionId = trim($transactionId);

    if ($orderId === '' || $transactionId === '') {
        throw new RuntimeException(
            'Invalid advertisement order or transaction ID',
            422
        );
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // 1. Find identifiers without locking.
        $lookupStmt = $db->prepare("
            SELECT
                a.attempt_id,
                a.ad_payment_id,
                p.subscription_id
            FROM store_advertisement_payment_attempts a
            INNER JOIN store_advertisement_payments p
                ON p.ad_payment_id = a.ad_payment_id
            WHERE a.transaction_reference = ?
              AND a.gateway_name = 'paymob'
            LIMIT 1
        ");

        $lookupStmt->execute([$orderId]);
        $lookup = $lookupStmt->fetch(PDO::FETCH_ASSOC);

        if (!$lookup) {
            throw new RuntimeException(
                'Advertisement payment attempt not found',
                404
            );
        }

        $attemptId = (int) $lookup['attempt_id'];
        $adPaymentId = (int) $lookup['ad_payment_id'];
        $subscriptionId = (int) $lookup['subscription_id'];

        // 2. Lock subscription.
        $subscriptionStmt = $db->prepare("
            SELECT *
            FROM store_advertisement_subscriptions
            WHERE subscription_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $subscriptionStmt->execute([$subscriptionId]);
        $subscription = $subscriptionStmt->fetch(PDO::FETCH_ASSOC);

        if (!$subscription) {
            throw new RuntimeException(
                'Advertisement subscription not found',
                404
            );
        }

        // 3. Lock advertisement invoice.
        $paymentStmt = $db->prepare("
            SELECT *
            FROM store_advertisement_payments
            WHERE ad_payment_id = ?
              AND subscription_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $paymentStmt->execute([
            $adPaymentId,
            $subscriptionId
        ]);

        $payment = $paymentStmt->fetch(PDO::FETCH_ASSOC);

        if (!$payment) {
            throw new RuntimeException(
                'Advertisement invoice not found',
                404
            );
        }

        // 4. Lock and verify payment attempt.
        $attemptStmt = $db->prepare("
            SELECT *
            FROM store_advertisement_payment_attempts
            WHERE attempt_id = ?
              AND ad_payment_id = ?
              AND transaction_reference = ?
              AND gateway_name = 'paymob'
            LIMIT 1
            FOR UPDATE
        ");

        $attemptStmt->execute([
            $attemptId,
            $adPaymentId,
            $orderId
        ]);

        $attempt = $attemptStmt->fetch(PDO::FETCH_ASSOC);

        if (!$attempt) {
            throw new RuntimeException(
                'Advertisement payment attempt could not be verified',
                404
            );
        }

        $attemptStatus = strtoupper(
            trim((string) ($attempt['payment_status'] ?? ''))
        );

        $paymentStatus = strtoupper(
            trim((string) ($payment['payment_status'] ?? ''))
        );

        $subscriptionStatus = strtoupper(
            trim((string) ($subscription['subscription_status'] ?? ''))
        );

        // Repeated successful webhook: idempotent.
        if ($attemptStatus === 'PAID') {

            if (
                (string) ($attempt['gateway_transaction_id'] ?? '')
                    !== $transactionId ||
                $paymentStatus !== 'PAID' ||
                $subscriptionStatus !== 'ACTIVE'
            ) {
                throw new RuntimeException(
                    'Advertisement payment state does not match the successful transaction',
                    409
                );
            }

            $db->commit();
            return true;
        }

        if (!in_array($attemptStatus, ['PENDING', 'FAILED'], true)) {
            throw new RuntimeException(
                'Advertisement payment attempt cannot be marked as paid',
                409
            );
        }

        // Recover a failed attempt only if no transaction was recorded
// or the callback belongs to the same original transaction.
if ($attemptStatus === 'FAILED') {
    $failedTransactionId = trim(
        (string) ($attempt['gateway_transaction_id'] ?? '')
    );

    if (
        $failedTransactionId !== '' &&
        $failedTransactionId !== $transactionId
    ) {
        throw new RuntimeException(
            'Transaction ID does not match the failed advertisement attempt',
            409
        );
    }
}

        if ($paymentStatus === 'PAID') {
            throw new RuntimeException(
                'Advertisement invoice has already been paid by another attempt',
                409
            );
        }

        if (
            $attemptStatus === 'PENDING' &&
            $paymentStatus !== 'PENDING'
        ) {
            throw new RuntimeException(
                'Advertisement invoice is not pending',
                409
            );
        }

        if (
            $attemptStatus === 'FAILED' &&
            !in_array($paymentStatus, ['PENDING', 'UNPAID'], true)
        ) {
            throw new RuntimeException(
                'Failed advertisement payment cannot be recovered',
                409
            );
        }

        if ($subscriptionStatus !== 'PENDING_PAYMENT') {
            throw new RuntimeException(
                'Advertisement subscription is not awaiting payment',
                409
            );
        }

        // Prevent another attempt from paying the same invoice.
        $otherPaidStmt = $db->prepare("
            SELECT attempt_id
            FROM store_advertisement_payment_attempts
            WHERE ad_payment_id = ?
              AND attempt_id <> ?
              AND payment_status = 'PAID'
            LIMIT 1
            FOR UPDATE
        ");

        $otherPaidStmt->execute([
            $adPaymentId,
            $attemptId
        ]);

        if ($otherPaidStmt->fetch()) {
            throw new RuntimeException(
                'Another attempt has already paid this advertisement invoice',
                409
            );
        }

        $paidAt = date('Y-m-d H:i:s');

        // Add one calendar month without overflowing month-end dates.
        $startDate = new \DateTimeImmutable($paidAt);

        $year = (int) $startDate->format('Y');
        $month = (int) $startDate->format('n');
        $day = (int) $startDate->format('j');

        $targetMonth = $month + 1;
        $year += intdiv($targetMonth - 1, 12);
        $month = (($targetMonth - 1) % 12) + 1;

        $firstDay = new \DateTimeImmutable(
            sprintf('%04d-%02d-01', $year, $month)
        );

        $lastDay = (int) $firstDay
            ->modify('last day of this month')
            ->format('j');

        $endsAt = sprintf(
            '%04d-%02d-%02d %s',
            $year,
            $month,
            min($day, $lastDay),
            $startDate->format('H:i:s')
        );

        // 5. Mark attempt as PAID.
        $updateAttempt = $db->prepare("
            UPDATE store_advertisement_payment_attempts
            SET payment_status = 'PAID',
                gateway_transaction_id = ?
            WHERE attempt_id = ?
              AND payment_status IN ('PENDING', 'FAILED')
        ");

        $updateAttempt->execute([
            $transactionId,
            $attemptId
        ]);

        if ($updateAttempt->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to update advertisement payment attempt',
                500
            );
        }

        // 6. Mark advertisement invoice as PAID.
        $updatePayment = $db->prepare("
            UPDATE store_advertisement_payments
            SET payment_status = 'PAID',
                payment_method_id = ?,
                gateway_name = 'paymob',
                gateway_transaction_id = ?,
                paid_at = ?
            WHERE ad_payment_id = ?
              AND payment_status IN ('PENDING', 'UNPAID')
        ");

        $updatePayment->execute([
            $attempt['payment_method_id'],
            $transactionId,
            $paidAt,
            $adPaymentId
        ]);

        if ($updatePayment->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to update advertisement invoice',
                500
            );
        }

        // 7. Activate advertisement subscription for one month.
        $activateSubscription = $db->prepare("
            UPDATE store_advertisement_subscriptions
            SET subscription_status = 'ACTIVE',
                starts_at = ?,
                ends_at = ?
            WHERE subscription_id = ?
              AND subscription_status = 'PENDING_PAYMENT'
        ");

        $activateSubscription->execute([
            $paidAt,
            $endsAt,
            $subscriptionId
        ]);

        if ($activateSubscription->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to activate advertisement subscription',
                500
            );
        }

        $db->commit();

        return true;

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}

public function markAdvertisementPaymentAsFailedByOrderId(
    string $orderId,
    string $transactionId
): bool {

    $orderId = trim($orderId);
    $transactionId = trim($transactionId);

    if ($orderId === '' || $transactionId === '') {
        throw new RuntimeException(
            'Invalid advertisement order or transaction ID',
            422
        );
    }

    $db = Database::connection();

    try {
        $db->beginTransaction();

        // 1. Find identifiers.
        $lookupStmt = $db->prepare("
            SELECT
                a.attempt_id,
                a.ad_payment_id,
                p.subscription_id
            FROM store_advertisement_payment_attempts a
            INNER JOIN store_advertisement_payments p
                ON p.ad_payment_id = a.ad_payment_id
            WHERE a.transaction_reference = ?
              AND a.gateway_name = 'paymob'
            LIMIT 1
        ");

        $lookupStmt->execute([$orderId]);
        $lookup = $lookupStmt->fetch(PDO::FETCH_ASSOC);

        if (!$lookup) {
            throw new RuntimeException(
                'Advertisement payment attempt not found',
                404
            );
        }

        $attemptId = (int) $lookup['attempt_id'];
        $adPaymentId = (int) $lookup['ad_payment_id'];
        $subscriptionId = (int) $lookup['subscription_id'];

        // 2. Lock subscription.
        $subscriptionStmt = $db->prepare("
            SELECT subscription_id, subscription_status
            FROM store_advertisement_subscriptions
            WHERE subscription_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $subscriptionStmt->execute([$subscriptionId]);
        $subscription = $subscriptionStmt->fetch(PDO::FETCH_ASSOC);

        if (!$subscription) {
            throw new RuntimeException(
                'Advertisement subscription not found',
                404
            );
        }

        // 3. Lock invoice.
        $paymentStmt = $db->prepare("
            SELECT ad_payment_id, payment_status
            FROM store_advertisement_payments
            WHERE ad_payment_id = ?
              AND subscription_id = ?
            LIMIT 1
            FOR UPDATE
        ");

        $paymentStmt->execute([
            $adPaymentId,
            $subscriptionId
        ]);

        $payment = $paymentStmt->fetch(PDO::FETCH_ASSOC);

        if (!$payment) {
            throw new RuntimeException(
                'Advertisement invoice not found',
                404
            );
        }

        // 4. Lock attempt.
        $attemptStmt = $db->prepare("
            SELECT *
            FROM store_advertisement_payment_attempts
            WHERE attempt_id = ?
              AND ad_payment_id = ?
              AND transaction_reference = ?
              AND gateway_name = 'paymob'
            LIMIT 1
            FOR UPDATE
        ");

        $attemptStmt->execute([
            $attemptId,
            $adPaymentId,
            $orderId
        ]);

        $attempt = $attemptStmt->fetch(PDO::FETCH_ASSOC);

        if (!$attempt) {
            throw new RuntimeException(
                'Advertisement payment attempt could not be verified',
                404
            );
        }

        $attemptStatus = strtoupper(
            trim((string) ($attempt['payment_status'] ?? ''))
        );

        $paymentStatus = strtoupper(
            trim((string) ($payment['payment_status'] ?? ''))
        );

        // Repeated failure webhook.
        if ($attemptStatus === 'FAILED') {

        if (
    strtoupper($subscription['subscription_status']) !== 'PENDING_PAYMENT'
) {
    throw new RuntimeException(
        'Advertisement subscription is not awaiting payment',
        409
    );
}

            if (
                (string) ($attempt['gateway_transaction_id'] ?? '')
                    !== $transactionId
            ) {
                throw new RuntimeException(
                    'Transaction ID does not match the failed advertisement attempt',
                    409
                );
            }

            if ($paymentStatus !== 'UNPAID') {
                throw new RuntimeException(
                    'Advertisement invoice is not in the expected retry state',
                    409
                );
            }

            $db->commit();
            return true;
        }

        if ($attemptStatus !== 'PENDING') {
            throw new RuntimeException(
                'Advertisement payment attempt cannot be marked as failed',
                409
            );
        }

        if ($paymentStatus !== 'PENDING') {
            throw new RuntimeException(
                'Advertisement invoice is not pending',
                409
            );
        }

        // 5. Mark this attempt as FAILED.
        $updateAttempt = $db->prepare("
            UPDATE store_advertisement_payment_attempts
            SET payment_status = 'FAILED',
                gateway_transaction_id = ?
            WHERE attempt_id = ?
              AND payment_status = 'PENDING'
        ");

        $updateAttempt->execute([
            $transactionId,
            $attemptId
        ]);

        if ($updateAttempt->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to update advertisement payment attempt',
                500
            );
        }

        // 6. Return invoice to UNPAID so vendor can retry.
        $updatePayment = $db->prepare("
            UPDATE store_advertisement_payments
            SET payment_status = 'UNPAID'
            WHERE ad_payment_id = ?
              AND payment_status = 'PENDING'
        ");

        $updatePayment->execute([$adPaymentId]);

        if ($updatePayment->rowCount() !== 1) {
            throw new RuntimeException(
                'Failed to reset advertisement invoice',
                500
            );
        }

        $db->commit();

        return true;

    } catch (\Throwable $e) {

        if ($db->inTransaction()) {
            $db->rollBack();
        }

        throw $e;
    }
}


/**
 * Process rental lifecycle notifications and expire rentals
 * after the 3-day grace period.
 */
public function expireOverdueRentals(): int
{
    $db = Database::connection();
    $expiredCount = 0;
    $notificationService = new NotificationService();

    /*
     * 1. Notify vendors exactly 3 days before contract end.
     * No FOR UPDATE here: these are read-only notification candidates.
     */
    $nearEndStmt = $db->prepare("
        SELECT
            r.rental_id,
            r.Vendors_com_id,
            r.end_date,
            s.shop_name
        FROM vendor_store_rentals r
        LEFT JOIN shop_vendors_stores s
            ON s.store_id = r.store_id
        WHERE r.rental_status = 'ACTIVE'
          AND r.end_date = DATE_ADD(CURDATE(), INTERVAL 3 DAY)
    ");

    $nearEndStmt->execute();

    foreach ($nearEndStmt->fetchAll(PDO::FETCH_ASSOC) as $rental) {
        $rentalId = (int) $rental['rental_id'];
        $vendorId = (int) $rental['Vendors_com_id'];

        if ($vendorId <= 0) {
            throw new RuntimeException(
                "Invalid vendor for rental {$rentalId}"
            );
        }

        $notificationService->create([
            'recipient_type' => 'VENDOR',
            'recipient_id' => $vendorId,
            'notification_type' => 'RENTAL_ENDING_SOON',
            'title' => 'تنبيه: اقتراب انتهاء الإيجار',
            'message' => sprintf(
                'متبقي 3 أيام على انتهاء عقد إيجار المحل %s، وتاريخ انتهاء العقد هو %s. يمكنك تجديد الإيجار لتجنب انتهاء التعاقد.',
                $rental['shop_name'] ?? 'المحل',
                $rental['end_date']
            ),
            'related_type' => 'RENTAL',
            'related_id' => $rentalId,
            'event_key' => sprintf(
                'RENTAL_ENDING_SOON_VENDOR_%d_RENTAL_%d',
                $vendorId,
                $rentalId
            ),
        ]);
    }

    /*
     * 2. Notify vendors when the grace period starts.
     * Grace period: end_date + 3 calendar days.
     */
    $graceStmt = $db->prepare("
        SELECT
            r.rental_id,
            r.Vendors_com_id,
            r.end_date,
            s.shop_name
        FROM vendor_store_rentals r
        LEFT JOIN shop_vendors_stores s
            ON s.store_id = r.store_id
        WHERE r.rental_status = 'ACTIVE'
          AND r.end_date IS NOT NULL
          AND r.end_date < CURDATE()
          AND DATE_ADD(r.end_date, INTERVAL 4 DAY) > NOW()
    ");

    $graceStmt->execute();

    foreach ($graceStmt->fetchAll(PDO::FETCH_ASSOC) as $rental) {
        $rentalId = (int) $rental['rental_id'];
        $vendorId = (int) $rental['Vendors_com_id'];

        if ($vendorId <= 0) {
            throw new RuntimeException(
                "Invalid vendor for rental {$rentalId}"
            );
        }

        $graceEndDate = (
            new \DateTimeImmutable($rental['end_date'])
        )->modify('+3 days')->format('Y-m-d');

        $notificationService->create([
            'recipient_type' => 'VENDOR',
            'recipient_id' => $vendorId,
            'notification_type' => 'RENTAL_GRACE_PERIOD',
            'title' => 'بدأت فترة السماح للإيجار',
            'message' => sprintf(
                'انتهى عقد إيجار المحل %s، وبدأت فترة السماح لمدة 3 أيام حتى %s. يرجى تجديد الإيجار قبل انتهاء المهلة.',
                $rental['shop_name'] ?? 'المحل',
                $graceEndDate
            ),
            'related_type' => 'RENTAL',
            'related_id' => $rentalId,
            'event_key' => sprintf(
                'RENTAL_GRACE_PERIOD_VENDOR_%d_RENTAL_%d',
                $vendorId,
                $rentalId
            ),
        ]);
    }

    /*
     * 3. Get expired rental IDs only.
     * Do not lock joined tables here.
     * Every rental will be revalidated inside its own transaction.
     */
    $candidateStmt = $db->prepare("
        SELECT rental_id
        FROM vendor_store_rentals
        WHERE rental_status = 'ACTIVE'
          AND end_date IS NOT NULL
          AND DATE_ADD(end_date, INTERVAL 4 DAY) <= NOW()
        ORDER BY rental_id ASC
    ");

    $candidateStmt->execute();

    $candidateRentals = $candidateStmt->fetchAll(PDO::FETCH_COLUMN);

    foreach ($candidateRentals as $candidateRentalId) {
        $rentalId = (int) $candidateRentalId;

        if ($rentalId <= 0) {
            continue;
        }

        try {
            $db->beginTransaction();

            /*
             * 4. Lock and revalidate rental FIRST.
             */
            $rentalStmt = $db->prepare("
                SELECT
                    rental_id,
                    store_id,
                    assignment_id,
                    Vendors_com_id,
                    rental_status,
                    end_date
                FROM vendor_store_rentals
                WHERE rental_id = ?
                LIMIT 1
                FOR UPDATE
            ");

            $rentalStmt->execute([$rentalId]);

            $rental = $rentalStmt->fetch(PDO::FETCH_ASSOC);

            if (!$rental) {
                $db->commit();
                continue;
            }

            if (
                strtoupper(trim((string) $rental['rental_status']))
                !== 'ACTIVE'
            ) {
                $db->commit();
                continue;
            }

            $endDate = trim((string) ($rental['end_date'] ?? ''));

            if ($endDate === '') {
                $db->commit();
                continue;
            }

            $expiryTimestamp = strtotime($endDate . ' +4 days');

            if (
                $expiryTimestamp === false ||
                $expiryTimestamp > time()
            ) {
                $db->commit();
                continue;
            }

            $storeId = (int) $rental['store_id'];
            $assignmentId = (int) ($rental['assignment_id'] ?? 0);
            $vendorId = (int) $rental['Vendors_com_id'];

            if ($storeId <= 0 || $assignmentId <= 0 || $vendorId <= 0) {
                throw new RuntimeException(
                    "Invalid store, assignment, or vendor for rental {$rentalId}"
                );
            }

            /*
             * 5. Lock all parent rent payments SECOND.
             * Keep the same parent-payment-before-attempt order
             * used by the Paymob callbacks.
             */
            $paymentsStmt = $db->prepare("
                SELECT rent_payment_id
                FROM vendor_store_rent_payments
                WHERE rental_id = ?
                ORDER BY rent_payment_id ASC
                FOR UPDATE
            ");

            $paymentsStmt->execute([$rentalId]);

            $paymentIds = $paymentsStmt->fetchAll(PDO::FETCH_COLUMN);

            /*
             * 6. Lock attempts THIRD, one payment at a time.
             * Preserve the 30-minute pending-attempt protection.
             */
            $nowTimestamp = time();
            $graceCutoffTimestamp = $expiryTimestamp;
            $pendingAttemptProtectsRental = false;

            $attemptsStmt = $db->prepare("
                SELECT
                    attempt_id,
                    payment_status,
                    created_at
                FROM vendor_store_rent_payment_attempts
                WHERE rent_payment_id = ?
                ORDER BY attempt_id ASC
                FOR UPDATE
            ");

            foreach ($paymentIds as $paymentId) {
                $attemptsStmt->execute([(int) $paymentId]);

                $attempts = $attemptsStmt->fetchAll(PDO::FETCH_ASSOC);

                foreach ($attempts as $attempt) {
                    $attemptStatus = strtoupper(
                        trim((string) ($attempt['payment_status'] ?? ''))
                    );

                    if ($attemptStatus !== 'PENDING') {
                        continue;
                    }

                    $createdAt = strtotime(
                        (string) ($attempt['created_at'] ?? '')
                    );

                    if ($createdAt === false) {
                        continue;
                    }

                    $startedBeforeGraceEnded =
                        $createdAt < $graceCutoffTimestamp;

                    $stillWithinThirtyMinutes =
                        $createdAt > ($nowTimestamp - 1800);

                    if (
                        $startedBeforeGraceEnded &&
                        $stillWithinThirtyMinutes
                    ) {
                        $pendingAttemptProtectsRental = true;
                        break 2;
                    }
                }
            }

            if ($pendingAttemptProtectsRental) {
                $db->commit();
                continue;
            }

            /*
             * 7. Lock store FOURTH.
             * Payment callbacks also lock the store before assignment.
             */
            $storeStmt = $db->prepare("
                SELECT store_id, shop_name
                FROM shop_vendors_stores
                WHERE store_id = ?
                LIMIT 1
                FOR UPDATE
            ");

            $storeStmt->execute([$storeId]);

            $store = $storeStmt->fetch(PDO::FETCH_ASSOC);

            if (!$store) {
                throw new RuntimeException(
                    "Store {$storeId} not found for expired rental {$rentalId}"
                );
            }

            $shopName = $store['shop_name'] ?? 'المحل';

            /*
             * 8. Lock the rental assignment FIFTH.
             */
            $assignmentStmt = $db->prepare("
                SELECT assignment_id, assignment_status
                FROM shop_store_vendor_assignments
                WHERE assignment_id = ?
                  AND store_id = ?
                LIMIT 1
                FOR UPDATE
            ");

            $assignmentStmt->execute([
                $assignmentId,
                $storeId,
            ]);

            $assignment = $assignmentStmt->fetch(PDO::FETCH_ASSOC);

            if (!$assignment) {
                throw new RuntimeException(
                    "Assignment {$assignmentId} not found for rental {$rentalId}"
                );
            }

            if (
                strtoupper(trim((string) $assignment['assignment_status']))
                !== 'ACTIVE'
            ) {
                /*
                 * Do not silently expire a rental whose assignment
                 * is already in an unexpected state.
                 */
                throw new RuntimeException(
                    "Assignment {$assignmentId} is not ACTIVE"
                );
            }

            /*
             * 9. Expire rental.
             */
            $updateRental = $db->prepare("
                UPDATE vendor_store_rentals
                SET rental_status = 'EXPIRED'
                WHERE rental_id = ?
                  AND rental_status = 'ACTIVE'
            ");

            $updateRental->execute([$rentalId]);

            if ($updateRental->rowCount() !== 1) {
                throw new RuntimeException(
                    "Failed to expire rental {$rentalId}"
                );
            }

            /*
 * Expire advertisement subscriptions belonging
 * to this expired rental.
 */
$expireAdsStmt = $db->prepare("
    UPDATE store_advertisement_subscriptions
    SET subscription_status = 'EXPIRED',
        auto_renew = 0,
        cancel_at_period_end = 1
    WHERE rental_id = ?
      AND subscription_status = 'ACTIVE'
");

$expireAdsStmt->execute([$rentalId]);

            /*
             * 10. End its assignment.
             */
            $updateAssignment = $db->prepare("
                UPDATE shop_store_vendor_assignments
                SET assignment_status = 'ENDED'
                WHERE assignment_id = ?
                  AND assignment_status = 'ACTIVE'
            ");

            $updateAssignment->execute([$assignmentId]);

            if ($updateAssignment->rowCount() !== 1) {
                throw new RuntimeException(
                    "Failed to end assignment {$assignmentId}"
                );
            }

            /*
             * 11. Release store only if no active assignment remains.
             */
            $activeStmt = $db->prepare("
                SELECT assignment_id
                FROM shop_store_vendor_assignments
                WHERE store_id = ?
                  AND assignment_status = 'ACTIVE'
                LIMIT 1
            ");

            $activeStmt->execute([$storeId]);

            if (!$activeStmt->fetch(PDO::FETCH_ASSOC)) {
                $updateStore = $db->prepare("
                    UPDATE shop_vendors_stores
                    SET
                        store_status = 'AVAILABLE',
                        shop_name = default_shop_name,
                        shop_logo = default_shop_logo
                    WHERE store_id = ?
                ");

                $updateStore->execute([$storeId]);

                if ($updateStore->rowCount() !== 1) {
                    throw new RuntimeException(
                        "Failed to release store {$storeId}"
                    );
                }
            }

            /*
             * 12. Notify vendor about expired rental.
             */
            $notificationService->create([
                'recipient_type' => 'VENDOR',
                'recipient_id' => $vendorId,
                'notification_type' => 'RENTAL_EXPIRED',
                'title' => 'انتهى عقد الإيجار',
                'message' => sprintf(
                    'انتهى عقد إيجار المحل %s وانتهت فترة السماح، وتم إنهاء التعيين وإتاحة المحل للتأجير.',
                    $shopName
                ),
                'related_type' => 'RENTAL',
                'related_id' => $rentalId,
                'event_key' => sprintf(
                    'RENTAL_EXPIRED_VENDOR_%d_RENTAL_%d',
                    $vendorId,
                    $rentalId
                ),
            ]);

            $db->commit();

            $expiredCount++;

        } catch (\Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }

            throw $e;
        }
    }

    return $expiredCount;
}
}