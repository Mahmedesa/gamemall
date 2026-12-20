-- 3 advertisement tables from the teammate's schema (structure only, no test rows)
CREATE TABLE IF NOT EXISTS `mall_advertisement_playback_states` (
  `playback_id` tinyint(3) UNSIGNED NOT NULL DEFAULT 1,
  `started_at` datetime(3) DEFAULT NULL,
  `playlist_hash` char(64) DEFAULT NULL,
  `current_advertisement_id` int(11) DEFAULT NULL,
  `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`playback_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `store_advertisement_payments` (
  `ad_payment_id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `subscription_id` bigint(20) UNSIGNED NOT NULL,
  `billing_period` date NOT NULL,
  `due_date` date NOT NULL,
  `amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `currency_type_id` int(11) NOT NULL,
  `payment_status` enum('UNPAID','PENDING','PAID','FAILED','CANCELLED') NOT NULL DEFAULT 'UNPAID',
  `payment_method_id` int(11) DEFAULT NULL,
  `gateway_name` varchar(50) DEFAULT NULL,
  `gateway_transaction_id` varchar(255) DEFAULT NULL,
  `transaction_reference` varchar(255) DEFAULT NULL,
  `paid_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`ad_payment_id`),
  KEY `idx_ad_payment_subscription` (`subscription_id`),
  KEY `idx_ad_payment_status` (`payment_status`),
  KEY `idx_ad_payment_reference` (`transaction_reference`),
  KEY `fk_ad_payment_method` (`payment_method_id`),
  CONSTRAINT `fk_ad_payment_method` FOREIGN KEY (`payment_method_id`) REFERENCES `payment_method` (`payment_method_id`),
  CONSTRAINT `fk_ad_payment_subscription` FOREIGN KEY (`subscription_id`) REFERENCES `store_advertisement_subscriptions` (`subscription_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `store_advertisement_payment_attempts` (
  `attempt_id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `ad_payment_id` bigint(20) UNSIGNED NOT NULL,
  `payment_method_id` int(11) DEFAULT NULL,
  `payment_status` enum('UNPAID','PENDING','PAID','FAILED','CANCELLED') NOT NULL DEFAULT 'UNPAID',
  `gateway_name` varchar(50) DEFAULT NULL,
  `gateway_transaction_id` varchar(255) DEFAULT NULL,
  `gateway_intention_id` varchar(255) DEFAULT NULL,
  `gateway_order_id` varchar(255) DEFAULT NULL,
  `transaction_reference` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  PRIMARY KEY (`attempt_id`),
  KEY `idx_ad_attempt_payment` (`ad_payment_id`),
  KEY `idx_ad_attempt_reference` (`transaction_reference`),
  KEY `fk_ad_attempt_method` (`payment_method_id`),
  CONSTRAINT `fk_ad_attempt_method` FOREIGN KEY (`payment_method_id`) REFERENCES `payment_method` (`payment_method_id`),
  CONSTRAINT `fk_ad_attempt_payment` FOREIGN KEY (`ad_payment_id`) REFERENCES `store_advertisement_payments` (`ad_payment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
