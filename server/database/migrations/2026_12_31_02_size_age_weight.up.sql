-- Which age and weight each size fits, entered by the shop owner. Only adds empty columns.
-- Run once, before deploying the code. Revert with 2026_12_31_02_size_age_weight.down.sql.
ALTER TABLE `shop_product_size_chart`
  ADD COLUMN `age_from` tinyint(3) UNSIGNED DEFAULT NULL,    -- years
  ADD COLUMN `age_to` tinyint(3) UNSIGNED DEFAULT NULL,
  ADD COLUMN `weight_from` decimal(4,1) DEFAULT NULL,        -- kg
  ADD COLUMN `weight_to` decimal(4,1) DEFAULT NULL;
