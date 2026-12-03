-- Part D1: optional vendor size chart in cm. No rows = clients use the standard chart.
-- Revert with 2026_12_03_03_product_size_chart.down.sql.

CREATE TABLE IF NOT EXISTS shop_product_size_chart (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  product_id  INT          NOT NULL,
  size_label  VARCHAR(16)  NOT NULL,   -- XS, S, M, L, XL, XXL, 38, 40 ...
  variant_id  INT          NULL,       -- links to shop_product_variants.variant_id, if any
  chest_cm    DECIMAL(5,1) NULL,       -- chest (men) / bust (women)
  waist_cm    DECIMAL(5,1) NULL,
  hips_cm     DECIMAL(5,1) NULL,
  length_cm   DECIMAL(5,1) NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  UNIQUE KEY uq_size_chart_product_size (product_id, size_label),
  KEY idx_size_chart_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
