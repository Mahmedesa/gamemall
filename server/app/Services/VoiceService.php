<?php

namespace App\Services;

use App\Models\VoicePresence;
use App\Models\VoiceSignal;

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
     * Update customer avatar position.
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

        return [
            'updated' => $updated,
            'presence_id' => $presenceId,
        ];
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
