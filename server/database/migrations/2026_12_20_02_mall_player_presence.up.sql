-- Who is in the mall right now and where (web + app see each other).
-- One row per customer, overwritten by POST /api/mall/presence about once a second.
-- Revert with 2026_12_20_02_mall_player_presence.down.sql.
CREATE TABLE IF NOT EXISTS `mall_player_presence` (
  `customer_id` int(11) NOT NULL,
  `scene` varchar(32) NOT NULL DEFAULT 'mall',       -- 'mall' or 'store:<store_id>'
  `x` decimal(9,2) NOT NULL DEFAULT 0.00,
  `y` decimal(9,2) NOT NULL DEFAULT 0.00,
  `z` decimal(9,2) NOT NULL DEFAULT 0.00,
  `rot_y` decimal(7,3) NOT NULL DEFAULT 0.000,       -- radians, same as the web (three.js) and Unity EulerY*Deg2Rad
  `state` varchar(8) NOT NULL DEFAULT 'idle',        -- idle | walk | run
  `client` varchar(8) NOT NULL DEFAULT 'web',        -- web | app
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`customer_id`),
  KEY `idx_presence_scene_time` (`scene`, `updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
