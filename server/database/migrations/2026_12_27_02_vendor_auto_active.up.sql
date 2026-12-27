-- Sign-up no longer waits for an admin: vendors who are still waiting become active.
-- Rejected, suspended and deleted vendors, and all other account types, are not touched.
-- Needs 2026_12_22_01_registration (audit_logs). Does not depend on any other migration.
-- Run it after the new code is live, so nobody signs up as "pending" after it.
-- Safe to run more than once: a second run finds nobody waiting and logs nothing.
-- Revert with 2026_12_27_02_vendor_auto_active.down.sql.

START TRANSACTION;

-- One log row per vendor, before the change. No user_id: nobody decided this one by one.
INSERT INTO `audit_logs` (`user_id`, `action`, `entity_type`, `entity_id`, `old_values`, `new_values`)
SELECT NULL, 'auto_active', 'vendor', `vendor_id`,
       '{"status":"pending"}',
       '{"status":"active","reason":null,"migration":"2026_12_27_02_vendor_auto_active"}'
  FROM `auth_accounts`
 WHERE `account_type` = 'vendor' AND `status` = 'pending' AND `vendor_id` IS NOT NULL
   FOR UPDATE;

UPDATE `auth_accounts`
   SET `status` = 'active'
 WHERE `account_type` = 'vendor' AND `status` = 'pending' AND `vendor_id` IS NOT NULL;

COMMIT;
