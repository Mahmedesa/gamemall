<?php
namespace App\Models;

class Governorate extends BaseModel
{
    protected string $table = 'governorate';

    protected string $primaryKey = 'gov_id';

    protected array $fillable = [
        'gov_name_AR',
        'gov_name_EN',
    ];

    protected bool $timestamps = false;
}
