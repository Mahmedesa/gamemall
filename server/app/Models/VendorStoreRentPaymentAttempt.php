<?php

namespace App\Models;

class VendorStoreRentPaymentAttempt extends BaseModel
{
    protected string $table = 'vendor_store_rent_payment_attempts';

    protected string $primaryKey = 'attempt_id';

    protected array $fillable = [
    'rent_payment_id',
    'payment_method_id',
    'payment_status',
    'gateway_name',
    'gateway_transaction_id',
    'gateway_intention_id',
    'transaction_reference',
];

    protected bool $timestamps = false;
}
