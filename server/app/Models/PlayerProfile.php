<?php

namespace App\Models;

class PlayerProfile extends BaseModel
{
    protected string $table = 'shop_player_profiles';

    protected string $primaryKey = 'player_id';

    protected array $fillable = [
        'cus_id',
        'player_level',
        'xp_id',
        'coins',
        'gems',
        'avatar',
        // avatar document (migration 2026_12_03_02_player_avatar_profile)
        'avatar_profile',
        'avatar_updated_at'
    ];

    /**
     * الجدول فيه created_at بس
     */
    protected bool $timestamps = false;
}