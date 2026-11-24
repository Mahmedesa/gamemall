<?php
namespace App\Models;

class StoreReview extends BaseModel
{
    protected string $table = 'store_reviews';

    protected string $primaryKey = 'review_id';

    protected array $fillable = [
        'store_id',
        'customer_id',
        'order_id',
        'rating',
        'review_text',
        'is_verified_purchase',
        'is_active',
        'is_deleted'
    ];

    protected bool $timestamps = false;
}
