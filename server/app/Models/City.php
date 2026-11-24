<?php
namespace App\Models;

class City extends BaseModel
{
    protected string $table = 'city';

    protected string $primaryKey = 'city_id';

    protected array $fillable = [
        'gov_id',
        'city_name_AR',
        'city_name_EN',
    ];

    protected bool $timestamps = false;
}
