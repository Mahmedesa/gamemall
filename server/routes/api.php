<?php

use App\Controllers\StatusController;
use App\Controllers\AuthController;
use App\Controllers\StoreController;
use App\Middleware\AuthMiddleware;
use App\Middleware\RoleMiddleware;
use App\Middleware\VendorApproverMiddleware;
use App\Controllers\VendorApprovalController;
use App\Controllers\ProductController;
use App\Controllers\CategoryController;
use App\Controllers\CartController;
use App\Controllers\OrderController;
use App\Controllers\UnitController;
use App\Controllers\AddressController;
use App\Controllers\ReviewController;
use App\Controllers\StoreReviewController;
use App\Controllers\PaymentController;
use App\Controllers\GameController;
use App\Controllers\MallController;
use App\Controllers\CurrencyController;
use App\Controllers\RentalController;
use App\Controllers\StoreLayoutController;
use App\Controllers\LocationController;
use App\Controllers\PaymentReviewController;
use App\Controllers\PaymobCallbackController;
use App\Controllers\AudioController;
use App\Controllers\TryOnController;
use App\Controllers\PresenceController;
use App\Controllers\NotificationController;
use App\Controllers\PasswordController;
use App\Controllers\AdvertisementController;
use App\Controllers\VoiceController;
use App\Middleware\VoiceChatMiddleware;

/** @var App\Core\Router $router */


