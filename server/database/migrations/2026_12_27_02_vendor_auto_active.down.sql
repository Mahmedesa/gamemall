-- undo 2026_12_27_02
-- Puts back to "pending" only the vendors this migration made active and nobody changed since:
-- still active, and "auto_active" is their newest decision in audit_logs.
--
-- What it cannot restore:
--   * Vendors who signed up under the new rule stay active; they were never "pending".
--   * A vendor an admin blocked or restored after the migration keeps that newer status.
--   * Stores, products, rental requests and adverts made in between stay.
--   * The old "wait for approval" rule itself is in the code: put the older code back too,
--     or these vendors stay blocked until an admin presses "restore".
-- The log rows of the migration stay, and each vendor put back gets a new one.
-- Safe to run more than once.

START TRANSACTION;

CREATE TEMPORARY TABLE `vendors_back_to_pending` AS
SELECT a.`auth_id`, a.`vendor_id`
  FROM `auth_accounts` a
  JOIN (SELECT `entity_id`, MAX(`id`) AS `last_id`
          FROM `audit_logs`
         WHERE `entity_type` = 'vendor'
           AND `action` IN ('approve', 'reject', 'block', 'restore', 'auto_active', 'auto_active_undo')
         GROUP BY `entity_id`) d ON d.`entity_id` = a.`vendor_id`
  JOIN `audit_logs` l ON l.`id` = d.`last_id` AND l.`action` = 'auto_active'
 WHERE a.`account_type` = 'vendor' AND a.`status` = 'active';

INSERT INTO `audit_logs` (`user_id`, `action`, `entity_type`, `entity_id`, `old_values`, `new_values`)
SELECT NULL, 'auto_active_undo', 'vendor', `vendor_id`,
       '{"status":"active"}',
       '{"status":"pending","reason":null,"migration":"2026_12_27_02_vendor_auto_active"}'
  FROM `vendors_back_to_pending`;

UPDATE `auth_accounts` a
  JOIN `vendors_back_to_pending` b ON b.`auth_id` = a.`auth_id`
   SET a.`status` = 'pending';

COMMIT;

DROP TEMPORARY TABLE `vendors_back_to_pending`;
