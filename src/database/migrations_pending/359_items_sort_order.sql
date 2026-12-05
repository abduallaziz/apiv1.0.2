-- Manual ordering of items/services (POS grid + items list default order).
ALTER TABLE items ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

-- Backfill: keep today's creation order per tenant/branch scope.
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY tenant_id, branch_id ORDER BY created_at, id
         ) AS rn
  FROM items
)
UPDATE items i
SET sort_order = r.rn
FROM ranked r
WHERE i.id = r.id AND i.sort_order = 0;
