<?php

namespace App\Middleware;

use App\Core\Response;

/**
 * The switch for the unfinished voice chat (/api/voice/*). Off unless server/.env has
 * VOICE_CHAT=1. It runs first, so nothing touches the voice tables while it is off.
 */
class VoiceChatMiddleware
{
    public function handle(): void
    {
        if (!self::enabled()) {
            Response::error('Voice chat is not available.', 503);
        }
    }

    public static function enabled(): bool
    {
        return trim((string) ($_ENV['VOICE_CHAT'] ?? getenv('VOICE_CHAT'))) === '1';
    }
}
