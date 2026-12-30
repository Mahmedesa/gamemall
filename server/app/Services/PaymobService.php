<?php

namespace App\Services;

use App\Core\ApiException;
use RuntimeException;

class PaymobService
{
    private string $baseUrl = 'https://accept.paymob.com';

    private string $secretKey;
    private string $publicKey;
    private int $integrationId;
    private string $hmacSecret;
    private string $apiKey;

    public function __construct()
    {
        $config = require dirname(__DIR__, 2) . '/config/Paymob.php';

        $this->secretKey = $config['secret_key'] ?? '';
        $this->publicKey = $config['public_key'] ?? '';
        $this->integrationId = (int) ($config['integration_id'] ?? 0);
        $this->hmacSecret = $config['hmac_secret'] ?? '';
        $this->apiKey = $config['api_key'] ?? '';

        // All of them, before anybody pays: without the API key a payment could be
        // made but never confirmed.
        $missing = array_keys(array_filter($config, fn ($value) => empty($value)));
        if ($missing !== []) {
            throw self::unavailable('settings missing: ' . implode(', ', $missing));
        }
    }

    /** All settings are there. Says nothing about which one is missing. */
    public static function isReady(): bool
    {
        $config = require dirname(__DIR__, 2) . '/config/Paymob.php';

        return array_filter($config, fn ($value) => empty($value)) === [];
    }

    /**
     * What a person sees when payment is not set up or Paymob does not answer.
     * The reason is only for the server's log.
     */
    private static function unavailable(string $reason): ApiException
    {
        error_log('Paymob: ' . $reason);

        return new ApiException(
            'PAYMENT_UNAVAILABLE',
            'الدفع غير متاح حاليًا. طلبك محفوظ، ويمكنك الدفع لاحقًا.',
            'Payment is not available yet. Your request is saved, and you can pay later.',
            503
        );
    }

    public function getIntegrationId(): int
{
    return $this->integrationId;
}

