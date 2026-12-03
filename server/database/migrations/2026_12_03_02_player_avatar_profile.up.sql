-- Part B1: avatar profile document per customer (same JSON the app keeps in xcity_avatar.json).
-- The existing `avatar` column (emoji icon on the app's profile screen) is left untouched.
-- Revert with 2026_12_03_02_player_avatar_profile.down.sql.

ALTER TABLE shop_player_profiles
  ADD COLUMN avatar_profile    JSON   NULL,   -- MariaDB stores JSON as LONGTEXT with a JSON_VALID check
  ADD COLUMN avatar_updated_at BIGINT NULL;   -- epoch ms, copied from the document's updatedAt
