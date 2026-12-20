<?php

namespace App\Controllers;

use App\Core\Database;
use App\Services\RentalService;
use App\Services\PaymobService;
use PDO;
use RuntimeException;
use Throwable;

class PaymobCallbackController
{
    private PaymobService $paymob;
    private RentalService $rentalService;

    public function __construct()
    {
        $this->paymob = new PaymobService();
        $this->rentalService = new RentalService();
    }

    /**
     * Handle Paymob Transaction Callback (Webhook)
     */
    public function handleProcessed(): void
    {
        header('Content-Type: application/json');

        try {
            // 1. Read webhook payload
            $rawInput = file_get_contents('php://input');
            $data = json_decode($rawInput, true);

            if (
                !is_array($data) ||
                !isset($data['obj']) ||
                !is_array($data['obj'])
            ) {
                throw new RuntimeException(
                    'Invalid webhook payload',
                    400
                );
            }

            $obj = $data['obj'];

            // 2. Verify HMAC
            $hmacHeader = $_SERVER['HTTP_HMAC']
                ?? $_GET['hmac']
                ?? '';

            if (!$this->paymob->verifyHmac($obj, $hmacHeader)) {
                throw new RuntimeException(
                    'HMAC verification failed',
                    401
                );
            }

            // 3. Extract Paymob transaction and order IDs
            $transactionId = trim(
                (string) ($obj['id'] ?? '')
            );

            $orderId = trim(
                (string) ($obj['order']['id'] ?? '')
            );

            if (
                $transactionId === '' ||
                !ctype_digit($transactionId) ||
                $orderId === '' ||
                !ctype_digit($orderId)
            ) {
                throw new RuntimeException(
                    'Invalid transaction or order ID',
                    422
                );
            }

            // 4. Retrieve transaction directly from Paymob
            $transaction = $this->paymob->getTransaction(
                (int) $transactionId
            );

            if (!is_array($transaction)) {
                throw new RuntimeException(
                    'Invalid transaction response from Paymob',
                    502
                );
            }

            $verifiedTransactionId = trim(
    (string) ($transaction['id'] ?? '')
);

if ($verifiedTransactionId !== $transactionId) {
    throw new RuntimeException(
        'Paymob transaction identity verification failed',
        409
    );
}

           // 5. Verify transaction identity and integration

    $expectedIntegrationId = (int) $this->paymob->getIntegrationId();
$actualIntegrationId = (int) ($transaction['integration_id'] ?? 0);

if (
    $expectedIntegrationId <= 0 ||
    $actualIntegrationId <= 0 ||
    $actualIntegrationId !== $expectedIntegrationId
) {
    throw new RuntimeException(
        'Paymob transaction integration verification failed',
        409
    );
}
//  {
//     throw new RuntimeException(
//         'Paymob transaction identity verification failed',
//         409
//     );
// }

// Verify that the retrieved transaction belongs
// to the same Paymob order received in the callback.

// Verify that the retrieved transaction belongs
// to the same Paymob order received in the callback.
$verifiedOrderId = trim(
    (string) (
        $transaction['order_id']
        ?? $transaction['order']['id']
        ?? ''
    )
);

if (
    $verifiedOrderId === '' ||
    !ctype_digit($verifiedOrderId) ||
    $verifiedOrderId !== $orderId
) {
    throw new RuntimeException(
        'Paymob order identity verification failed',
        409
    );
}

// Extract our internal merchant reference.
$merchantReference = trim(
    (string) (
        $transaction['merchant_order_id']
        ?? $transaction['order']['merchant_order_id']
        ?? ''
    )
);

if ($merchantReference === '') {
    throw new RuntimeException(
        'Paymob merchant order reference is missing',
        422
    );
}


            /*
             * 6. Extract our merchant reference.
             *
             * This is the reference saved locally BEFORE
             * creating the Paymob intention.
             */
            // $merchantReference = trim(
            //     (string) (
            //         $transaction['order']['merchant_order_id'] ?? ''
            //     )
            // );

            // if ($merchantReference === '') {
            //     throw new RuntimeException(
            //         'Paymob transaction does not contain merchant_order_id',
            //         409
            //     );
            // }

            // 7. Find the exact local rental payment attempt
            $db = Database::connection();

// Advertisement payment callback: independent from rent.
if (str_starts_with($merchantReference, 'AD-')) {

    $stmt = $db->prepare("
        SELECT
            a.attempt_id,
            a.payment_status AS attempt_status,
            a.transaction_reference,
            p.ad_payment_id,
            p.payment_status AS ad_payment_status,
            p.amount,
            p.currency_type_id,
            COALESCE(
                NULLIF(c.currency_abbre, ''),
                c.currency_abbrev
            ) AS currency_code
        FROM store_advertisement_payment_attempts a
        INNER JOIN store_advertisement_payments p
            ON p.ad_payment_id = a.ad_payment_id
        INNER JOIN currency c
            ON c.currency_type_id = p.currency_type_id
        WHERE a.transaction_reference = ?
          AND a.gateway_name = 'paymob'
        LIMIT 2
    ");

    $stmt->execute([$merchantReference]);
    $records = $stmt->fetchAll(PDO::FETCH_ASSOC);

    if (count($records) !== 1) {
        throw new RuntimeException(
            'Advertisement payment attempt not found or reference is not unique',
            404
        );
    }

    $record = $records[0];

    if (
    (string) $record['transaction_reference'] !== $merchantReference
) {
    throw new RuntimeException(
        'Advertisement merchant reference mismatch',
        409
    );
}

    $expectedAmountCents = (int) round(
        (float) $record['amount'] * 100
    );

    $expectedCurrency = strtoupper(
        trim((string) $record['currency_code'])
    );

    if (
        $expectedAmountCents <= 0 ||
        (int) ($transaction['amount_cents'] ?? 0) !== $expectedAmountCents ||
        strtoupper(trim((string) ($transaction['currency'] ?? ''))) !== $expectedCurrency
    ) {
        throw new RuntimeException(
            'Paymob amount or currency does not match advertisement payment',
            409
        );
    }

    $isSuccess = filter_var(
        $transaction['success'] ?? false,
        FILTER_VALIDATE_BOOLEAN
    );

    $isPending = filter_var(
        $transaction['pending'] ?? false,
        FILTER_VALIDATE_BOOLEAN
    );

    $isRefunded = filter_var(
        $transaction['is_refunded'] ?? false,
        FILTER_VALIDATE_BOOLEAN
    );

    $isVoided = filter_var(
        $transaction['is_voided'] ?? false,
        FILTER_VALIDATE_BOOLEAN
    );

    if ($isPending) {
        http_response_code(200);

        echo json_encode([
            'success' => true,
            'message' => 'Advertisement payment is still pending'
        ]);

        return;
    }

    if ($isSuccess) {

        if ($isRefunded || $isVoided) {
            throw new RuntimeException(
                'Advertisement transaction is refunded or voided',
                409
            );
        }

        $result = $this->rentalService
            ->markAdvertisementPaymentAsPaidByOrderId(
                $merchantReference,
                $transactionId
            );

        if (!$result) {
            throw new RuntimeException(
                'Failed to confirm advertisement payment',
                500
            );
        }

        http_response_code(200);

        echo json_encode([
            'success' => true,
            'message' => 'Advertisement payment verified and subscription activated'
        ]);

        return;
    }

    $result = $this->rentalService
        ->markAdvertisementPaymentAsFailedByOrderId(
            $merchantReference,
            $transactionId
        );

    if (!$result) {
        throw new RuntimeException(
            'Failed to record advertisement payment failure',
            500
        );
    }

    http_response_code(200);

    echo json_encode([
        'success' => true,
        'message' => 'Advertisement payment failure recorded'
    ]);

    return;
}


            $stmt = $db->prepare("
                SELECT
                    a.attempt_id,
                    a.payment_status AS attempt_status,
                    a.gateway_transaction_id,
                    a.transaction_reference,
                    p.rent_payment_id,
                    p.payment_status AS rent_payment_status,
                    p.amount,
                    p.currency_type_id,
                    COALESCE(
                        NULLIF(c.currency_abbre, ''),
                        c.currency_abbrev
                    ) AS currency_code
                FROM vendor_store_rent_payment_attempts a
                INNER JOIN vendor_store_rent_payments p
                    ON p.rent_payment_id = a.rent_payment_id
                INNER JOIN currency c
                    ON c.currency_type_id = p.currency_type_id
                WHERE a.transaction_reference = ?
                  AND a.gateway_name = 'paymob'
                LIMIT 2
            ");

            $stmt->execute([$merchantReference]);

            $records = $stmt->fetchAll(PDO::FETCH_ASSOC);

            if (count($records) !== 1) {
                throw new RuntimeException(
                    'Payment attempt not found or merchant reference is not unique',
                    404
                );
            }

            $record = $records[0];
            // 8. Verify the stored reference
            if (
                (string) $record['transaction_reference'] !==
                $merchantReference
            ) {
                throw new RuntimeException(
                    'Merchant reference does not match local payment attempt',
                    409
                );
            }

            // 9. Verify amount and currency against local payment
            $expectedAmountCents = (int) round(
                (float) $record['amount'] * 100
            );

            $expectedCurrency = strtoupper(
                trim((string) $record['currency_code'])
            );

            if (
                $expectedAmountCents <= 0 ||
                (int) ($transaction['amount_cents'] ?? 0) !==
                    $expectedAmountCents ||
                strtoupper(
                    trim((string) ($transaction['currency'] ?? ''))
                ) !== $expectedCurrency
            ) {
                throw new RuntimeException(
                    'Paymob amount or currency does not match the rent payment',
                    409
                );
            }

            // 10. Check final transaction status
            $isSuccess = filter_var(
                $transaction['success'] ?? false,
                FILTER_VALIDATE_BOOLEAN
            );

            $isPending = filter_var(
                $transaction['pending'] ?? false,
                FILTER_VALIDATE_BOOLEAN
            );

            $isRefunded = filter_var(
                $transaction['is_refunded'] ?? false,
                FILTER_VALIDATE_BOOLEAN
            );

            $isVoided = filter_var(
                $transaction['is_voided'] ?? false,
                FILTER_VALIDATE_BOOLEAN
            );

            // Do not process pending transactions
            if ($isPending) {
                http_response_code(200);

                echo json_encode([
                    'success' => true,
                    'message' => 'Payment is still pending'
                ]);

                return;
            }

            // 11. Process successful payment
            if ($isSuccess) {

                if ($isRefunded || $isVoided) {
                    throw new RuntimeException(
                        'Successful transaction is refunded or voided',
                        409
                    );
                }

                $result =
                    $this->rentalService
                        ->markRentPaymentAsPaidByOrderId(
                            $merchantReference,
                            $transactionId
                        );

                if (!$result) {
                    throw new RuntimeException(
                        'Failed to confirm rental payment',
                        500
                    );
                }

                http_response_code(200);

                echo json_encode([
                    'success' => true,
                    'message' => 'Payment verified and rental activated'
                ]);

                return;
            }

            // 12. Record confirmed final failures
            $result =
                $this->rentalService
                    ->markRentPaymentAsFailedByOrderId(
                        $merchantReference,
                        $transactionId
                    );

            if (!$result) {
                throw new RuntimeException(
                    'Failed to record payment failure',
                    500
                );
            }

            http_response_code(200);

            echo json_encode([
                'success' => true,
                'message' => 'Final payment failure recorded'
            ]);

        } catch (Throwable $e) {

            $statusCode = (int) $e->getCode();

            if (
                $statusCode < 400 ||
                $statusCode > 599
            ) {
                $statusCode = 500;
            }

            http_response_code($statusCode);

            echo json_encode([
                'success' => false,
                'message' => $e->getMessage()
            ]);
        }
    }
}