    /**
     * إنشاء Payment Intention في Paymob
     */
    public function createIntention(
        int $amountCents,
        string $currency,
        string $merchantOrderId,
        string $customerEmail,
        string $customerFirstName,
        string $customerLastName,
        string $customerPhone
    ): array {

        if ($amountCents <= 0) {
            throw new RuntimeException(
                'Payment amount must be greater than zero',
                422
            );
        }

        if ($currency === '') {
            throw new RuntimeException(
                'Payment currency is required',
                422
            );
        }

        if ($merchantOrderId === '') {
            throw new RuntimeException(
                'Merchant order ID is required',
                422
            );
        }

        if ($customerEmail === '') {
            throw new RuntimeException(
                'Customer email is required',
                422
            );
        }

        $config = require dirname(__DIR__, 2) . '/config/Paymob.php';

        if (trim($customerPhone) === '') {
    throw new RuntimeException(
        'Customer phone number is required by Paymob',
        422
    );
}

        $payload = [
            // Checkout intention expires after 30 minutes.
    'expiration' => 1800,
            'amount' => $amountCents,

            'currency' => $currency,

            'payment_methods' => [
                $this->integrationId
            ],

            'special_reference' => $merchantOrderId,

            'notification_url' => $config['notification_url'],

            'redirection_url' => $config['redirection_url'],

            'items' => [
    [
        'name' => 'XCity Mall Payment',
        'amount' => $amountCents,
        'description' => 'Payment reference: ' . $merchantOrderId,
        'quantity' => 1
    ]
],

            'billing_data' => [
                'first_name' => $customerFirstName ?: 'Customer',
                'last_name' => $customerLastName ?: 'Customer',
                'email' => $customerEmail,
                'phone_number' => $customerPhone,

                'apartment' => 'NA',
                'floor' => 'NA',
                'building' => 'NA',
                'street' => 'NA',
                'postal_code' => 'NA',
                'city' => 'Cairo',
                'state' => 'Cairo',
                'country' => 'EGY'
            ]
        ];

        $jsonPayload = json_encode(
            $payload,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        );

        if ($jsonPayload === false) {
            throw new RuntimeException(
                'Failed to encode Paymob request'
            );
        }

        $ch = curl_init(
            $this->baseUrl . '/v1/intention/'
        );

        if ($ch === false) {
    throw new RuntimeException(
        'Failed to initialize Paymob intention request',
        500
    );
}

        curl_setopt_array($ch, [
            CURLOPT_POST => true,

            CURLOPT_RETURNTRANSFER => true,

            CURLOPT_HTTPHEADER => [
                'Authorization: Token ' . $this->secretKey,
                'Content-Type: application/json',
                'Accept: application/json'
            ],

            CURLOPT_POSTFIELDS => $jsonPayload,

            CURLOPT_TIMEOUT => 30,

            CURLOPT_CONNECTTIMEOUT => 10
        ]);

        $response = curl_exec($ch);

        if ($response === false) {

            $error = curl_error($ch);

            curl_close($ch);

            throw self::unavailable('no connection: ' . $error);
        }

        $httpCode = curl_getinfo(
            $ch,
            CURLINFO_HTTP_CODE
        );

        curl_close($ch);

        $result = json_decode(
            $response,
            true
        );

        if (!is_array($result)) {
            throw self::unavailable('unreadable answer, HTTP ' . $httpCode);
        }

        if ($httpCode < 200 || $httpCode >= 300) {

    $detail = $result['detail'] ?? $result['message'] ?? '';
    // not the whole answer: it can repeat the payer's name, email and phone
    throw self::unavailable(
        'HTTP ' . $httpCode . ' ' . (is_string($detail) ? mb_substr($detail, 0, 200) : '')
    );
}
$intentionId = trim(
    (string) ($result['id'] ?? '')
);

$clientSecret = trim(
    (string) ($result['client_secret'] ?? '')
);

$intentionOrderId = trim(
    (string) ($result['intention_order_id'] ?? '')
);

if (
    $intentionId === '' ||
    $clientSecret === '' ||
    $intentionOrderId === ''
) {
    throw self::unavailable('incomplete answer');
}

        return $result;
    }

    /**
     * إنشاء رابط Paymob Unified Checkout
     */
    public function getCheckoutUrl(string $clientSecret): string
    {
        if ($clientSecret === '') {
            throw new RuntimeException(
                'Paymob client secret is required',
                422
            );
        }

        return 'https://accept.paymob.com/unifiedcheckout/?publicKey='
            . urlencode($this->publicKey)
            . '&clientSecret='
            . urlencode($clientSecret);
    }

    /**
     * الحقول الرسمية التي يستخدمها Paymob
     * لحساب HMAC الخاص بـ TRANSACTION callback.
     */
    private const HMAC_FIELDS = [
        'amount_cents',
        'created_at',
        'currency',
        'error_occured',
        'has_parent_transaction',
        'id',
        'integration_id',
        'is_3d_secure',
        'is_auth',
        'is_capture',
        'is_refunded',
        'is_standalone_payment',
        'is_voided',
        'order.id',
        'owner',
        'pending',
        'source_data.pan',
        'source_data.sub_type',
        'source_data.type',
        'success'
    ];

    /**
     * التحقق من HMAC الخاص بالـ Paymob webhook
     */
    public function verifyHmac(
        array $obj,
        string $receivedHmac
    ): bool {

        if ($receivedHmac === '') {
            return false;
        }

        $concatenated = '';

        foreach (self::HMAC_FIELDS as $field) {

            $value =
                $this->extractHmacFieldValue(
                    $obj,
                    $field
                );

            $concatenated .= $value;
        }

        $calculatedHmac =
            hash_hmac(
                'sha512',
                $concatenated,
                $this->hmacSecret
            );

        return hash_equals(
            $calculatedHmac,
            strtolower($receivedHmac)
        );
    }

