-- Manual ordering of categories (POS / filters show them in this order).
ALTER TABLE categories ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

-- Backfill: keep today's order (creation order) per tenant/branch scope.
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY tenant_id, branch_id ORDER BY created_at, id
         ) AS rn
  FROM categories
)
UPDATE categories c
SET sort_order = r.rn
FROM ranked r
WHERE c.id = r.id AND c.sort_order = 0;