$router->get('/api/status', [StatusController::class, 'index']);
// /api/auth/register/user, /api/database and /api/test are closed on purpose:
// admin ("user") accounts must never be created from a public address.
$router->post(
    '/api/auth/register/customer',
    [AuthController::class, 'registerCustomer']
);
$router->post(
    '/api/auth/register/vendor',
    [AuthController::class, 'registerVendor']
);
$router->post(
    '/api/auth/login',
    [AuthController::class, 'login']
);
$router->get(
    '/api/auth/me',
    [AuthController::class, 'me']
);
$router->post(
    '/api/auth/logout',
    [AuthController::class, 'logout']
);
$router->post('/api/auth/password/change', [PasswordController::class, 'change']);
$router->get('/api/auth/password/options', [PasswordController::class, 'options']);
$router->post('/api/auth/password/forgot', [PasswordController::class, 'forgot']);
$router->post('/api/auth/password/reset', [PasswordController::class, 'reset']);
$router->get(
    '/api/test/customer',
    [AuthController::class, 'testCustomer'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->get(
    '/api/test/vendor',
    [AuthController::class, 'testVendor'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);
$router->get(
    '/api/vendor/stores',
    [StoreController::class, 'index'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->get(
    '/api/vendor/stores/show',
    [StoreController::class, 'show'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->post(
    '/api/vendor/stores',
    [StoreController::class, 'store'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->post(
    '/api/vendor/stores/update',
    [StoreController::class, 'update'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->post(
    '/api/vendor/stores/delete',
    [StoreController::class, 'destroy'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

/*
|--------------------------------------------------------------------------
| Product Routes (Vendor only - ownership enforced via store ownership)
|--------------------------------------------------------------------------
*/
$router->get(
    '/api/vendor/products',
    [ProductController::class, 'index'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);
$router->get(
    '/api/vendor/products/show',
    [ProductController::class, 'show'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);
$router->post(
    '/api/vendor/products',
    [ProductController::class, 'store'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);
$router->post(
    '/api/vendor/products/update',
    [ProductController::class, 'update'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);
$router->post(
    '/api/vendor/products/delete',
    [ProductController::class, 'destroy'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);



$router->get(
    '/api/vendor/products/attributes',
    [ProductController::class, 'attributes'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// GET all shared product attributes
$router->get(
    '/api/vendor/products/attributes/all',
    [ProductController::class, 'allAttributes'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// CREATE shared product attribute
$router->post(
    '/api/vendor/products/attributes/create',
    [ProductController::class, 'createAttribute'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// CREATE attribute value
$router->post(
    '/api/vendor/products/attributes/values/create',
    [ProductController::class, 'createAttributeValue'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// ASSIGN attribute to product
$router->post(
    '/api/vendor/products/attributes/assign',
    [ProductController::class, 'assignAttributeToProduct'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->get(
    '/api/vendor/products/variants',
    [ProductController::class, 'variants'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);


$router->post(
    '/api/vendor/products/variants/create',
    [ProductController::class, 'createVariant'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);


$router->post(
    '/api/vendor/products/variants/update',
    [ProductController::class, 'updateVariant'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);


$router->post(
    '/api/vendor/products/variants/deactivate',
    [ProductController::class, 'deactivateVariant'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->post(
    '/api/vendor/products/variants/activate',
    [ProductController::class, 'activateVariant'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->get(
    '/api/products/variants',
    [ProductController::class, 'publicVariants']
);


/*
|--------------------------------------------------------------------------
| Category / Department / Brand / Unit Routes (Public - no auth required)
|--------------------------------------------------------------------------
*/
$router->get(
    '/api/departments',
    [CategoryController::class, 'departments']
);
$router->get(
    '/api/categories',
    [CategoryController::class, 'categories']
);
$router->get(
    '/api/subcategories',
    [CategoryController::class, 'subcategories']
);
$router->get(
    '/api/brands',
    [CategoryController::class, 'brands']
);
$router->get(
    '/api/units',
    [UnitController::class, 'index']
);

$router->get(
    '/api/units/show',
    [UnitController::class, 'show']
);

/*
|--------------------------------------------------------------------------
| Governorates & Cities Routes (Public)
|--------------------------------------------------------------------------
*/

$router->get(
    '/api/governorates',
    [LocationController::class, 'governorates']
);

$router->get(
    '/api/cities',
    [LocationController::class, 'cities']
);

/*
|--------------------------------------------------------------------------
| Cart Routes (Customer only)
|--------------------------------------------------------------------------
*/
$router->get(
    '/api/customer/cart',
    [CartController::class, 'show'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/cart/items',
    [CartController::class, 'addItem'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/cart/items/update',
    [CartController::class, 'updateItem'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/cart/items/delete',
    [CartController::class, 'removeItem'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/cart/clear',
    [CartController::class, 'clear'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

/*
|--------------------------------------------------------------------------
| Order Routes
|--------------------------------------------------------------------------
*/
$router->post(
    '/api/customer/orders/checkout',
    [OrderController::class, 'checkout'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->post(
    '/api/vendor/orders/update-shipping',
    [OrderController::class, 'updateShipping'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->get(
    '/api/customer/orders',
    [OrderController::class, 'myOrders'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->post(
    '/api/customer/orders/cancel',
    [OrderController::class, 'cancel'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->get(
    '/api/orders/show',
    [OrderController::class, 'show'],
    [
        AuthMiddleware::class
    ]
);
$router->get(
    '/api/vendor/orders',
    [OrderController::class, 'storeOrders'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);
$router->post(
    '/api/vendor/orders/update-status',
    [OrderController::class, 'updateStatus'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);


/*
|--------------------------------------------------------------------------
| Customer Address Routes (Customer only)
|--------------------------------------------------------------------------
*/
$router->get(
    '/api/customer/addresses',
    [AddressController::class, 'index'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->get(
    '/api/customer/addresses/show',
    [AddressController::class, 'show'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/addresses',
    [AddressController::class, 'store'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/addresses/update',
    [AddressController::class, 'update'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/addresses/delete',
    [AddressController::class, 'destroy'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

/*
|--------------------------------------------------------------------------
| Review Routes
|--------------------------------------------------------------------------
*/

// Product reviews - Vendor only
// البائع يشوف تقييمات المنتجات التابعة لمتاجره فقط
$router->get(
    '/api/reviews/product',
    [ReviewController::class, 'byProduct'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// Store reviews - Public
// تقييمات المتجر العامة متاحة للعملاء والزوار
$router->get(
    '/api/reviews/store',
    [StoreReviewController::class, 'byStore']
);

// Customer Product Reviews
$router->get(
    '/api/customer/reviews',
    [ReviewController::class, 'myReviews'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->post(
    '/api/customer/reviews',
    [ReviewController::class, 'store'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->post(
    '/api/customer/reviews/update',
    [ReviewController::class, 'update'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->post(
    '/api/customer/reviews/delete',
    [ReviewController::class, 'destroy'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

// Customer Store Reviews
// إضافة تقييم متجر بعد استلام الطلب
$router->post(
    '/api/customer/store-reviews',
    [StoreReviewController::class, 'store'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

// عرض تقييمات المتاجر التي أضافها العميل الحالي
$router->get(
    '/api/customer/store-reviews',
    [StoreReviewController::class, 'myReviews'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);


/* |-------------------------------------------------------------------------- | Payment Routes |-------------------------------------------------------------------------- */ /* * Get active payment methods * * GET /api/payment/methods * * أي User authenticated يقدر يشوف طرق الدفع. */
$router->get(
    '/api/payment/methods', 
    [
        PaymentController::class, 'methods'
        ], 
        [AuthMiddleware::class
    ]
    
); 

// public: only yes or no
$router->get('/api/payment/availability', [PaymentController::class, 'availability']);

$router->get('/api/currencies', [CurrencyController::class, 'currency']);

/* * Get payment information * * GET /api/payment/order?order_id=1 * * Customer only */
$router->get(
    '/api/payment/order',
     [
        PaymentController::class, 'orderPayment'
    ], [
        AuthMiddleware::class,
         [RoleMiddleware::class, 'customer']
    ]); 
/* * Get payment status * * GET /api/payment/status?order_id=1 * * Customer only */
$router->get(
    '/api/payment/status',
     [
        PaymentController::class, 'status'
        ], [
        AuthMiddleware::class,
         [RoleMiddleware::class, 'customer'
         ]
    ]); 
/* * Change payment method * * POST /api/payment/change-method * * Customer only */
$router->post(
    '/api/payment/change-method', 
    [
        PaymentController::class, 'changeMethod'
    ], [
        AuthMiddleware::class, 
        [RoleMiddleware::class, 'customer']
    ]); 
/* * Update payment status * * POST /api/payment/status * * Customer only for now. * * لاحقًا عندما نعمل Payment Gateway: * الـ Gateway Callback هو اللي هيستخدم * Service مباشرة بدل ما نفتح endpoint * للعميل يغير PAID بنفسه. */
// $router->post(
//     '/api/payment/status', 
//     [
//         PaymentController::class, 'updateStatus'
//         ], [
//             AuthMiddleware::class, 
//             [RoleMiddleware::class, 'customer']
//     ]);

/*
|--------------------------------------------------------------------------
| Game Routes (Player Profile / XP / Achievements)
|--------------------------------------------------------------------------
*/
$router->get(
    '/api/customer/player-profile',
    [GameController::class, 'profile'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->post(
    '/api/customer/player-profile/avatar',
    [GameController::class, 'updateAvatar'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->get(
    '/api/customer/xp-history',
    [GameController::class, 'xpHistory'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);
$router->get(
    '/api/achievements',
    [GameController::class, 'allAchievements']
);
$router->get(
    '/api/customer/achievements',
    [GameController::class, 'myAchievements'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

/*
|--------------------------------------------------------------------------
| Mall / Game World Routes
|--------------------------------------------------------------------------
*/

$router->get(
    '/api/mall',
    [MallController::class, 'index']
);

$router->get(
    '/api/mall/floor',
    [MallController::class, 'floor']
);

$router->get(
    '/api/mall/store/access',
    [MallController::class, 'storeAccess'],
    [AuthMiddleware::class]
);

$router->post(
    '/api/payment/paymob/start',
    [PaymentController::class, 'startPaymobPayment'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'customer'
        ]
    ]
);

$router->post(
    '/api/vendor/orders/confirm-cash-payment',
    [PaymentController::class, 'confirmCashPayment'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

// Public Catalog
$router->get(
    '/api/stores',
    [StoreController::class, 'publicIndex']
);

$router->get(
    '/api/stores/show',
    [StoreController::class, 'publicShow']
);

$router->get(
    '/api/products',
    [ProductController::class, 'publicIndex']
);

$router->get(
    '/api/products/show',
    [ProductController::class, 'publicShow']
);

/*
|--------------------------------------------------------------------------
| Paymob Webhook (Server-to-Server, No Auth - HMAC verified internally)
|--------------------------------------------------------------------------
*/
$router->post(
    '/api/payment/paymob/webhook',
    [PaymobCallbackController::class, 'handleProcessed'] // the same as /api/paymob/callback/processed
);

$router->get(
    '/api/vendor/rentals/available',
    [RentalController::class, 'availableStores'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

$router->get(
    '/api/vendor/rentals',
    [RentalController::class, 'index'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

$router->post(
    '/api/vendor/rentals',
    [RentalController::class, 'store'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);
$router->post(
    '/api/vendor/rentals/paymob/start',
    [RentalController::class, 'startPaymob'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);


$router->post(
    '/api/vendor/rentals/advertisement/paymob/start',
    [RentalController::class, 'startAdvertisementPaymob'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);



$router->post(
    '/api/vendor/rentals/advertisement/cancel',
    [RentalController::class, 'cancelAdvertisementSubscription'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

$router->post(
    '/api/vendor/rentals/advertisement/subscribe',
    [RentalController::class, 'subscribeAdvertisement'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

$router->get(
    '/api/vendor/rentals/advertisement/status',
    [RentalController::class, 'advertisementSubscriptionStatus'],
    [AuthMiddleware::class, [RoleMiddleware::class, 'vendor']]
);
$router->get(
    '/api/vendor/rentals/advertisement/package',
    [RentalController::class, 'advertisementPackage'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

// Public mall advertisements
$router->get(
    '/api/mall/advertisements',
    [AdvertisementController::class, 'index']
);

// Synchronized mall advertisement playback
$router->get(
    '/api/mall/advertisements/playback',
    [AdvertisementController::class, 'playback']
);

/*
|--------------------------------------------------------------------------
| Rental Approval Routes (System User only)
|--------------------------------------------------------------------------
*/

$router->post(
    '/api/user/rentals/approve',
    [RentalController::class, 'approve'],
    [
        AuthMiddleware::class,
        VendorApproverMiddleware::class
    ]
);

// ============================================================
// ADMIN - EXPIRE OVERDUE RENTALS (TEMPORARY TEST)
// ============================================================

$router->post(
    '/api/admin/rentals/expire-overdue',
    [RentalController::class, 'expireOverdue'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'user'
        ]
    ]
);

// مثال في ملف الـ routes
$router->post('/api/paymob/callback/processed', [PaymobCallbackController::class, 'handleProcessed']);

// ============================================================
// STORE LAYOUT
// ============================================================

// GET layout
$router->get(
    '/api/vendor/store-layout',
    [StoreLayoutController::class, 'index'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// CREATE layout item
$router->post(
    '/api/vendor/store-layout',
    [StoreLayoutController::class, 'store'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// UPDATE layout item
$router->post(
    '/api/vendor/store-layout/update',
    [StoreLayoutController::class, 'update'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// DELETE layout item
$router->post(
    '/api/vendor/store-layout/delete',
    [StoreLayoutController::class, 'destroy'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);


$router->get(
    '/api/stores/layout',
    [StoreLayoutController::class, 'publicIndex']
);

// ============================================================
// STORE PRODUCT PLACEMENTS
// ============================================================

// GET product placements
$router->get(
    '/api/vendor/store-layout/products',
    [StoreLayoutController::class, 'productPlacements'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// SAVE product placement
$router->post(
    '/api/vendor/store-layout/products/save',
    [StoreLayoutController::class, 'saveProductPlacement'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

// DELETE product placement
$router->post(
    '/api/vendor/store-layout/products/delete',
    [StoreLayoutController::class, 'deleteProductPlacement'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->post(
    '/api/vendor/advertisements',
    [AdvertisementController::class, 'store'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);


// Admin Advertisement Management
$router->get(
    '/api/user/advertisements/pending',
    [AdvertisementController::class, 'pending'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);

$router->post(
    '/api/user/advertisements/approve',
    [AdvertisementController::class, 'approve'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);

$router->post(
    '/api/user/advertisements/reject',
    [AdvertisementController::class, 'reject'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);



/*
|--------------------------------------------------------------------------
| AUDIO / PLAYLIST ROUTES
|--------------------------------------------------------------------------
*/

// ============================================================
// PUBLIC PLAYLISTS
// ============================================================

$router->get(
    '/api/audio/mall',
    [AudioController::class, 'mallIndex']
);

$router->get(
    '/api/audio/store',
    [AudioController::class, 'storeIndex']
);


// ============================================================
// ADMIN - MALL AUDIO
// ============================================================

$router->get(
    '/api/admin/audio/mall',
    [AudioController::class, 'adminMallIndex'],
    [
        AuthMiddleware::class
    ]
);

$router->post(
    '/api/admin/audio/mall/upload',
    [AudioController::class, 'adminMallUpload'],
    [
        AuthMiddleware::class
    ]
);


// ============================================================
// VENDOR - STORE AUDIO
// ============================================================

$router->get(
    '/api/vendor/audio',
    [AudioController::class, 'vendorIndex'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);

$router->post(
    '/api/vendor/audio/upload',
    [AudioController::class, 'vendorUpload'],
    [
        AuthMiddleware::class,
        [
            RoleMiddleware::class,
            'vendor'
        ]
    ]
);


// ============================================================
// UPDATE / DELETE
// Ownership and scope are checked inside AudioService
// ============================================================

$router->post(
    '/api/audio/update',
    [AudioController::class, 'update'],
    [
        AuthMiddleware::class
    ]
);

$router->post(
    '/api/audio/delete',
    [AudioController::class, 'destroy'],
    [
        AuthMiddleware::class
    ]
);
$router->get(
    '/api/audio/playback',
    [AudioController::class, 'playback']
);


/*
|--------------------------------------------------------------------------
| VOICE CHAT ROUTES (off unless server/.env has VOICE_CHAT=1)
|--------------------------------------------------------------------------
*/

// Start microphone and voice presence
$router->post(
    '/api/voice/start',
    [VoiceController::class, 'start'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// TURN/STUN servers for a call, with a password that expires
$router->get(
    '/api/voice/ice',
    [VoiceController::class, 'iceServers'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// Update avatar position ("poll": also returns who is near and the waiting messages)
$router->post(
    '/api/voice/position',
    [VoiceController::class, 'updatePosition'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// Get nearby customers
$router->get(
    '/api/voice/nearby',
    [VoiceController::class, 'nearby'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// Send WebRTC signal
$router->post(
    '/api/voice/signal/send',
    [VoiceController::class, 'sendSignal'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// Receive WebRTC signals
$router->get(
    '/api/voice/signal/receive',
    [VoiceController::class, 'receiveSignals'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// Stop microphone and remove presence
$router->post(
    '/api/voice/stop',
    [VoiceController::class, 'stop'],
    [
        VoiceChatMiddleware::class,
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);


// ============================================================
// WEB / MOBILE PARITY: 3D TRY-ON, AVATAR PROFILE, SIZE CHARTS
// See server/database/migrations/README.md for the SQL to run first.
// ============================================================

// Product 3D try-on (vendor owns the product; approve/status also allow admins)
$router->post(
    '/api/vendor/products/tryon/rebuild',
    [TryOnController::class, 'rebuild'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

$router->post(
    '/api/vendor/products/tryon/approve',
    [TryOnController::class, 'approve'],
    [AuthMiddleware::class]
);

$router->get(
    '/api/vendor/products/tryon/status',
    [TryOnController::class, 'status'],
    [AuthMiddleware::class]
);

$router->get(
    '/api/products/tryon/types',
    [TryOnController::class, 'types']
);

// Avatar profile (same document as the app's xcity_avatar.json)
$router->get(
    '/api/customer/avatar',
    [TryOnController::class, 'showAvatar'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

$router->put(
    '/api/customer/avatar',
    [TryOnController::class, 'saveAvatar'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// Shared avatar bodies + built-in garments (public)
$router->get(
    '/api/avatar/assets',
    [TryOnController::class, 'avatarAssets']
);

// Size chart in cm (optional per product)
$router->get(
    '/api/products/size-chart',
    [TryOnController::class, 'sizeChart']
);

$router->post(
    '/api/vendor/products/size-chart/save',
    [TryOnController::class, 'saveSizeChart'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'vendor']
    ]
);

/*
|--------------------------------------------------------------------------
| Notifications Routes (All Authenticated Accounts)
|--------------------------------------------------------------------------
*/

// Get current user's notifications
$router->get(
    '/api/notifications',
    [NotificationController::class, 'index'],
    [
        AuthMiddleware::class
    ]
);

// Mark notification as read
$router->post(
    '/api/notifications/read',
    [NotificationController::class, 'markAsRead'],
    [
        [AuthMiddleware::class, AuthMiddleware::ALLOW_UNAPPROVED]
    ]
);
$router->get('/api/test-route', function () {
    echo json_encode([
        'success' => true,
        'message' => 'Router Works'
    ]);
});

// ============================================================
// OTHER CUSTOMERS IN THE MALL (web + app see each other)
// ============================================================
$router->post(
    '/api/mall/presence',
    [PresenceController::class, 'update'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

$router->get(
    '/api/mall/position',
    [PresenceController::class, 'position'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

$router->get(
    '/api/mall/presence/avatars',
    [PresenceController::class, 'avatars'],
    [
        AuthMiddleware::class,
        [RoleMiddleware::class, 'customer']
    ]
);

// ============================================================
// VENDOR LIST, BLOCK AND RESTORE (roles in config/AdminRoles.php,
// the same roles approve rentals and adverts above)
// ============================================================
$router->get(
    '/api/user/vendors',
    [VendorApprovalController::class, 'index'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);
$router->post(
    '/api/user/vendors/restore',
    [VendorApprovalController::class, 'restore'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);
$router->post(
    '/api/user/vendors/block',
    [VendorApprovalController::class, 'block'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);

// payments that were taken but opened nothing (reading only)
$router->get(
    '/api/user/payments/review',
    [PaymentReviewController::class, 'index'],
    [AuthMiddleware::class, VendorApproverMiddleware::class]
);
