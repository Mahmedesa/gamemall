-- Part A1: 3D try-on fields on products (web / mobile parity).
-- Additive only. Revert with 2026_12_03_01_product_tryon.down.sql.
-- Works on MySQL 8 and MariaDB 10.5+.

ALTER TABLE shop_vendors_products
  ADD COLUMN tryon_type         VARCHAR(16)  NULL,                    -- tee|shirt|sweater|pants|dress|skirt|abaya|galabeya|headphones|cap|glasses
  ADD COLUMN tryon_glb_m        VARCHAR(255) NULL,                    -- relative path, e.g. upload/tryon/123/v2/shirt_m.glb
  ADD COLUMN tryon_glb_f        VARCHAR(255) NULL,
  ADD COLUMN tryon_version      INT          NOT NULL DEFAULT 0,      -- bumped by the worker on every successful build
  ADD COLUMN tryon_status       VARCHAR(12)  NOT NULL DEFAULT 'none', -- none|queued|running|review|ready|failed|no_type
  ADD COLUMN tryon_error        VARCHAR(255) NULL,                    -- last failure / rejection reason (vendor screen only)
  ADD COLUMN tryon_type_manual  TINYINT(1)   NOT NULL DEFAULT 0,      -- 1 = vendor picked the type, do not re-detect
  ADD COLUMN tryon_queued_at    DATETIME     NULL,                    -- when the build was queued / started (worker order + crash recovery)
  ADD INDEX idx_products_tryon_status (tryon_status, tryon_queued_at);
