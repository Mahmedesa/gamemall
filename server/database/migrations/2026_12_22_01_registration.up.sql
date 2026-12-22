-- Customer and vendor sign-up: vendor approval, sign-in limits, vendor phone.
-- Safe to run more than once. Existing accounts keep their status.
-- Revert with 2026_12_22_01_registration.down.sql.

-- "rejected" is new; the other values and the default are the same as before.
ALTER TABLE `auth_accounts`
  MODIFY `status` enum('active','pending','suspended','deleted','rejected') NOT NULL DEFAULT 'pending';

-- Already there on the live schema; missing in older local copies.
-- (MySQL has no ADD COLUMN IF NOT EXISTS, so this asks first; works on MariaDB too.)
SET @add_phone = IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'shop_vendors_com' AND column_name = 'phone') = 0,
  'ALTER TABLE `shop_vendors_com` ADD COLUMN `phone` varchar(30) DEFAULT NULL AFTER `email`',
  'DO 0'
);
PREPARE add_phone FROM @add_phone;
EXECUTE add_phone;
DEALLOCATE PREPARE add_phone;

-- Sign-in and sign-up attempts per IP address (app/Services/RateLimiter.php).
CREATE TABLE IF NOT EXISTS `auth_rate_limits` (
  `bucket` varchar(80) NOT NULL,             -- action:address
  `window_start` int(10) UNSIGNED NOT NULL,  -- unix time
  `hits` int(10) UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`bucket`),
  KEY `idx_rate_window` (`window_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Already there on the live schema; keeps who approved or rejected a vendor.
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) UNSIGNED DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `entity_type` varchar(100) NOT NULL,
  `entity_id` bigint(20) UNSIGNED DEFAULT NULL,
  `old_values` longtext DEFAULT NULL CHECK (json_valid(`old_values`)),
  `new_values` longtext DEFAULT NULL CHECK (json_valid(`new_values`)),
  `ip_address` varchar(45) DEFAULT NULL,
  `user_agent` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
