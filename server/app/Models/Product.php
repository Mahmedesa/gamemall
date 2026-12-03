<?php

namespace App\Models;

class Product extends BaseModel
{
    protected string $table = 'shop_vendors_products';

    protected string $primaryKey = 'product_id';

    protected array $fillable = [
        'barcode',
        'store_id',
        'sku',
        'product_name_ar',
        'product_name_en',
        'product_department_id',
        'product_category_id',
        'subcategory_id',
        'brand_id',
        'unit_id',
        'description_ar',
        'description_en',
        'purchase_price',
        'selling_price',
        'discount_enabled',
'discount_type',
'discount_value',
        'cost_price',
        'vat',
        'weight',
        'width',
        'height',
        'length',
        'stock_quantity',
        'min_stock',
        'max_stock',
        'image',
        'model_url',
        'is_featured',
        'is_active',
        // 3D try-on (migration 2026_12_03_01_product_tryon)
        'tryon_type',
        'tryon_glb_m',
        'tryon_glb_f',
        'tryon_version',
        'tryon_status',
        'tryon_error',
        'tryon_type_manual',
        'tryon_queued_at'
    ];

    /**
     * جدول shop_vendors_products فيه created_at بس (DEFAULT CURRENT_TIMESTAMP)
     * ومفيهوش عمود updated_at، فلازم نعطل الـ timestamps التلقائية في BaseModel.
     */
    protected bool $timestamps = false;
}
