-- Removes the ages and weights that shop owners entered.
ALTER TABLE `shop_product_size_chart`
  DROP COLUMN `age_from`, DROP COLUMN `age_to`, DROP COLUMN `weight_from`, DROP COLUMN `weight_to`;
