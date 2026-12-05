-- 340_booking_catalog_and_core.sql   (PENDING — dev/test only; see DESIGN_BOOKING_ENGINE_PHASE3.md §2, §9)
-- Booking engine core. Additive only: creates new booking_* objects, touches no existing table.
-- Independent of 320–323 (wash queue, other session): references none of their objects.
-- Idempotent: IF NOT EXISTS everywhere; safe to apply twice.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Catalog: resource types and the explicit activity -> allowed types rule (note 1)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_resource_types (
  code        TEXT PRIMARY KEY,
  name_ar     TEXT NOT NULL,
  name_en     TEXT NOT NULL
);
INSERT INTO booking_resource_types (code, name_ar, name_en) VALUES
  ('table',      'طاولة',  'Table'),
  ('seat',       'جلسة',   'Seating'),
  ('lane',       'مسار',   'Lane'),
  ('bay',        'موقع',   'Bay'),
  ('technician', 'فني',    'Technician'),
  ('room',       'غرفة',   'Room'),
  ('staff',      'موظف',   'Staff')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS booking_activity_resource_types (
  activity_code TEXT NOT NULL,
  type_code     TEXT NOT NULL REFERENCES booking_resource_types(code),
  PRIMARY KEY (activity_code, type_code)
);
INSERT INTO booking_activity_resource_types (activity_code, type_code) VALUES
  ('restaurant', 'table'),
  ('cafe',       'table'),
  ('cafe',       'seat'),
  ('car_wash',   'lane'),
  ('car_wash',   'staff'),
  ('workshop',   'bay'),
  ('workshop',   'technician'),
  ('services',   'room'),
  ('services',   'staff')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- Per-tenant rollout flags (internal; NOT a user-facing setting). §9, §9.1
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_tenant_flags (
  tenant_id                  UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  booking_engine_enabled     BOOLEAN     NOT NULL DEFAULT false,
  engine_activated_at        TIMESTAMPTZ,            -- set once, never cleared
  legacy_release_on_checkout BOOLEAN     NOT NULL DEFAULT true,
  guard_mode                 TEXT        NOT NULL DEFAULT 'off' CHECK (guard_mode IN ('off','warn','enforce')),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_activated_never_legacy CHECK (engine_activated_at IS NULL OR legacy_release_on_checkout = false),
  CONSTRAINT chk_enabled_needs_activation CHECK (NOT booking_engine_enabled OR engine_activated_at IS NOT NULL)
);

CREATE OR REPLACE FUNCTION fn_booking_flags_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.engine_activated_at IS NOT NULL THEN
    IF NEW.engine_activated_at IS DISTINCT FROM OLD.engine_activated_at THEN
      RAISE EXCEPTION 'BOOKING_ACTIVATION_PERMANENT: engine_activated_at cannot be changed or cleared';
    END IF;
    IF NEW.legacy_release_on_checkout THEN
      RAISE EXCEPTION 'BOOKING_ACTIVATION_PERMANENT: release-on-checkout cannot be re-enabled after activation';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_booking_flags_guard ON booking_tenant_flags;
CREATE TRIGGER trg_booking_flags_guard BEFORE UPDATE ON booking_tenant_flags
  FOR EACH ROW EXECUTE FUNCTION fn_booking_flags_guard();

