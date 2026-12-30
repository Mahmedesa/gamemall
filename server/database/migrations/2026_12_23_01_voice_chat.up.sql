-- Voice chat: who has the microphone on and where, and the WebRTC messages between them.
-- Only adds two tables. Used by VoicePresence.php and VoiceSignal.php (/api/voice/*).
-- Revert with 2026_12_23_01_voice_chat.down.sql.
CREATE TABLE IF NOT EXISTS `voice_presence` (
  `presence_id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `auth_id` bigint(20) UNSIGNED NOT NULL,
  `customer_id` bigint(20) UNSIGNED NOT NULL,
  `session_id` bigint(20) UNSIGNED NOT NULL,
  `client_key` char(36) NOT NULL,                    -- one per microphone start (UUID)
  `scope` varchar(8) NOT NULL DEFAULT 'mall',        -- mall | store
  `store_id` bigint(20) UNSIGNED DEFAULT NULL,
  `floor` varchar(8) NOT NULL DEFAULT 'ground',      -- ground | second
  `pos_x` double NOT NULL DEFAULT 0,
  `pos_y` double NOT NULL DEFAULT 0,
  `pos_z` double NOT NULL DEFAULT 0,
  `mic_enabled` tinyint(1) NOT NULL DEFAULT 1,
  `last_seen_at` datetime(3) NOT NULL,               -- UTC
  PRIMARY KEY (`presence_id`),
  UNIQUE KEY `uq_voice_session_client` (`session_id`, `client_key`),
  KEY `idx_voice_area` (`scope`, `floor`, `store_id`, `last_seen_at`),
  KEY `idx_voice_seen` (`last_seen_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `voice_signals` (
  `signal_id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `sender_presence_id` bigint(20) UNSIGNED NOT NULL,
  `receiver_presence_id` bigint(20) UNSIGNED NOT NULL,
  `signal_type` varchar(8) NOT NULL,                 -- OFFER | ANSWER | ICE
  `signal_data` mediumtext NOT NULL,                 -- JSON, 64 KB at most
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `expires_at` datetime(3) NOT NULL,                 -- UTC
  `consumed_at` datetime(3) DEFAULT NULL,            -- UTC
  PRIMARY KEY (`signal_id`),
  KEY `idx_voice_signal_receiver` (`receiver_presence_id`, `consumed_at`, `expires_at`),
  KEY `idx_voice_signal_sender` (`sender_presence_id`),
  CONSTRAINT `fk_voice_signal_sender` FOREIGN KEY (`sender_presence_id`) REFERENCES `voice_presence` (`presence_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_voice_signal_receiver` FOREIGN KEY (`receiver_presence_id`) REFERENCES `voice_presence` (`presence_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
