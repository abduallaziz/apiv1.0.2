-- 341_booking_extend_reservations_waitlist.sql   (PENDING — dev/test only)
-- Additive only: new nullable columns + widened status CHECKs. Every existing value stays valid,
-- every existing read keeps its shape. `seated` is kept (legacy == assigned).

ALTER TABLE table_reservations
  ADD COLUMN IF NOT EXISTS branch_id     UUID REFERENCES branches(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS activity_code TEXT,
  ADD COLUMN IF NOT EXISTS start_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS service_id    UUID REFERENCES booking_services(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS session_id    UUID REFERENCES booking_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS late_accepted_by UUID,
  ADD COLUMN IF NOT EXISTS version       INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS legacy        BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ;

ALTER TABLE table_reservations DROP CONSTRAINT IF EXISTS table_reservations_status_check;
ALTER TABLE table_reservations ADD CONSTRAINT table_reservations_status_check
  CHECK (status IN ('confirmed','checked_in','seated','completed','cancelled','no_show'));
ALTER TABLE table_reservations DROP CONSTRAINT IF EXISTS chk_reservation_period;
ALTER TABLE table_reservations ADD CONSTRAINT chk_reservation_period
  CHECK (start_at IS NULL OR end_at IS NULL OR end_at > start_at);
CREATE INDEX IF NOT EXISTS idx_reservations_branch_start ON table_reservations(tenant_id, branch_id, start_at) WHERE deleted_at IS NULL;

ALTER TABLE waitlist_entries
  ADD COLUMN IF NOT EXISTS activity_code  TEXT,
  ADD COLUMN IF NOT EXISTS number         INTEGER,
  ADD COLUMN IF NOT EXISTS queue_key      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS preferred_kind TEXT,
  ADD COLUMN IF NOT EXISTS called_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS call_deadline  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS session_id     UUID REFERENCES booking_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ended_reason   TEXT,
  ADD COLUMN IF NOT EXISTS version        INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at     TIMESTAMPTZ;

ALTER TABLE waitlist_entries DROP CONSTRAINT IF EXISTS waitlist_entries_status_check;
ALTER TABLE waitlist_entries ADD CONSTRAINT waitlist_entries_status_check
  CHECK (status IN ('waiting','called','seated','cancelled','no_show','expired'));
CREATE INDEX IF NOT EXISTS idx_waitlist_queue ON waitlist_entries(tenant_id, branch_id, queue_key) WHERE status IN ('waiting','called');

-- ROLLBACK (down): restore the two original CHECKs (only valid while no new statuses exist),
--   DROP the added columns. Original columns/data are never modified by this file.
