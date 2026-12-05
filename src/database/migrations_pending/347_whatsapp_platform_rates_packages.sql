-- 347_whatsapp_platform_rates_packages.sql   (PENDING — dev/test only). DESIGN_WHATSAPP_PHASE5 v4.2, phase B.
-- Platform-level WhatsApp config: gates (all CLOSED by default), rate cards (versioned, immutable),
-- tax policies (test only — no live policy exists), packages (TEST values only), platform expenses,
-- and an append-only audit of every change. Additive: no existing table is touched.

-- ---------------------------------------------------------------------------
-- shared append-only guard
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_wa_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'WA_APPEND_ONLY: % rows can never be updated or deleted', TG_TABLE_NAME;
END $$;

-- ---------------------------------------------------------------------------
-- platform singleton (gates G3–G5, sales switch, defaults, refund controls)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_platform (
  id                            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  live_sending_enabled          BOOLEAN NOT NULL DEFAULT false,
  commercial_sales_enabled      BOOLEAN NOT NULL DEFAULT false,
  central_billing_status        TEXT NOT NULL DEFAULT 'not_requested'
    CHECK (central_billing_status IN ('not_requested','requested','approved','rejected')),
  central_billing_reference     TEXT,
  meta_app_status               TEXT NOT NULL DEFAULT 'development'
    CHECK (meta_app_status IN ('development','in_review','live','suspended')),
  allowed_countries             TEXT[] NOT NULL DEFAULT ARRAY['SA'],
  webhook_base_url              TEXT,                                   -- placeholder until the domain
  default_low_balance_threshold_mr BIGINT NOT NULL DEFAULT 10000 CHECK (default_low_balance_threshold_mr >= 0), -- 10 SAR
  safety_margin_pct             NUMERIC(6,2) NOT NULL DEFAULT 10 CHECK (safety_margin_pct >= 0),
  unknown_review_after_hours    INT NOT NULL DEFAULT 72 CHECK (unknown_review_after_hours > 0),
  cooldown_seconds              INT NOT NULL DEFAULT 5 CHECK (cooldown_seconds >= 0),
  refund_controls               JSONB NOT NULL DEFAULT jsonb_build_object(
                                  'one_open_request', true,
                                  'review_below_mr', 10000,
                                  'review_max_requests', 2,
                                  'review_window_days', 90,
                                  'review_recent_purchase_days', 7,
                                  'review_buy_refund_unused_count', 2),
  updated_by                    UUID,
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- billing may only be "approved" once the Meta app is live and with a reference
  CONSTRAINT wa_platform_billing_needs_meta CHECK (
    central_billing_status <> 'approved' OR (meta_app_status = 'live' AND central_billing_reference IS NOT NULL)),
  -- live sending / commercial sales need the whole chain
  CONSTRAINT wa_platform_live_needs_billing CHECK (
    (NOT live_sending_enabled AND NOT commercial_sales_enabled)
    OR (central_billing_status = 'approved' AND meta_app_status = 'live'))
);
INSERT INTO wa_platform (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS wa_platform_audit (
  id          BIGSERIAL PRIMARY KEY,
  area        TEXT NOT NULL,          -- platform | rate | package | tax_policy | wallet_adjust | incident | refund
  entity_id   TEXT,
  before      JSONB,
  after       JSONB,
  actor_id    UUID,
  reason      TEXT,
  reference   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_wa_platform_audit_append_only ON wa_platform_audit;
CREATE TRIGGER trg_wa_platform_audit_append_only BEFORE UPDATE OR DELETE ON wa_platform_audit
  FOR EACH ROW EXECUTE FUNCTION fn_wa_append_only();

-- ---------------------------------------------------------------------------
-- rate cards: versioned; price columns immutable once created (only effective_to may close it)
-- money to the customer in milli-riyal (integer), Meta cost at full precision in Meta's currency
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_rates (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  country_code    TEXT NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  meta_category   TEXT NOT NULL CHECK (meta_category IN ('UTILITY','AUTHENTICATION','MARKETING','SERVICE')),
  meta_cost       NUMERIC(18,6) NOT NULL CHECK (meta_cost >= 0),
  cost_currency   TEXT NOT NULL DEFAULT 'SAR' CHECK (cost_currency ~ '^[A-Z]{3}$'),
  fx_rate         NUMERIC(18,8) NOT NULL DEFAULT 1 CHECK (fx_rate > 0),   -- 1 cost_currency = fx_rate SAR
  sell_price_mr   BIGINT NOT NULL CHECK (sell_price_mr > 0),             -- integer milli-riyal: no rounding
  margin_override_reason TEXT,
  environment     TEXT NOT NULL DEFAULT 'test' CHECK (environment IN ('test','live')),
  effective_from  TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_to    TIMESTAMPTZ,
  created_by      UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX IF NOT EXISTS idx_wa_rates_lookup ON wa_rates (environment, country_code, meta_category, effective_from DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_rates_open ON wa_rates (environment, country_code, meta_category) WHERE effective_to IS NULL;

CREATE OR REPLACE FUNCTION fn_wa_rates_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'WA_RATE_IMMUTABLE: rates are versioned, never deleted'; END IF;
  IF (NEW.country_code, NEW.meta_category, NEW.meta_cost, NEW.cost_currency, NEW.fx_rate, NEW.sell_price_mr,
      NEW.environment, NEW.effective_from)
     IS DISTINCT FROM
     (OLD.country_code, OLD.meta_category, OLD.meta_cost, OLD.cost_currency, OLD.fx_rate, OLD.sell_price_mr,
      OLD.environment, OLD.effective_from)
     OR (OLD.effective_to IS NOT NULL AND NEW.effective_to IS DISTINCT FROM OLD.effective_to) THEN
    RAISE EXCEPTION 'WA_RATE_IMMUTABLE: create a new rate version instead';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_wa_rates_guard ON wa_rates;
CREATE TRIGGER trg_wa_rates_guard BEFORE UPDATE OR DELETE ON wa_rates
  FOR EACH ROW EXECUTE FUNCTION fn_wa_rates_guard();

-- TEST rate only (owner decision: current prices are test values, not approved selling prices)
INSERT INTO wa_rates (country_code, meta_category, meta_cost, cost_currency, fx_rate, sell_price_mr, environment, effective_from)
SELECT 'SA', 'UTILITY', 0.040125, 'SAR', 1, 65, 'test', '2026-01-01T00:00:00Z'
WHERE NOT EXISTS (SELECT 1 FROM wa_rates WHERE environment = 'test' AND country_code = 'SA' AND meta_category = 'UTILITY');

-- ---------------------------------------------------------------------------
-- tax policies: NO live policy is created. Live sales stay blocked (G14) until one exists, approved.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_tax_policies (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  environment    TEXT NOT NULL CHECK (environment IN ('test','live')),
  vat_registered BOOLEAN NOT NULL DEFAULT false,
  vat_number     TEXT,
  vat_rate       NUMERIC(6,4) NOT NULL CHECK (vat_rate >= 0 AND vat_rate < 1),
  invoice_mode   TEXT NOT NULL DEFAULT 'none' CHECK (invoice_mode IN ('none','simplified','standard')),
  approved_by    UUID,
  approved_ref   TEXT,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_to   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wa_tax_live_approved CHECK (environment = 'test' OR (approved_by IS NOT NULL AND approved_ref IS NOT NULL)),
  CONSTRAINT wa_tax_registered_number CHECK (NOT vat_registered OR vat_number IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_tax_open ON wa_tax_policies (environment) WHERE effective_to IS NULL;
INSERT INTO wa_tax_policies (environment, vat_registered, vat_rate, invoice_mode)
SELECT 'test', false, 0.15, 'none'
WHERE NOT EXISTS (SELECT 1 FROM wa_tax_policies WHERE environment = 'test');

-- ---------------------------------------------------------------------------
-- packages (credit in milli-riyal; message count is never stored — shown as an estimate)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_packages (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code        TEXT NOT NULL,
  name_ar     TEXT NOT NULL,
  name_en     TEXT NOT NULL,
  price_mr    BIGINT NOT NULL CHECK (price_mr > 0),     -- before tax
  credit_mr   BIGINT NOT NULL CHECK (credit_mr > 0),    -- added to the wallet
  environment TEXT NOT NULL DEFAULT 'test' CHECK (environment IN ('test','live')),
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_packages_code ON wa_packages (environment, code) WHERE deleted_at IS NULL;
INSERT INTO wa_packages (code, name_ar, name_en, price_mr, credit_mr, environment, sort_order) VALUES
  ('starter',  'بداية',   'Starter',   65000,  65000, 'test', 1),
  ('medium',   'متوسطة',  'Medium',   195000, 195000, 'test', 2),
  ('advanced', 'متقدمة',  'Advanced', 325000, 325000, 'test', 3),
  ('business', 'أعمال',   'Business', 650000, 650000, 'test', 4)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- Sefay's own expenses (refund gateway fees ...) — never touch a tenant wallet, separate from Meta cost
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_platform_expenses (
  id          BIGSERIAL PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('refund_gateway_fee','payment_gateway_fee','other')),
  amount_mr   BIGINT NOT NULL CHECK (amount_mr >= 0),
  tenant_id   UUID,
  ref_type    TEXT,
  ref_id      UUID,
  note        TEXT,
  environment TEXT NOT NULL CHECK (environment IN ('test','live')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_wa_platform_expenses_append_only ON wa_platform_expenses;
CREATE TRIGGER trg_wa_platform_expenses_append_only BEFORE UPDATE OR DELETE ON wa_platform_expenses
  FOR EACH ROW EXECUTE FUNCTION fn_wa_append_only();

-- ---------------------------------------------------------------------------
-- grants (server = service_role): SELECT ONLY. Every change goes through the audited SECURITY DEFINER
-- functions of 349. Platform tables carry no tenant data -> RLS on, no tenant policy.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['wa_platform','wa_platform_audit','wa_rates','wa_tax_policies','wa_packages','wa_platform_expenses']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    -- Supabase default privileges grant ALL to anon/authenticated/service_role: take it back explicitly
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE format('REVOKE ALL ON %I FROM service_role', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down, only while no wallet row exists): DROP TABLE wa_platform_expenses, wa_packages,
--   wa_tax_policies, wa_rates, wa_platform_audit, wa_platform CASCADE;
--   DROP FUNCTION fn_wa_rates_guard(), fn_wa_append_only();
