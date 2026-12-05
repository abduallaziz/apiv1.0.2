-- 324_items_open_price.sql  (open-price items — approved 2026-12-05, "Approved – Proceed with Implementation")
-- A service/item flagged is_open_price has no fixed price: the cashier enters it at sale time (must be > 0).
-- ADDITIVE and idempotent. DEFAULT false => every existing item/tenant behaves exactly as before.
-- ROLLBACK: ALTER TABLE items DROP COLUMN IF EXISTS is_open_price;

ALTER TABLE items ADD COLUMN IF NOT EXISTS is_open_price BOOLEAN NOT NULL DEFAULT false;