-- ---------------------------------------------------------------------------
-- Settings: tenant row (branch_id NULL) + optional branch override rows (note 2, 6)
-- NULL column in a branch row = inherit the tenant value.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_settings (
  id                        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id                 UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id                 UUID REFERENCES branches(id) ON DELETE CASCADE,
  no_show_minutes           INTEGER CHECK (no_show_minutes BETWEEN 1 AND 240),
  call_response_minutes     INTEGER CHECK (call_response_minutes BETWEEN 1 AND 120),
  cleaning_minutes          INTEGER CHECK (cleaning_minutes BETWEEN 0 AND 120),
  reservation_minutes       INTEGER CHECK (reservation_minutes BETWEEN 5 AND 720),
  hold_minutes              INTEGER CHECK (hold_minutes BETWEEN 1 AND 60),
  updated_by                UUID,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_settings_tenant ON booking_settings(tenant_id) WHERE branch_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_settings_branch ON booking_settings(tenant_id, branch_id) WHERE branch_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Resources (FK-enforced allowed type per activity; `kind` is a display label only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_resources (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id     UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  activity_code TEXT NOT NULL,
  type_code     TEXT NOT NULL,
  kind          TEXT,
  name          TEXT NOT NULL,
  capacity      INTEGER NOT NULL DEFAULT 1 CHECK (capacity > 0),
  table_id      UUID REFERENCES tables(id) ON DELETE SET NULL,
  user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  enabled       BOOLEAN NOT NULL DEFAULT true,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (activity_code, type_code) REFERENCES booking_activity_resource_types(activity_code, type_code),
  CONSTRAINT chk_table_type CHECK (table_id IS NULL OR type_code IN ('table','seat'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_resources_table ON booking_resources(table_id) WHERE table_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_booking_resources_scope ON booking_resources(tenant_id, branch_id, activity_code) WHERE deleted_at IS NULL;

-- Services and the resource types (with quantity) each one needs (note 7)
CREATE TABLE IF NOT EXISTS booking_services (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  activity_code    TEXT NOT NULL,
  name             TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  enabled          BOOLEAN NOT NULL DEFAULT true,
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS booking_service_resource_types (
  service_id    UUID NOT NULL REFERENCES booking_services(id) ON DELETE CASCADE,
  activity_code TEXT NOT NULL,
  type_code     TEXT NOT NULL,
  qty           INTEGER NOT NULL DEFAULT 1 CHECK (qty BETWEEN 1 AND 10),
  PRIMARY KEY (service_id, type_code),
  FOREIGN KEY (activity_code, type_code) REFERENCES booking_activity_resource_types(activity_code, type_code)
);

-- ---------------------------------------------------------------------------
-- Service session (real occupancy), separate from invoices: order_id is a link only (note 8)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_sessions (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id      UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  activity_code  TEXT NOT NULL,
  source         TEXT NOT NULL CHECK (source IN ('walk_in','reservation','waitlist','legacy','migration')),
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
  order_id       UUID REFERENCES orders(id) ON DELETE SET NULL,
  reservation_id UUID REFERENCES table_reservations(id) ON DELETE SET NULL,
  waitlist_id    UUID REFERENCES waitlist_entries(id) ON DELETE SET NULL,
  party_size     INTEGER,
  started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at       TIMESTAMPTZ,
  ended_by       UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_session_end CHECK ((status = 'ended') = (ended_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_booking_sessions_active ON booking_sessions(tenant_id, branch_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_booking_sessions_order ON booking_sessions(order_id) WHERE order_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Assignments: the single source of resource time occupancy.
-- EXCLUDE makes overlapping live periods on one resource impossible (note 3) —
-- current, future, cleaning and holds alike. Half-open ranges: 8–9 and 9–10 coexist.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_assignments (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id      UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  resource_id    UUID NOT NULL REFERENCES booking_resources(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('hold','booked','occupied','cleaning')),
  session_id     UUID REFERENCES booking_sessions(id) ON DELETE CASCADE,
  reservation_id UUID REFERENCES table_reservations(id) ON DELETE CASCADE,
  waitlist_id    UUID REFERENCES waitlist_entries(id) ON DELETE CASCADE,
  period         TSTZRANGE NOT NULL CHECK (NOT isempty(period) AND lower(period) IS NOT NULL),
  released_at    TIMESTAMPTZ,
  release_reason TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ex_booking_no_overlap EXCLUDE USING gist (resource_id WITH =, period WITH &&) WHERE (released_at IS NULL)
);
CREATE INDEX IF NOT EXISTS idx_booking_assign_live ON booking_assignments(tenant_id, branch_id, kind) WHERE released_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_booking_assign_session ON booking_assignments(session_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_booking_assign_res ON booking_assignments(reservation_id) WHERE reservation_id IS NOT NULL;

-- Append-only audit trail
CREATE TABLE IF NOT EXISTS booking_events (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  branch_id   UUID,
  entity      TEXT NOT NULL,
  entity_id   UUID,
  action      TEXT NOT NULL,
  actor_id    UUID,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_booking_events_scope ON booking_events(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_booking_events_action ON booking_events(tenant_id, action);

CREATE OR REPLACE FUNCTION fn_booking_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'BOOKING_EVENTS_APPEND_ONLY';
END $$;
DROP TRIGGER IF EXISTS trg_booking_events_append_only ON booking_events;
CREATE TRIGGER trg_booking_events_append_only BEFORE UPDATE OR DELETE ON booking_events
  FOR EACH ROW EXECUTE FUNCTION fn_booking_events_append_only();

-- Idempotency: a client request_key produces exactly one result
CREATE TABLE IF NOT EXISTS booking_requests (
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  operation   TEXT NOT NULL,
  result      JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, request_key)
);

-- ---------------------------------------------------------------------------
-- Grants (server uses service_role) + tenant-session RLS like 084
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['booking_resource_types','booking_activity_resource_types','booking_tenant_flags',
    'booking_settings','booking_resources','booking_services','booking_service_resource_types',
    'booking_sessions','booking_assignments','booking_events','booking_requests']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO service_role', t);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE, SELECT ON SEQUENCE booking_events_id_seq TO service_role;
  END IF;
END $$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['booking_tenant_flags','booking_settings','booking_resources','booking_services',
    'booking_sessions','booking_assignments','booking_events','booking_requests']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'tenant_session_isolation') THEN
      EXECUTE format($p$CREATE POLICY tenant_session_isolation ON %I FOR ALL
        USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
        WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down): DROP TABLE booking_requests, booking_events, booking_assignments, booking_sessions,
--   booking_service_resource_types, booking_services, booking_resources, booking_settings,
--   booking_tenant_flags, booking_activity_resource_types, booking_resource_types CASCADE;
--   DROP FUNCTION fn_booking_flags_guard(), fn_booking_events_append_only();