    /**
     * جلب قيمة حقل من الـ obj
     *
     * يدعم:
     *
     * order.id
     * source_data.pan
     * source_data.type
     */
    private function extractHmacFieldValue(
        array $obj,
        string $field
    ): string {

        if (!str_contains($field, '.')) {

            $value =
                $obj[$field] ?? '';

            return $this->stringifyHmacValue(
                $value
            );
        }

        [$parent, $child] =
            explode(
                '.',
                $field,
                2
            );

        $value =
            $obj[$parent][$child] ?? '';

        return $this->stringifyHmacValue(
            $value
        );
    }

    /**
     * تحويل القيم إلى الشكل الذي يستخدمه Paymob
     * أثناء حساب HMAC.
     */
    private function stringifyHmacValue(
        $value
    ): string {

        if (is_bool($value)) {
            return $value
                ? 'true'
                : 'false';
        }

        if ($value === null) {
            return '';
        }

        return (string) $value;
    }

/**
 * Generate Paymob Auth Token for Transaction Inquiry.
 */
private function generateAuthToken(): string
{
    if ($this->apiKey === '') {
        throw new RuntimeException(
            'Paymob API key is not configured'
        );
    }

    $payload = json_encode([
        'api_key' => $this->apiKey
    ]);

    if ($payload === false) {
        throw new RuntimeException(
            'Failed to encode Paymob authentication request'
        );
    }

    $ch = curl_init(
        $this->baseUrl . '/api/auth/tokens'
    );

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json'
        ],
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);

    $response = curl_exec($ch);

    if ($response === false) {
        $error = curl_error($ch);
        curl_close($ch);

        throw self::unavailable('no connection: ' . $error);
    }

    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    $result = json_decode($response, true);

    if (
        $httpCode < 200 ||
        $httpCode >= 300 ||
        !is_array($result) ||
        empty($result['token'])
    ) {
        throw self::unavailable('sign-in refused, HTTP ' . $httpCode);
    }

    return $result['token'];
}


/**
 * Retrieve Paymob order details by Order ID.
 */
public function getOrderById(string $orderId): array
{
    $orderId = trim($orderId);

    if ($orderId === '' || !ctype_digit($orderId)) {
        throw new RuntimeException(
            'Invalid Paymob order ID',
            422
        );
    }

    $token = $this->generateAuthToken();

    $url = $this->baseUrl
        . '/api/ecommerce/orders/'
        . urlencode($orderId)
        . '?token='
        . urlencode($token);

    $ch = curl_init($url);

    if ($ch === false) {
        throw new RuntimeException(
            'Failed to initialize Paymob order retrieval'
        );
    }

    curl_setopt_array($ch, [
        CURLOPT_HTTPGET => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json'
        ],
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);

    $response = curl_exec($ch);

    if ($response === false) {
        $error = curl_error($ch);
        curl_close($ch);

        throw new RuntimeException(
            'Paymob order retrieval failed: ' . $error
        );
    }

    $httpCode = curl_getinfo(
        $ch,
        CURLINFO_HTTP_CODE
    );

    curl_close($ch);

    $result = json_decode($response, true);

    if ($httpCode < 200 || $httpCode >= 300) {
        throw new RuntimeException(
            'Paymob order retrieval returned HTTP '
            . $httpCode
            . ' | Response: '
            . $response
        );
    }

    if (!is_array($result)) {
        throw new RuntimeException(
            'Invalid JSON response from Paymob order retrieval'
        );
    }

    return $result;
}


/**
 * Retrieve an existing Paymob transaction.
 */
