-- 323. Wash queue v2 (4/4): customer order tracking (QR on the receipt) and Web Push subscriptions.
-- Design: docs/DESIGN_WASH_QUEUE_STAGES_TRACKING.md (owner approval 2026-11-17).
--
-- Only a SHA-256 hash of the token is stored; the raw token (32 random bytes, base64url) exists only in the
-- QR link. There is no listing endpoint. The effective expiry is the job's completion/cancellation time plus
-- queue_settings.tracking_expiry_hours; expires_at is an absolute cap set at creation.

CREATE TABLE IF NOT EXISTS order_tracking_tokens (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_id      UUID        NOT NULL REFERENCES wash_jobs(id) ON DELETE CASCADE,
  order_id    UUID        REFERENCES orders(id),
  token_hash  TEXT        NOT NULL CHECK (length(token_hash) = 64),
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_order_tracking_token_hash ON order_tracking_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_order_tracking_job ON order_tracking_tokens (tenant_id, job_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS tracking_push_subscriptions (
  id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id  UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  token_id   UUID        NOT NULL REFERENCES order_tracking_tokens(id) ON DELETE CASCADE,
  endpoint   TEXT        NOT NULL,
  p256dh     TEXT        NOT NULL,
  auth       TEXT        NOT NULL,
  sent_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tracking_push_endpoint
  ON tracking_push_subscriptions (token_id, endpoint) WHERE deleted_at IS NULL;

ALTER TABLE order_tracking_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_session_isolation ON order_tracking_tokens
  FOR ALL USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
ALTER TABLE tracking_push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_session_isolation ON tracking_push_subscriptions
  FOR ALL USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

GRANT ALL PRIVILEGES ON public.order_tracking_tokens        TO service_role;
GRANT ALL PRIVILEGES ON public.tracking_push_subscriptions  TO service_role;
