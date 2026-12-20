<?php

namespace App\Models;

class StoreAdvertisementSubscription extends BaseModel
{
    protected string $table = 'store_advertisement_subscriptions';

    protected string $primaryKey = 'subscription_id';

    protected array $fillable = [
        'store_id',
        'Vendors_com_id',
        'rental_id',
        'rent_payment_id',
        'package_id',
        'monthly_price',
        'currency_type_id',
        'subscription_status',
        'starts_at',
        'ends_at',
        'auto_renew',
        'cancel_at_period_end',
    ];

    protected bool $timestamps = false;
}
