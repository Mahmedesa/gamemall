-- undo 2026_12_22_01
-- Rejected vendors become suspended (they cannot sign in), because the old list has no "rejected".
-- shop_vendors_com.phone and audit_logs stay: the live schema had them before this migration.
UPDATE `auth_accounts` SET `status` = 'suspended' WHERE `status` = 'rejected';
ALTER TABLE `auth_accounts`
  MODIFY `status` enum('active','pending','suspended','deleted') NOT NULL DEFAULT 'pending';
DROP TABLE IF EXISTS `auth_rate_limits`;
