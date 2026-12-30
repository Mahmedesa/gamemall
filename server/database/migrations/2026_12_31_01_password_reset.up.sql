-- Links for a forgotten password (app/Services/PasswordService.php). Only adds a table.
-- Safe to run more than once. Revert with 2026_12_31_01_password_reset.down.sql.
CREATE TABLE IF NOT EXISTS `auth_password_resets` (
  `reset_id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `auth_id` bigint(20) UNSIGNED NOT NULL,
  `token_hash` char(64) NOT NULL,            -- sha256; the token itself is only in the email
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`reset_id`),
  UNIQUE KEY `uq_reset_token` (`token_hash`),
  KEY `idx_reset_account` (`auth_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
