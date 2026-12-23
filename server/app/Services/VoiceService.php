<?php

namespace App\Services;

use App\Models\VoicePresence;
use App\Models\VoiceSignal;
use RuntimeException;

class VoiceService
{
    private VoicePresence $presence;
    private VoiceSignal $signals;

    public function __construct()
    {
        $this->presence = new VoicePresence();
        $this->signals = new VoiceSignal();
    }

    /**
     * Enable microphone and register customer presence.
     */
    public function start(array $authUser, array $data): array
    {
        // nothing else removes old rows
        $this->cleanup();

        $presenceId = $this->presence->startPresence(
            $authUser,
            $data
        );

        return [
            'presence_id' => $presenceId,
            'mic_enabled' => true,
            'message' => 'Voice presence started successfully.',
        ];
    }

    /**
     * The TURN/STUN servers for a call.
     *
     * With VOICE_TURN_URLS and VOICE_TURN_SECRET set, the customer gets a name and password
     * that stop working after VOICE_TURN_TTL seconds (coturn "use-auth-secret"), and relay_only
     * tells the client to send the sound only through our server, so that strangers never learn
     * each other's IP address. Without TURN, calls go directly between the two devices; that is
     * for local tests only and refused unless APP_ENV=local.
     */
    public function iceServers(array $authUser): array
    {
        $env = static fn(string $key): string => trim((string) ($_ENV[$key] ?? getenv($key)));
        $urls = array_values(array_filter(array_map('trim', explode(',', $env('VOICE_TURN_URLS')))));
        $secret = $env('VOICE_TURN_SECRET');

        if ($urls && $secret !== '') {
            $ttl = min(86400, max(60, (int) ($env('VOICE_TURN_TTL') ?: 3600)));
            $username = (time() + $ttl) . ':' . (int) ($authUser['auth_id'] ?? 0);

            return [
                'ice_servers' => [[
                    'urls' => $urls,
                    'username' => $username,
                    'credential' => base64_encode(hash_hmac('sha1', $username, $secret, true)),
                ]],
                'relay_only' => true,
                'ttl' => $ttl,
            ];
        }

        if ($env('APP_ENV') !== 'local') {
            error_log('Voice chat: VOICE_TURN_URLS and VOICE_TURN_SECRET are not set.');
            throw new RuntimeException('Voice chat is not available.', 503);
        }

        return ['ice_servers' => [], 'relay_only' => false, 'ttl' => 3600];
    }

    /**
     * Update customer avatar position. With "poll" the answer also has who is near and the
     * waiting messages, so a client needs one request a second and not three.
     */
    public function updatePosition(
        array $authUser,
        int $presenceId,
        array $data
    ): array {
        $updated = $this->presence->updatePosition(
            $presenceId,
            $authUser,
            $data
        );

        $result = [
            'updated' => $updated,
            'presence_id' => $presenceId,
        ];

        if ($updated && !empty($data['poll'])) {
            $result['customers'] = $this->presence->getNearby($presenceId, $authUser);
            $result['signals'] = $this->signals->getPendingSignals($presenceId, $authUser);
        }

        return $result;
    }

    /**
     * Get nearby customers.
     */
    public function nearby(
        array $authUser,
        int $presenceId
    ): array {
        $customers = $this->presence->getNearby(
            $presenceId,
            $authUser
        );

        return [
            'customers' => $customers,
            'count' => count($customers),
        ];
    }

    /**
     * Send WebRTC signal.
     */
    public function sendSignal(
        array $authUser,
        int $senderPresenceId,
        int $receiverPresenceId,
        string $signalType,
        array $signalData
    ): array {
        $signalId = $this->signals->sendSignal(
            $senderPresenceId,
            $receiverPresenceId,
            $authUser,
            $signalType,
            $signalData
        );

        return [
            'signal_id' => $signalId,
            'sent' => true,
        ];
    }

    /**
     * Receive pending WebRTC signals.
     */
    public function receiveSignals(
        array $authUser,
        int $presenceId
    ): array {
        $signals = $this->signals->getPendingSignals(
            $presenceId,
            $authUser
        );

        return [
            'signals' => $signals,
            'count' => count($signals),
        ];
    }

    /**
     * Disable microphone and remove presence.
     */
    public function stop(
        array $authUser,
        int $presenceId
    ): array {
        $stopped = $this->presence->stopPresence(
            $presenceId,
            $authUser
        );

        return [
            'stopped' => $stopped,
            'mic_enabled' => false,
        ];
    }

    /**
     * Clean up expired voice data.
     */
    public function cleanup(): array
    {
        return [
            'expired_presence' =>
                $this->presence->cleanupStalePresence(),

            'expired_signals' =>
                $this->signals->cleanupSignals(),
        ];
    }
}
