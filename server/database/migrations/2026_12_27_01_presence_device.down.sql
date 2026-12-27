-- undo 2026_12_27_01
ALTER TABLE `mall_player_presence`
  DROP COLUMN `present`,
  DROP COLUMN `view`,
  DROP COLUMN `device`;
