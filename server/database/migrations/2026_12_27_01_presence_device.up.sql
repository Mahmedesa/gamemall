-- One account on two devices, and "stand where I was last" in the mall.
-- Only adds three columns. Used by PresenceService.php (/api/mall/presence, /api/mall/position).
-- Run it before deploying the code. Revert with 2026_12_27_01_presence_device.down.sql.
ALTER TABLE `mall_player_presence`
  ADD COLUMN `device` varchar(40) NOT NULL DEFAULT '',      -- the app start / browser tab that leads
  ADD COLUMN `view` decimal(7,3) DEFAULT NULL,              -- where the camera looks, atan2(x, z) in radians
  ADD COLUMN `present` tinyint(1) NOT NULL DEFAULT 1;       -- 0: left the mall, the row is only the saved place
