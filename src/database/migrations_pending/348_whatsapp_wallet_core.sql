-- 348_whatsapp_wallet_core.sql   (PENDING — dev/test only). DESIGN_WHATSAPP_PHASE5 v4.2 §7, §9, §16.
-- Company Wallet (one per tenant, milli-riyal), append-only ledger with 4 deltas + 4 snapshots + seq,
-- purchases, payment events, message reservations (financial side of a message), refunds and their
-- allocations, revenue / Meta-cost entries, reconciliation items and wallet integrity incidents.
-- Writes happen ONLY through the 349 functions (service_role). Additive: no existing table touched.

-- ---------------------------------------------------------------------------
-- wallet
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_wallets (
  tenant_id                UUID PRIMARY KEY REFERENCES tenants(id),
  available_mr             BIGINT NOT NULL DEFAULT 0 CHECK (available_mr >= 0),
  reserved_mr              BIGINT NOT NULL DEFAULT 0 CHECK (reserved_mr >= 0),
  refund_pending_mr        BIGINT NOT NULL DEFAULT 0 CHECK (refund_pending_mr >= 0),
  consumed_mr              BIGINT NOT NULL DEFAULT 0 CHECK (consumed_mr >= 0),
  low_balance_threshold_mr BIGINT CHECK (low_balance_threshold_mr IS NULL OR low_balance_threshold_mr >= 0),
  integrity_hold           BOOLEAN NOT NULL DEFAULT false,   -- set by verification; stops reserve + admin adjust
  seq                      BIGINT NOT NULL DEFAULT 0,        -- last ledger seq
  environment              TEXT NOT NULL DEFAULT 'test' CHECK (environment IN ('test','live')),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- ledger (append-only). Deltas must match the kind matrix (§7.2.1); integrity_fix is the only free one.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_wallet_ledger (
  id                    BIGSERIAL PRIMARY KEY,
  tenant_id             UUID NOT NULL REFERENCES wa_wallets(tenant_id),
  seq                   BIGINT NOT NULL,
  kind                  TEXT NOT NULL CHECK (kind IN (
                          'credit_purchase','admin_credit','admin_debit','reconcile_credit',
                          'reserve','settle','release','refund_hold','refund_complete','refund_cancel',
                          'integrity_fix','expire')),
  amount_mr             BIGINT NOT NULL CHECK (amount_mr >= 0),
  d_available_mr        BIGINT NOT NULL,
  d_reserved_mr         BIGINT NOT NULL,
  d_refund_pending_mr   BIGINT NOT NULL,
  d_consumed_mr         BIGINT NOT NULL,
  available_after_mr    BIGINT NOT NULL,
  reserved_after_mr     BIGINT NOT NULL,
  refund_pending_after_mr BIGINT NOT NULL,
  consumed_after_mr     BIGINT NOT NULL,
  purchase_id           UUID,
  message_id            UUID,
  refund_id             UUID,
  refund_allocation_id  UUID,
  incident_id           UUID,
  branch_id             UUID,
  actor_id              UUID,
  reason                TEXT,
  reference             TEXT,
  idempotency_key       TEXT NOT NULL,
  environment           TEXT NOT NULL CHECK (environment IN ('test','live')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_ledger_seq UNIQUE (tenant_id, seq),
  CONSTRAINT uq_wa_ledger_idem UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT wa_ledger_amount_positive CHECK (kind = 'integrity_fix' OR amount_mr > 0)
);
CREATE INDEX IF NOT EXISTS idx_wa_ledger_message ON wa_wallet_ledger (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wa_ledger_branch ON wa_wallet_ledger (tenant_id, branch_id, created_at);

-- kind matrix: the single source of truth for the four deltas
CREATE OR REPLACE FUNCTION fn_wa__deltas(p_kind TEXT, a BIGINT,
  OUT d_av BIGINT, OUT d_res BIGINT, OUT d_rp BIGINT, OUT d_con BIGINT)
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  d_av := 0; d_res := 0; d_rp := 0; d_con := 0;
  CASE p_kind
    WHEN 'credit_purchase'  THEN d_av := a;
    WHEN 'admin_credit'     THEN d_av := a;
    WHEN 'admin_debit'      THEN d_av := -a;
    WHEN 'reconcile_credit' THEN d_av := a;  d_con := -a;
    WHEN 'reserve'          THEN d_av := -a; d_res := a;
    WHEN 'settle'           THEN d_res := -a; d_con := a;
    WHEN 'release'          THEN d_av := a;  d_res := -a;
    WHEN 'refund_hold'      THEN d_av := -a; d_rp := a;
    WHEN 'refund_complete'  THEN d_rp := -a;
    WHEN 'refund_cancel'    THEN d_av := a;  d_rp := -a;
    WHEN 'expire'           THEN d_av := -a;
    ELSE RAISE EXCEPTION 'WA_LEDGER_KIND: kind % has no fixed matrix', p_kind;
  END CASE;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d RECORD;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'WA_APPEND_ONLY: wa_wallet_ledger rows can never be updated or deleted';
  END IF;
  IF NEW.kind <> 'integrity_fix' THEN
    SELECT * INTO d FROM fn_wa__deltas(NEW.kind, NEW.amount_mr);
    IF (NEW.d_available_mr, NEW.d_reserved_mr, NEW.d_refund_pending_mr, NEW.d_consumed_mr)
       IS DISTINCT FROM (d.d_av, d.d_res, d.d_rp, d.d_con) THEN
      RAISE EXCEPTION 'WA_LEDGER_MATRIX: deltas do not match kind %', NEW.kind;
    END IF;
  ELSIF NEW.incident_id IS NULL OR NEW.reason IS NULL OR NEW.reference IS NULL THEN
    RAISE EXCEPTION 'WA_LEDGER_MATRIX: integrity_fix needs incident, reason and reference';
  ELSIF NOT EXISTS (SELECT 1 FROM wa_wallet_incidents i
                     WHERE i.id = NEW.incident_id AND i.tenant_id = NEW.tenant_id AND i.status = 'open') THEN
    RAISE EXCEPTION 'WA_LEDGER_MATRIX: integrity_fix needs an OPEN incident of the same tenant';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wa_ledger_guard ON wa_wallet_ledger;
CREATE TRIGGER trg_wa_ledger_guard BEFORE INSERT OR UPDATE OR DELETE ON wa_wallet_ledger
  FOR EACH ROW EXECUTE FUNCTION fn_wa_ledger_guard();

-- ---------------------------------------------------------------------------
-- purchases + payment events (provider is 'mock' unless environment = 'live')
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_purchases (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id           UUID NOT NULL REFERENCES wa_wallets(tenant_id),
  branch_id           UUID,
  package_id          UUID NOT NULL REFERENCES wa_packages(id),
  price_mr            BIGINT NOT NULL CHECK (price_mr > 0),
  credit_mr           BIGINT NOT NULL CHECK (credit_mr > 0),
  tax_policy_id       UUID NOT NULL REFERENCES wa_tax_policies(id),
  vat_rate            NUMERIC(6,4) NOT NULL,
  vat_amount_mr       BIGINT NOT NULL CHECK (vat_amount_mr >= 0),
  total_mr            BIGINT NOT NULL CHECK (total_mr > 0),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','cancelled')),
  provider            TEXT NOT NULL DEFAULT 'mock',
  provider_payment_id TEXT,
  idempotency_key     TEXT NOT NULL,
  environment         TEXT NOT NULL CHECK (environment IN ('test','live')),
  created_by          UUID,
  paid_at             TIMESTAMPTZ,
  credited_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_purchase_idem UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT wa_purchase_mock_in_test CHECK ((environment = 'test' AND provider = 'mock') OR (environment = 'live' AND provider <> 'mock')),
  CONSTRAINT wa_purchase_total CHECK (total_mr = price_mr + vat_amount_mr)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_purchase_provider_payment ON wa_purchases (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wa_purchases_tenant ON wa_purchases (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS wa_payment_events (
  id                   BIGSERIAL PRIMARY KEY,
  provider             TEXT NOT NULL,
  provider_event_id    TEXT NOT NULL,
  type                 TEXT NOT NULL CHECK (type IN ('payment','refund')),
  tenant_id            UUID,
  purchase_id          UUID,
  refund_allocation_id UUID,
  payload              JSONB NOT NULL DEFAULT '{}'::jsonb,
  result               TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_payment_event UNIQUE (provider, provider_event_id)
);

-- ---------------------------------------------------------------------------
-- reservations: the financial record of one message (wa_messages, phase C, will reference message_id)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_reservations (
  message_id            UUID PRIMARY KEY,
  tenant_id             UUID NOT NULL REFERENCES wa_wallets(tenant_id),
  branch_id             UUID,
  rate_id               UUID NOT NULL REFERENCES wa_rates(id),
  amount_mr             BIGINT NOT NULL CHECK (amount_mr > 0),       -- price locked at reservation
  meta_cost_estimate    NUMERIC(18,6) NOT NULL,                       -- in cost_currency, full precision
  cost_currency         TEXT NOT NULL,
  fx_rate               NUMERIC(18,8) NOT NULL,
  status                TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','settled','released')),
  billing_status        TEXT NOT NULL DEFAULT 'pending'
    CHECK (billing_status IN ('pending','billable','not_billable','under_review')),
  billing_evidence      TEXT CHECK (billing_evidence IN ('delivered_webhook','pricing_webhook','meta_invoice','manual_ref')),
  evidence_reference    TEXT,
  release_reason        TEXT,
  reconcile_credited_at TIMESTAMPTZ,
  environment           TEXT NOT NULL CHECK (environment IN ('test','live')),
  reserved_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  settled_at            TIMESTAMPTZ,
  released_at           TIMESTAMPTZ,
  CONSTRAINT wa_res_settled_needs_evidence CHECK (status <> 'settled' OR billing_evidence IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_wa_res_tenant_branch ON wa_reservations (tenant_id, branch_id, reserved_at);
CREATE INDEX IF NOT EXISTS idx_wa_res_open ON wa_reservations (reserved_at) WHERE status = 'reserved';

-- ---------------------------------------------------------------------------
-- refunds + allocations (each allocation settles independently, §16.2)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_refunds (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id         UUID NOT NULL REFERENCES wa_wallets(tenant_id),
  amount_mr         BIGINT NOT NULL CHECK (amount_mr > 0),
  status            TEXT NOT NULL DEFAULT 'in_review' CHECK (status IN (
                      'in_review','in_progress','completed','partially_completed','failed','rejected')),
  flags             TEXT[] NOT NULL DEFAULT '{}',
  controls_snapshot JSONB NOT NULL,
  idempotency_key   TEXT NOT NULL,
  requested_by      UUID,
  reviewed_by       UUID,
  review_note       TEXT,
  environment       TEXT NOT NULL CHECK (environment IN ('test','live')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at        TIMESTAMPTZ,
  closed_at         TIMESTAMPTZ,
  CONSTRAINT uq_wa_refund_idem UNIQUE (tenant_id, idempotency_key)
);
-- R1: one open request per tenant
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_refund_one_open ON wa_refunds (tenant_id)
  WHERE status IN ('in_review','in_progress');

CREATE TABLE IF NOT EXISTS wa_refund_allocations (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  refund_id            UUID NOT NULL REFERENCES wa_refunds(id),
  tenant_id            UUID NOT NULL,
  purchase_id          UUID NOT NULL REFERENCES wa_purchases(id),
  parent_allocation_id UUID REFERENCES wa_refund_allocations(id),
  amount_mr            BIGINT NOT NULL CHECK (amount_mr > 0),        -- wallet credit refunded
  gateway_amount_mr    BIGINT NOT NULL CHECK (gateway_amount_mr > 0),-- money back incl. its VAT share
  status               TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','submitted','manual_required','succeeded','failed')),
  gateway_ref          TEXT,
  gateway_fee_mr       BIGINT NOT NULL DEFAULT 0 CHECK (gateway_fee_mr >= 0),  -- Sefay's expense
  error                TEXT,
  submitted_at         TIMESTAMPTZ,
  resolved_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wa_alloc_refund ON wa_refund_allocations (refund_id);
CREATE INDEX IF NOT EXISTS idx_wa_alloc_purchase ON wa_refund_allocations (purchase_id);

-- ---------------------------------------------------------------------------
-- revenue / Meta cost (separate), reconciliation, integrity incidents
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_revenue_entries (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  branch_id   UUID,
  message_id  UUID NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('settle','reverse')),
  amount_mr   BIGINT NOT NULL,                 -- negative for reverse
  environment TEXT NOT NULL CHECK (environment IN ('test','live')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_revenue UNIQUE (message_id, kind)
);

CREATE TABLE IF NOT EXISTS wa_meta_cost_entries (
  id            BIGSERIAL PRIMARY KEY,
  tenant_id     UUID NOT NULL,
  branch_id     UUID,
  message_id    UUID NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('estimate','actual','variance')),
  amount        NUMERIC(18,6) NOT NULL,
  currency      TEXT NOT NULL,
  fx_rate       NUMERIC(18,8) NOT NULL,
  environment   TEXT NOT NULL CHECK (environment IN ('test','live')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wa_meta_cost_msg ON wa_meta_cost_entries (message_id);

CREATE TABLE IF NOT EXISTS wa_reconciliation_items (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID,
  kind        TEXT NOT NULL CHECK (kind IN ('unresolved_message','cost_variance','refund_conflict','payment_mismatch')),
  ref_type    TEXT NOT NULL,
  ref_id      UUID,
  details     JSONB NOT NULL DEFAULT '{}'::jsonb,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution  TEXT,
  resolved_by UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_wa_recon_open ON wa_reconciliation_items (kind, created_at) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS wa_wallet_incidents (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id       UUID NOT NULL REFERENCES wa_wallets(tenant_id),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  severity        TEXT NOT NULL DEFAULT 'critical',
  diffs           JSONB NOT NULL,          -- evidence: per-balance wallet vs ledger
  wallet_snapshot JSONB NOT NULL,
  chain_ok        BOOLEAN NOT NULL,
  root_cause      TEXT,
  reference       TEXT,
  before_values   JSONB,
  after_values    JSONB,
  resolved_by     UUID,
  detected_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_incident_open ON wa_wallet_incidents (tenant_id) WHERE status = 'open';

-- ---------------------------------------------------------------------------
-- grants + tenant-session RLS (same pattern as 084 / 340).
-- service_role gets SELECT ONLY: every write goes through the SECURITY DEFINER functions of 349,
-- so the API can never UPDATE a balance or a ledger row directly.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['wa_wallets','wa_wallet_ledger','wa_purchases','wa_payment_events','wa_reservations',
    'wa_refunds','wa_refund_allocations','wa_revenue_entries','wa_meta_cost_entries','wa_reconciliation_items',
    'wa_wallet_incidents']
  LOOP
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    -- Supabase default privileges grant ALL to anon/authenticated/service_role: take it back explicitly
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE format('REVOKE ALL ON %I FROM service_role', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['wa_wallets','wa_wallet_ledger','wa_purchases','wa_reservations','wa_refunds',
    'wa_refund_allocations','wa_revenue_entries','wa_meta_cost_entries','wa_wallet_incidents']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'tenant_session_isolation') THEN
      EXECUTE format($p$CREATE POLICY tenant_session_isolation ON %I FOR ALL
        USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
        WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down, only while every wa_wallet_ledger is empty — financial history is never dropped):
--   DROP TABLE wa_wallet_incidents, wa_reconciliation_items, wa_meta_cost_entries, wa_revenue_entries,
--   wa_refund_allocations, wa_refunds, wa_reservations, wa_payment_events, wa_purchases, wa_wallet_ledger,
--   wa_wallets CASCADE; DROP FUNCTION fn_wa_ledger_guard(), fn_wa__deltas(TEXT, BIGINT);