public function getTransaction(int $transactionId): array
{
    if ($transactionId <= 0) {
        throw new RuntimeException(
            'Invalid Paymob transaction ID',
            422
        );
    }

    $token = $this->generateAuthToken();

    $ch = curl_init(
    $this->baseUrl .
    '/api/acceptance/transactions/' .
    $transactionId
);

if ($ch === false) {
    throw new RuntimeException(
        'Failed to initialize Paymob transaction inquiry'
    );
}
    curl_setopt_array($ch, [
        CURLOPT_HTTPGET => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . $token,
            'Accept: application/json'
        ],
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);

    $response = curl_exec($ch);

    if ($response === false) {
        $error = curl_error($ch);
        curl_close($ch);

        throw self::unavailable('no connection: ' . $error);
    }

    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

   $result = json_decode($response, true);

if ($httpCode < 200 || $httpCode >= 300) {
    throw self::unavailable('transaction not found or not given, HTTP ' . $httpCode);
}

if (!is_array($result)) {
    throw new RuntimeException(
        'Invalid JSON response from Paymob transaction inquiry'
    );
}

return $result;
}

/**
 * Retrieve the latest Paymob transaction by Order ID.
 */
public function getTransactionByOrderId(string $orderId): array
{
    $orderId = trim($orderId);

    if ($orderId === '' || !ctype_digit($orderId)) {
        throw new RuntimeException(
            'Invalid Paymob order ID',
            422
        );
    }

    $token = $this->generateAuthToken();

    $payload = json_encode([
    'auth_token' => $token,
    'order_id' => (int) $orderId,
]);

    if ($payload === false) {
        throw new RuntimeException(
            'Failed to encode Paymob inquiry request'
        );
    }

    $ch = curl_init(
        $this->baseUrl . '/api/ecommerce/orders/transaction_inquiry'
    );

    if ($ch === false) {
        throw new RuntimeException(
            'Failed to initialize Paymob order inquiry'
        );
    }

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json'
        ],
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);

    $response = curl_exec($ch);

    if ($response === false) {
        $error = curl_error($ch);
        curl_close($ch);

        throw new RuntimeException(
            'Paymob order inquiry failed: ' . $error
        );
    }

    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    $result = json_decode($response, true);

    if ($httpCode < 200 || $httpCode >= 300) {
        throw new RuntimeException(
            'Paymob order inquiry returned HTTP ' . $httpCode .
            ' | Response: ' . $response
        );
    }

    if (!is_array($result)) {
        throw new RuntimeException(
            'Invalid JSON response from Paymob order inquiry'
        );
    }

    return $result;
}

/**
 * Retrieve Paymob transaction by merchant order reference.
 */
public function getTransactionByMerchantOrderId(
    string $merchantOrderId
): array {

    $merchantOrderId = trim($merchantOrderId);

    if ($merchantOrderId === '') {
        throw new RuntimeException(
            'Merchant order ID is required',
            422
        );
    }

    $token = $this->generateAuthToken();

    $payload = json_encode([
        'auth_token' => $token,
        'merchant_order_id' => $merchantOrderId,
    ]);

    if ($payload === false) {
        throw new RuntimeException(
            'Failed to encode Paymob inquiry request'
        );
    }

    $ch = curl_init(
        $this->baseUrl .
        '/api/ecommerce/orders/transaction_inquiry'
    );

    if ($ch === false) {
        throw new RuntimeException(
            'Failed to initialize Paymob inquiry'
        );
    }

    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json'
        ],
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);

    $response = curl_exec($ch);

    if ($response === false) {
        $error = curl_error($ch);
        curl_close($ch);

        throw new RuntimeException(
            'Paymob inquiry failed: ' . $error
        );
    }

    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    $result = json_decode($response, true);

    if ($httpCode < 200 || $httpCode >= 300) {
        throw new RuntimeException(
            'Paymob inquiry returned HTTP ' . $httpCode .
            ' | Response: ' . $response
        );
    }

    if (!is_array($result)) {
        throw new RuntimeException(
            'Invalid Paymob inquiry response'
        );
    }

    return $result;
}

}