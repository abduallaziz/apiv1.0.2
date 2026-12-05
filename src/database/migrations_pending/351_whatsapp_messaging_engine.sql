-- 351_whatsapp_messaging_engine.sql   (PENDING — dev/test only). DESIGN_WHATSAPP_PHASE5 v4.2, phase C.
-- Messages (outbox), send attempts, webhook inbox, and the SQL functions of the messaging engine.
-- Money goes ONLY through the phase-B functions (fn_wa_reserve / fn_wa_settle / fn_wa_release /
-- fn_wa_mark_under_review). Booking-engine hook: an exception-safe AFTER INSERT trigger on booking_events
-- (one notification occurrence = one booking event row) that can never fail the booking itself.

-- ---------------------------------------------------------------------------
-- tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_messages (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id),
  branch_id           UUID,
  activity_code       TEXT,
  event_key           TEXT NOT NULL REFERENCES wa_event_catalog(event_key),
  entity              TEXT NOT NULL,
  entity_id           UUID,
  occurrence_key      TEXT NOT NULL,
  recipient_raw       TEXT,
  to_phone            TEXT,
  country             TEXT,
  language            TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar','en')),
  vars                JSONB NOT NULL DEFAULT '{}'::jsonb,
  environment         TEXT NOT NULL DEFAULT 'test' CHECK (environment IN ('test','live')),
  provider            TEXT,
  delivery_status     TEXT NOT NULL DEFAULT 'queued' CHECK (delivery_status IN (
                        'queued','blocked','reserved','sending','accepted','delivered','read','failed',
                        'unknown','unknown_delivery')),
  block_reason        TEXT,
  billing_status      TEXT NOT NULL DEFAULT 'none'
    CHECK (billing_status IN ('none','pending','billable','not_billable','under_review')),
  evidence_is_test    BOOLEAN NOT NULL DEFAULT false,   -- settled on a FAKE provider signal (test only)
  provider_message_id TEXT,
  open_attempt_id     UUID,
  attempts            INT NOT NULL DEFAULT 0,
  last_error          TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  reserved_at         TIMESTAMPTZ,
  accepted_at         TIMESTAMPTZ,
  delivered_at        TIMESTAMPTZ,
  read_at             TIMESTAMPTZ,
  failed_at           TIMESTAMPTZ,
  settled_at          TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_messages_occurrence UNIQUE (tenant_id, occurrence_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_messages_provider_id ON wa_messages (provider, provider_message_id)
  WHERE provider_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wa_messages_tenant ON wa_messages (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wa_messages_branch ON wa_messages (tenant_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wa_messages_open ON wa_messages (delivery_status, created_at)
  WHERE delivery_status IN ('queued','reserved','sending','accepted','unknown');
CREATE INDEX IF NOT EXISTS idx_wa_messages_cooldown ON wa_messages (tenant_id, event_key, entity_id, to_phone, created_at DESC);

CREATE TABLE IF NOT EXISTS wa_message_attempts (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  message_id          UUID NOT NULL REFERENCES wa_messages(id),
  tenant_id           UUID NOT NULL,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at         TIMESTAMPTZ,
  outcome             TEXT CHECK (outcome IN ('accepted','permanent','transient','rate_limited','ambiguous','account_error','lost')),
  provider_message_id TEXT,
  error               TEXT
);
CREATE INDEX IF NOT EXISTS idx_wa_attempts_msg ON wa_message_attempts (message_id);

CREATE TABLE IF NOT EXISTS wa_webhook_inbox (
  id           BIGSERIAL PRIMARY KEY,
  provider     TEXT NOT NULL,
  event_key    TEXT NOT NULL,                 -- dedupe key (provider message id + status + ts, or inbound id)
  tenant_id    UUID,
  message_id   UUID,
  payload      JSONB NOT NULL,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  result       TEXT,
  tries        INT NOT NULL DEFAULT 0,
  CONSTRAINT uq_wa_webhook_inbox UNIQUE (provider, event_key)
);
CREATE INDEX IF NOT EXISTS idx_wa_inbox_unprocessed ON wa_webhook_inbox (received_at) WHERE processed_at IS NULL;

-- booking hook failures: a booking event whose WhatsApp registration failed is RECORDED here (never lost
-- silently) and replayed by fn_wa_reconcile_tick; replay is duplicate-safe through occurrence_key.
CREATE TABLE IF NOT EXISTS wa_hook_failures (
  booking_event_id BIGINT PRIMARY KEY,
  tenant_id        UUID NOT NULL,
  error            TEXT,
  tries            INT NOT NULL DEFAULT 1,
  first_failed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_failed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_wa_hook_failures_open ON wa_hook_failures (last_failed_at) WHERE resolved_at IS NULL;

-- ===========================================================================
-- helpers (internal: no EXECUTE for any role)
-- ===========================================================================
-- Saudi-first normalisation to E.164 digits (no '+'). Unknown shapes -> NULL.
CREATE OR REPLACE FUNCTION fn_wa__normalize_phone(p_raw TEXT) RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE d TEXT := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');
BEGIN
  IF d LIKE '00%' THEN d := substr(d, 3); END IF;
  IF d ~ '^05[0-9]{8}$' THEN RETURN '966' || substr(d, 2); END IF;
  IF d ~ '^5[0-9]{8}$' THEN RETURN '966' || d; END IF;
  IF d ~ '^9665[0-9]{8}$' THEN RETURN d; END IF;
  IF d ~ '^[1-9][0-9]{7,14}$' AND d !~ '^966' THEN RETURN d; END IF;  -- foreign: kept, blocked by country gate
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION fn_wa__country(p_e164 TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_e164 IS NULL THEN NULL WHEN p_e164 LIKE '966%' THEN 'SA' ELSE 'XX' END;
$$;

-- activities of a tenant: business_type + activity + tenant_activities (when that table exists)
CREATE OR REPLACE FUNCTION fn_wa__tenant_activities(p_tenant UUID)
RETURNS TEXT[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r TEXT[]; extra TEXT[];
BEGIN
  SELECT array_remove(ARRAY[business_type, activity::text], NULL) INTO r FROM tenants WHERE id = p_tenant;
  IF to_regclass('public.tenant_activities') IS NOT NULL THEN
    EXECUTE 'SELECT coalesce(array_agg(activity_code), ''{}'') FROM tenant_activities WHERE tenant_id = $1 AND deleted_at IS NULL'
      INTO extra USING p_tenant;
    r := coalesce(r, '{}') || coalesce(extra, '{}');
  END IF;
  RETURN coalesce(r, '{}');
END $$;

CREATE OR REPLACE FUNCTION fn_wa__msg_sync_billing(p_message UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  UPDATE wa_messages m SET billing_status = r.billing_status,
         settled_at = r.settled_at, updated_at = now()
    FROM wa_reservations r WHERE r.message_id = m.id AND m.id = p_message;
$$;

CREATE OR REPLACE FUNCTION fn_wa__delivery_rank(p_status TEXT) RETURNS INT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_status WHEN 'queued' THEN 0 WHEN 'reserved' THEN 1 WHEN 'sending' THEN 2
    WHEN 'unknown' THEN 2 WHEN 'accepted' THEN 3 WHEN 'unknown_delivery' THEN 3
    WHEN 'delivered' THEN 4 WHEN 'read' THEN 5 ELSE -1 END;
$$;

-- ===========================================================================
-- account / templates / events / consent (test onboarding via the FAKE provider only)
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_account_connect_fake(p_tenant UUID, p_display_phone TEXT, p_name TEXT, p_actor UUID)
RETURNS wa_accounts LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE a wa_accounts; e RECORD; lang TEXT;
BEGIN
  SELECT * INTO a FROM wa_accounts WHERE tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF FOUND AND a.provider <> 'fake' THEN RAISE EXCEPTION 'WA_FORBIDDEN: a real account is linked'; END IF;
  IF NOT FOUND THEN
    INSERT INTO wa_accounts (tenant_id, provider, environment) VALUES (p_tenant, 'fake', 'test') RETURNING * INTO a;
  END IF;
  UPDATE wa_accounts SET link_status = 'connected', onboarding_mode = 'cloud_only',
         waba_id = 'fake-waba-' || p_tenant, phone_number_id = 'fake-pn-' || p_tenant,
         display_phone = p_display_phone, verified_name = p_name, name_status = 'APPROVED',
         phone_status = 'CONNECTED', quality = 'GREEN', messaging_limit = 'TIER_1K',
         connected_at = now(), last_error = NULL, updated_at = now()
   WHERE id = a.id RETURNING * INTO a;
  FOR e IN SELECT * FROM wa_event_catalog WHERE is_active LOOP
    FOREACH lang IN ARRAY ARRAY['ar','en'] LOOP
      INSERT INTO wa_templates (tenant_id, account_id, template_key, language, meta_name, category, status, synced_at)
      VALUES (p_tenant, a.id, e.template_key, lang, e.template_key, 'UTILITY', 'APPROVED', now())
      ON CONFLICT (account_id, template_key, language) DO NOTHING;
    END LOOP;
  END LOOP;
  PERFORM fn_wa_wallet_ensure(p_tenant, 'test');
  PERFORM fn_wa__audit('account', a.id::text, NULL, to_jsonb(a) - 'token_enc', p_actor, 'fake connect (test)', NULL);
  RETURN a;
END $$;

-- simulate Meta account facts / tenant & admin switches (audited)
CREATE OR REPLACE FUNCTION fn_wa_account_update(p_tenant UUID, p_patch JSONB, p_actor UUID, p_reason TEXT)
RETURNS wa_accounts LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE b wa_accounts; a wa_accounts; k TEXT;
BEGIN
  FOR k IN SELECT jsonb_object_keys(p_patch) LOOP
    IF NOT k = ANY(ARRAY['enabled','admin_suspended','phone_status','name_status','quality','link_status','last_error']) THEN
      RAISE EXCEPTION 'WA_VALIDATION: unknown account field %', k;
    END IF;
  END LOOP;
  SELECT * INTO b FROM wa_accounts WHERE tenant_id = p_tenant AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: account'; END IF;
  UPDATE wa_accounts SET
    enabled = coalesce((p_patch->>'enabled')::boolean, enabled),
    admin_suspended = coalesce((p_patch->>'admin_suspended')::boolean, admin_suspended),
    phone_status = coalesce(p_patch->>'phone_status', phone_status),
    name_status = coalesce(p_patch->>'name_status', name_status),
    quality = coalesce(p_patch->>'quality', quality),
    link_status = coalesce(p_patch->>'link_status', link_status),
    last_error = CASE WHEN p_patch ? 'last_error' THEN p_patch->>'last_error' ELSE last_error END,
    updated_at = now()
  WHERE id = b.id RETURNING * INTO a;
  PERFORM fn_wa__audit('account', a.id::text, to_jsonb(b) - 'token_enc', to_jsonb(a) - 'token_enc', p_actor, coalesce(p_reason, 'update'), NULL);
  RETURN a;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_template_set_status(p_tenant UUID, p_template_key TEXT, p_language TEXT,
  p_status TEXT, p_category TEXT DEFAULT 'UTILITY', p_reason TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  UPDATE wa_templates SET status = p_status, category = coalesce(p_category, category),
         rejected_reason = p_reason, synced_at = now()
   WHERE tenant_id = p_tenant AND template_key = p_template_key AND language = p_language;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: template'; END IF;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_tenant_event_set(p_tenant UUID, p_event_key TEXT, p_enabled BOOLEAN, p_actor UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE e wa_event_catalog;
BEGIN
  SELECT * INTO e FROM wa_event_catalog WHERE event_key = p_event_key AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: event'; END IF;
  IF p_enabled AND NOT e.has_source THEN
    RAISE EXCEPTION 'WA_EVENT_NO_SOURCE: % has no operational source yet', p_event_key;
  END IF;
  IF p_enabled AND NOT (e.activity_codes && fn_wa__tenant_activities(p_tenant)) THEN
    RAISE EXCEPTION 'WA_EVENT_NOT_FOR_ACTIVITY: % is not available for this business activity', p_event_key;
  END IF;
  INSERT INTO wa_tenant_events (tenant_id, event_key, enabled, updated_by) VALUES (p_tenant, p_event_key, p_enabled, p_actor)
  ON CONFLICT (tenant_id, event_key) DO UPDATE SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION fn_wa_consent_set(p_tenant UUID, p_phone TEXT, p_granted BOOLEAN, p_source TEXT, p_actor UUID)
RETURNS wa_consents LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ph TEXT := fn_wa__normalize_phone(p_phone); c wa_consents;
BEGIN
  IF ph IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: invalid phone'; END IF;
  IF p_granted THEN
    INSERT INTO wa_consents (tenant_id, phone_e164, status, source, captured_by, captured_at)
    VALUES (p_tenant, ph, 'granted', p_source, p_actor, now())
    ON CONFLICT (tenant_id, phone_e164) DO UPDATE SET status = 'granted', source = EXCLUDED.source,
      captured_by = EXCLUDED.captured_by, captured_at = now(), revoked_at = NULL, revoke_source = NULL
    RETURNING * INTO c;
  ELSE
    INSERT INTO wa_consents (tenant_id, phone_e164, status, source, captured_by, revoked_at, revoke_source)
    VALUES (p_tenant, ph, 'revoked', p_source, p_actor, now(), p_source)
    ON CONFLICT (tenant_id, phone_e164) DO UPDATE SET status = 'revoked', revoked_at = now(), revoke_source = EXCLUDED.revoke_source
    RETURNING * INTO c;
  END IF;
  INSERT INTO wa_consent_events (tenant_id, phone_e164, action, source, actor_id)
  VALUES (p_tenant, ph, CASE WHEN p_granted THEN 'granted' ELSE 'revoked' END, p_source, p_actor);
  RETURN c;
END $$;

-- display state (§4): derived from raw facts, never stored
CREATE OR REPLACE FUNCTION fn_wa_account_state(p_tenant UUID)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE a wa_accounts; w wa_wallets; pl wa_platform; price BIGINT; thr BIGINT;
BEGIN
  SELECT * INTO a FROM wa_accounts WHERE tenant_id = p_tenant AND deleted_at IS NULL;
  IF NOT FOUND OR a.link_status IN ('not_connected','disconnected') THEN RETURN 'not_connected'; END IF;
  IF a.admin_suspended OR a.phone_status IN ('FLAGGED','RESTRICTED','BANNED') OR NOT a.enabled THEN RETURN 'suspended'; END IF;
  IF a.name_status = 'DECLINED' OR a.quality = 'RED' OR a.last_error IS NOT NULL THEN RETURN 'action_required'; END IF;
  IF a.link_status = 'connecting' THEN RETURN 'connecting'; END IF;
  IF coalesce(a.name_status, '') = 'PENDING_REVIEW' THEN RETURN 'pending_meta_review'; END IF;
  IF a.phone_status IS DISTINCT FROM 'CONNECTED'
     OR NOT EXISTS (SELECT 1 FROM wa_templates t WHERE t.account_id = a.id AND t.status = 'APPROVED' AND t.category = 'UTILITY') THEN
    RETURN 'connected_not_ready';
  END IF;
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant;
  SELECT * INTO pl FROM wa_platform WHERE id = 1;
  IF EXISTS (SELECT 1 FROM wa_purchases WHERE tenant_id = p_tenant AND status = 'pending') THEN RETURN 'pending_payment'; END IF;
  SELECT sell_price_mr INTO price FROM fn_wa_rate_effective(a.environment, 'SA', 'UTILITY', now());
  IF coalesce(w.available_mr, 0) = 0 AND coalesce(w.consumed_mr, 0) = 0 AND coalesce(w.reserved_mr, 0) = 0 THEN
    RETURN 'ready_for_subscription';
  END IF;
  IF coalesce(w.available_mr, 0) < coalesce(price, 1) THEN RETURN 'balance_depleted'; END IF;
  thr := coalesce(w.low_balance_threshold_mr, pl.default_low_balance_threshold_mr);
  IF w.available_mr < thr THEN RETURN 'balance_low'; END IF;
  RETURN 'active';
END $$;

-- ===========================================================================
-- messages: create (from an operational event) -> prepare (gates + reserve) -> attempt -> result
-- ===========================================================================
-- One occurrence = one message. Same occurrence again -> 'duplicate'. A DIFFERENT occurrence for the same
-- event/entity/recipient within cooldown_seconds -> recorded as blocked 'cooldown' (double tap).
-- Tenants without a WhatsApp account get NO row at all (the service is optional).
CREATE OR REPLACE FUNCTION fn_wa_message_create(p_tenant UUID, p_branch UUID, p_activity TEXT, p_event_key TEXT,
  p_entity TEXT, p_entity_id UUID, p_occurrence_ref TEXT, p_phone TEXT, p_vars JSONB, p_language TEXT DEFAULT 'ar')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  a wa_accounts; v_key TEXT; v_id UUID; ph TEXT; v_cd INT; v_status TEXT := 'queued'; v_reason TEXT;
BEGIN
  IF coalesce(trim(p_occurrence_ref), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: occurrence_ref is required'; END IF;
  SELECT * INTO a FROM wa_accounts WHERE tenant_id = p_tenant AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('created', false, 'skipped', 'not_subscribed'); END IF;
  IF NOT EXISTS (SELECT 1 FROM wa_event_catalog WHERE event_key = p_event_key AND has_source) THEN
    RETURN jsonb_build_object('created', false, 'skipped', 'no_source');
  END IF;
  v_key := p_event_key || ':' || p_entity || ':' || coalesce(p_entity_id::text, '-') || ':' || p_occurrence_ref;
  SELECT id INTO v_id FROM wa_messages WHERE tenant_id = p_tenant AND occurrence_key = v_key;
  IF FOUND THEN RETURN jsonb_build_object('created', false, 'duplicate', true, 'id', v_id); END IF;

  ph := fn_wa__normalize_phone(p_phone);
  -- serialize occurrences of the same event/entity/recipient (cooldown decision is race-free)
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text || p_event_key || coalesce(p_entity_id::text, '') || coalesce(ph, ''), 0));
  SELECT id INTO v_id FROM wa_messages WHERE tenant_id = p_tenant AND occurrence_key = v_key;
  IF FOUND THEN RETURN jsonb_build_object('created', false, 'duplicate', true, 'id', v_id); END IF;
  SELECT cooldown_seconds INTO v_cd FROM wa_platform WHERE id = 1;
  IF ph IS NOT NULL AND v_cd > 0 AND EXISTS (
       SELECT 1 FROM wa_messages m WHERE m.tenant_id = p_tenant AND m.event_key = p_event_key
          AND m.entity_id IS NOT DISTINCT FROM p_entity_id AND m.to_phone = ph
          AND m.created_at > now() - make_interval(secs => v_cd)
          AND NOT (m.delivery_status = 'blocked' AND m.block_reason = 'cooldown')) THEN
    v_status := 'blocked'; v_reason := 'cooldown';
  END IF;

  INSERT INTO wa_messages (tenant_id, branch_id, activity_code, event_key, entity, entity_id, occurrence_key,
     recipient_raw, to_phone, country, language, vars, environment, provider, delivery_status, block_reason)
  VALUES (p_tenant, p_branch, p_activity, p_event_key, p_entity, p_entity_id, v_key, p_phone, ph, fn_wa__country(ph),
     coalesce(p_language, 'ar'), coalesce(p_vars, '{}'::jsonb), a.environment, a.provider, v_status, v_reason)
  ON CONFLICT (tenant_id, occurrence_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM wa_messages WHERE tenant_id = p_tenant AND occurrence_key = v_key;
    RETURN jsonb_build_object('created', false, 'duplicate', true, 'id', v_id);
  END IF;
  RETURN jsonb_build_object('created', true, 'id', v_id, 'status', v_status, 'reason', v_reason);
END $$;

CREATE OR REPLACE FUNCTION fn_wa__block(p_message UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  UPDATE wa_messages SET delivery_status = 'blocked', block_reason = p_reason, updated_at = now() WHERE id = p_message;
  SELECT jsonb_build_object('proceed', false, 'status', 'blocked', 'reason', p_reason);
$$;

-- Worker step 1: every gate, then the atomic reservation. Idempotent: a reserved message without an open
-- attempt is returned ready to send again (worker restart); anything else is never re-prepared.
CREATE OR REPLACE FUNCTION fn_wa_message_prepare(p_message UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  m wa_messages; a wa_accounts; pl wa_platform; ev wa_event_catalog; t wa_templates; lim wa_tenant_limits;
  r JSONB; v_enabled BOOLEAN; n_today INT; mr_today BIGINT;
BEGIN
  SELECT * INTO m FROM wa_messages WHERE id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: message'; END IF;
  IF m.delivery_status = 'reserved' AND m.open_attempt_id IS NULL THEN
    NULL;  -- resume after a restart (already reserved, never sent)
  ELSIF m.delivery_status <> 'queued' THEN
    RETURN jsonb_build_object('proceed', false, 'status', m.delivery_status);
  ELSE
    SELECT * INTO pl FROM wa_platform WHERE id = 1;
    SELECT * INTO a FROM wa_accounts WHERE tenant_id = m.tenant_id AND deleted_at IS NULL;
    IF NOT FOUND OR a.link_status <> 'connected' THEN RETURN fn_wa__block(m.id, 'not_connected'); END IF;
    IF a.admin_suspended THEN RETURN fn_wa__block(m.id, 'suspended'); END IF;
    IF NOT a.enabled THEN RETURN fn_wa__block(m.id, 'disabled'); END IF;
    IF a.phone_status IS DISTINCT FROM 'CONNECTED' OR a.name_status IS DISTINCT FROM 'APPROVED' THEN
      RETURN fn_wa__block(m.id, 'phone_not_ready');
    END IF;
    IF a.environment <> m.environment THEN RETURN fn_wa__block(m.id, 'environment_mismatch'); END IF;
    -- real sending needs the whole commercial chain (G1 is checked in the API, G3–G5 here)
    IF m.environment = 'live' AND NOT (pl.live_sending_enabled AND pl.central_billing_status = 'approved'
                                       AND pl.meta_app_status = 'live') THEN
      RETURN fn_wa__block(m.id, 'platform_not_live');
    END IF;
    IF m.to_phone IS NULL THEN RETURN fn_wa__block(m.id, 'invalid_phone'); END IF;
    IF NOT m.country = ANY(pl.allowed_countries) THEN RETURN fn_wa__block(m.id, 'country_not_allowed'); END IF;
    IF NOT EXISTS (SELECT 1 FROM wa_consents c WHERE c.tenant_id = m.tenant_id AND c.phone_e164 = m.to_phone
                     AND c.status = 'granted') THEN
      RETURN fn_wa__block(m.id, 'no_consent');
    END IF;
    SELECT * INTO ev FROM wa_event_catalog WHERE event_key = m.event_key AND is_active;
    IF NOT FOUND OR m.activity_code IS NULL OR NOT m.activity_code = ANY(ev.activity_codes)
       OR NOT m.activity_code = ANY(fn_wa__tenant_activities(m.tenant_id)) THEN
      RETURN fn_wa__block(m.id, 'event_not_allowed');
    END IF;
    SELECT coalesce((SELECT enabled FROM wa_tenant_events WHERE tenant_id = m.tenant_id AND event_key = m.event_key),
                    ev.default_enabled) INTO v_enabled;
    IF NOT v_enabled THEN RETURN fn_wa__block(m.id, 'event_disabled'); END IF;
    SELECT * INTO t FROM wa_templates WHERE account_id = a.id AND template_key = ev.template_key AND language = m.language;
    IF NOT FOUND OR t.status <> 'APPROVED' OR t.category <> 'UTILITY' THEN
      RETURN fn_wa__block(m.id, 'template_not_approved');
    END IF;
    SELECT * INTO lim FROM wa_tenant_limits WHERE tenant_id = m.tenant_id;
    IF FOUND AND (lim.daily_max_messages IS NOT NULL OR lim.daily_max_mr IS NOT NULL) THEN
      SELECT count(*), coalesce(sum(amount_mr), 0) INTO n_today, mr_today FROM wa_reservations
       WHERE tenant_id = m.tenant_id AND reserved_at >= date_trunc('day', now());
      IF n_today >= coalesce(lim.daily_max_messages, 2147483647)
         OR mr_today >= coalesce(lim.daily_max_mr, 9223372036854775807) THEN
        RETURN fn_wa__block(m.id, 'daily_limit');
      END IF;
    END IF;
    r := fn_wa_reserve(m.tenant_id, m.branch_id, m.id, m.country, ev.meta_category, m.environment);
    IF NOT (r->>'ok')::boolean THEN RETURN fn_wa__block(m.id, r->>'code'); END IF;
    UPDATE wa_messages SET delivery_status = 'reserved', billing_status = 'pending', reserved_at = now(),
           updated_at = now() WHERE id = m.id RETURNING * INTO m;
  END IF;

  SELECT * INTO a FROM wa_accounts WHERE tenant_id = m.tenant_id AND deleted_at IS NULL;
  SELECT * INTO ev FROM wa_event_catalog WHERE event_key = m.event_key;
  RETURN jsonb_build_object('proceed', true, 'status', 'reserved', 'message_id', m.id, 'to', m.to_phone,
    'template', ev.template_key, 'language', m.language, 'vars', m.vars, 'phone_number_id', a.phone_number_id,
    'provider', m.provider, 'environment', m.environment);
END $$;

-- Worker step 2: open ONE attempt before calling the provider (NULL = someone else is sending it).
CREATE OR REPLACE FUNCTION fn_wa_message_attempt_start(p_message UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE m wa_messages; v_id UUID;
BEGIN
  SELECT * INTO m FROM wa_messages WHERE id = p_message FOR UPDATE;
  IF NOT FOUND OR m.delivery_status <> 'reserved' OR m.open_attempt_id IS NOT NULL THEN RETURN NULL; END IF;
  INSERT INTO wa_message_attempts (message_id, tenant_id) VALUES (m.id, m.tenant_id) RETURNING id INTO v_id;
  UPDATE wa_messages SET delivery_status = 'sending', open_attempt_id = v_id, attempts = attempts + 1,
         updated_at = now() WHERE id = m.id;
  RETURN v_id;
END $$;

-- Worker step 3: record the provider result of that attempt (exactly once).
--   accepted   -> accepted (money stays RESERVED: acceptance is not consumption)
--   permanent  -> failed + release           transient/rate_limited -> back to reserved for a retry
--   ambiguous  -> unknown (NEVER resent)     account_error -> failed + release + account flagged
CREATE OR REPLACE FUNCTION fn_wa_message_attempt_result(p_attempt UUID, p_outcome TEXT,
  p_provider_message_id TEXT DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE at wa_message_attempts; m wa_messages; res TEXT;
BEGIN
  SELECT * INTO at FROM wa_message_attempts WHERE id = p_attempt;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: attempt'; END IF;
  SELECT * INTO m FROM wa_messages WHERE id = at.message_id FOR UPDATE;
  SELECT * INTO at FROM wa_message_attempts WHERE id = p_attempt FOR UPDATE;
  IF at.finished_at IS NOT NULL THEN RETURN 'already_recorded'; END IF;
  UPDATE wa_message_attempts SET finished_at = now(), outcome = p_outcome,
         provider_message_id = p_provider_message_id, error = p_error WHERE id = p_attempt;
  IF m.open_attempt_id IS DISTINCT FROM p_attempt THEN RETURN 'stale_attempt'; END IF;

  CASE p_outcome
    WHEN 'accepted' THEN
      UPDATE wa_messages SET delivery_status = CASE WHEN fn_wa__delivery_rank(delivery_status) > 3 THEN delivery_status ELSE 'accepted' END,
             provider_message_id = p_provider_message_id, accepted_at = coalesce(accepted_at, now()),
             open_attempt_id = NULL, updated_at = now() WHERE id = m.id;
      res := 'accepted';
    WHEN 'transient', 'rate_limited' THEN
      IF m.attempts >= 5 THEN
        UPDATE wa_messages SET delivery_status = 'failed', failed_at = now(), open_attempt_id = NULL,
               last_error = coalesce(p_error, 'max_attempts'), updated_at = now() WHERE id = m.id;
        PERFORM fn_wa_release(m.id, 'max_attempts');
        res := 'failed';
      ELSE
        UPDATE wa_messages SET delivery_status = 'reserved', open_attempt_id = NULL, last_error = p_error,
               updated_at = now() WHERE id = m.id;
        res := 'retry';
      END IF;
    WHEN 'ambiguous', 'lost' THEN
      UPDATE wa_messages SET delivery_status = 'unknown', open_attempt_id = NULL, last_error = p_error,
             updated_at = now() WHERE id = m.id;
      res := 'unknown';
    WHEN 'permanent', 'account_error' THEN
      UPDATE wa_messages SET delivery_status = 'failed', failed_at = now(), open_attempt_id = NULL,
             last_error = p_error, updated_at = now() WHERE id = m.id;
      PERFORM fn_wa_release(m.id, 'send_' || p_outcome);
      IF p_outcome = 'account_error' THEN
        UPDATE wa_accounts SET last_error = coalesce(p_error, 'account_error'), updated_at = now()
         WHERE tenant_id = m.tenant_id AND deleted_at IS NULL;
      END IF;
      res := 'failed';
    ELSE
      RAISE EXCEPTION 'WA_VALIDATION: unknown outcome %', p_outcome;
  END CASE;
  PERFORM fn_wa__msg_sync_billing(m.id);
  RETURN res;
END $$;

-- ===========================================================================
-- webhooks: inbox (dedupe) -> process. Fake-provider evidence is tagged TEST and only valid in test.
-- p_payload (normalised by the API):
--   {"type":"status","provider_message_id":..,"message_ref":<uuid>,"status":"sent|delivered|read|failed",
--    "pricing":{"billable":bool,"category":"UTILITY"},"error":..}
--   {"type":"inbound","phone_number_id":..,"from":..,"text":..}
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa__inbox_process(p_inbox BIGINT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  ib wa_webhook_inbox; p JSONB; m wa_messages; rv wa_reservations; acc wa_accounts;
  st TEXT; billable BOOLEAN; cat TEXT; res TEXT; ref TEXT; txt TEXT; new_status TEXT;
BEGIN
  SELECT * INTO ib FROM wa_webhook_inbox WHERE id = p_inbox FOR UPDATE;
  IF ib.processed_at IS NOT NULL THEN RETURN ib.result; END IF;
  p := ib.payload;
  UPDATE wa_webhook_inbox SET tries = tries + 1 WHERE id = p_inbox;

  IF p->>'type' = 'inbound' THEN
    SELECT * INTO acc FROM wa_accounts WHERE phone_number_id = p->>'phone_number_id' AND deleted_at IS NULL;
    IF NOT FOUND THEN res := 'unknown_account';
    ELSE
      txt := upper(trim(coalesce(p->>'text', '')));
      IF txt IN ('STOP','UNSUBSCRIBE','ايقاف','إيقاف','الغاء','إلغاء','توقف') THEN
        IF ib.provider = 'fake' AND acc.environment <> 'test' THEN res := 'rejected_environment';
        ELSE
          PERFORM fn_wa_consent_set(acc.tenant_id, p->>'from', false, 'customer_reply', NULL);
          res := 'consent_revoked';
        END IF;
      ELSE res := 'ignored_inbound'; END IF;
      UPDATE wa_webhook_inbox SET tenant_id = acc.tenant_id WHERE id = p_inbox;
    END IF;
    UPDATE wa_webhook_inbox SET processed_at = now(), result = res WHERE id = p_inbox;
    RETURN res;
  END IF;

  SELECT * INTO m FROM wa_messages
   WHERE provider = ib.provider AND provider_message_id = p->>'provider_message_id' FOR UPDATE;
  IF NOT FOUND AND (p->>'message_ref') ~ '^[0-9a-f-]{36}$' THEN
    SELECT * INTO m FROM wa_messages WHERE id = (p->>'message_ref')::uuid AND provider = ib.provider FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    RETURN 'unmatched';   -- kept unprocessed; ReconcileJob retries (webhook may beat the send result)
  END IF;
  IF ib.provider = 'fake' AND m.environment <> 'test' THEN
    UPDATE wa_webhook_inbox SET processed_at = now(), result = 'rejected_environment' WHERE id = p_inbox;
    RETURN 'rejected_environment';
  END IF;
  UPDATE wa_webhook_inbox SET tenant_id = m.tenant_id, message_id = m.id WHERE id = p_inbox;

  st := p->>'status';
  billable := (p->'pricing'->>'billable')::boolean;
  cat := upper(coalesce(p->'pricing'->>'category', 'UTILITY'));
  ref := CASE WHEN ib.provider = 'fake' THEN 'TEST:fake-provider:inbox:' || ib.id ELSE ib.provider || ':' || ib.event_key END;

  -- delivery (monotonic: never moves backwards; failed only before delivery)
  new_status := CASE st WHEN 'sent' THEN 'accepted' WHEN 'delivered' THEN 'delivered' WHEN 'read' THEN 'read'
                        WHEN 'failed' THEN 'failed' ELSE NULL END;
  IF new_status IS NULL THEN
    UPDATE wa_webhook_inbox SET processed_at = now(), result = 'ignored_status' WHERE id = p_inbox;
    RETURN 'ignored_status';
  END IF;
  IF new_status = 'failed' THEN
    IF fn_wa__delivery_rank(m.delivery_status) < 4 THEN
      UPDATE wa_messages SET delivery_status = 'failed', failed_at = coalesce(failed_at, now()),
             last_error = p->>'error', updated_at = now() WHERE id = m.id;
    END IF;
  ELSIF fn_wa__delivery_rank(new_status) > fn_wa__delivery_rank(m.delivery_status) OR m.delivery_status = 'failed' THEN
    UPDATE wa_messages SET delivery_status = new_status,
           accepted_at = coalesce(accepted_at, now()),
           delivered_at = CASE WHEN new_status IN ('delivered','read') THEN coalesce(delivered_at, now()) ELSE delivered_at END,
           read_at = CASE WHEN new_status = 'read' THEN coalesce(read_at, now()) ELSE read_at END,
           updated_at = now() WHERE id = m.id;
  ELSIF new_status = 'read' AND m.read_at IS NULL THEN
    UPDATE wa_messages SET read_at = now(), updated_at = now() WHERE id = m.id;
  END IF;

  -- money (§10.2): settle only on billing evidence, release only on non-billed failure
  SELECT * INTO rv FROM wa_reservations WHERE message_id = m.id;
  IF FOUND THEN
    IF cat <> 'UTILITY' THEN
      IF rv.status = 'reserved' THEN PERFORM fn_wa_mark_under_review(m.id, jsonb_build_object('reason', 'category_' || cat)); END IF;
      PERFORM fn_wa__recon(m.tenant_id, 'cost_variance', 'message', m.id, jsonb_build_object('reason', 'non_utility_category', 'category', cat));
      UPDATE wa_templates SET status = 'PAUSED', rejected_reason = 'billed as ' || cat
       WHERE tenant_id = m.tenant_id AND template_key = (SELECT template_key FROM wa_event_catalog WHERE event_key = m.event_key)
         AND language = m.language;
      res := 'category_review';
    ELSIF st IN ('delivered','read') OR billable IS TRUE THEN
      res := fn_wa_settle(m.id, CASE WHEN st IN ('delivered','read') THEN 'delivered_webhook' ELSE 'pricing_webhook' END, ref);
      IF ib.provider = 'fake' THEN UPDATE wa_messages SET evidence_is_test = true WHERE id = m.id; END IF;
    ELSIF st = 'failed' THEN
      IF rv.status = 'reserved' THEN
        res := fn_wa_release(m.id, 'meta_failed_not_billed');
      ELSIF rv.status = 'settled' THEN
        PERFORM fn_wa__recon(m.tenant_id, 'cost_variance', 'message', m.id,
          jsonb_build_object('reason', 'failed_after_settlement', 'ref', ref));
        res := 'review_failed_after_settlement';
      ELSE res := 'noop';
      END IF;
    ELSE
      res := 'delivery_only';
    END IF;
    PERFORM fn_wa__msg_sync_billing(m.id);
  ELSE
    res := 'no_reservation';
  END IF;
  UPDATE wa_webhook_inbox SET processed_at = now(), result = res WHERE id = p_inbox;
  RETURN res;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_webhook_ingest(p_provider TEXT, p_event_key TEXT, p_payload JSONB)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_id BIGINT;
BEGIN
  IF p_provider NOT IN ('fake','meta') THEN RAISE EXCEPTION 'WA_VALIDATION: provider'; END IF;
  INSERT INTO wa_webhook_inbox (provider, event_key, payload) VALUES (p_provider, p_event_key, p_payload)
  ON CONFLICT (provider, event_key) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN 'duplicate'; END IF;
  RETURN fn_wa__inbox_process(v_id);
END $$;

-- ===========================================================================
-- reconcile tick (ReconcileJob). p_now lets tests travel in time.
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_reconcile_tick(p_now TIMESTAMPTZ DEFAULT now(), p_stuck_seconds INT DEFAULT 120,
  p_limit INT DEFAULT 1000)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  x RECORD; v_hours INT; n_lost INT := 0; n_review INT := 0; n_inbox INT := 0; n_hook INT := 0; dispatch UUID[];
BEGIN
  SELECT unknown_review_after_hours INTO v_hours FROM wa_platform WHERE id = 1;
  -- 1. an attempt open too long = the worker died mid-send: outcome unknown, NEVER resent
  FOR x IN SELECT m.open_attempt_id FROM wa_messages m JOIN wa_message_attempts at ON at.id = m.open_attempt_id
            WHERE m.delivery_status = 'sending' AND at.started_at < p_now - make_interval(secs => p_stuck_seconds)
            LIMIT p_limit LOOP
    PERFORM fn_wa_message_attempt_result(x.open_attempt_id, 'lost', NULL, 'worker_lost_during_send');
    n_lost := n_lost + 1;
  END LOOP;
  -- 2. past the review window with no billing evidence: review, money stays reserved (no debit / no release)
  FOR x IN SELECT m.id, m.delivery_status FROM wa_messages m JOIN wa_reservations r ON r.message_id = m.id
            WHERE r.status = 'reserved' AND r.billing_status = 'pending'
              AND m.delivery_status IN ('accepted','unknown')
              AND coalesce(m.accepted_at, m.reserved_at) < p_now - make_interval(hours => v_hours)
            LIMIT p_limit LOOP
    PERFORM fn_wa_mark_under_review(x.id, jsonb_build_object('hours', v_hours, 'delivery', x.delivery_status));
    UPDATE wa_messages SET delivery_status = CASE WHEN delivery_status = 'accepted' THEN 'unknown_delivery' ELSE delivery_status END,
           updated_at = now() WHERE id = x.id;
    PERFORM fn_wa__msg_sync_billing(x.id);
    n_review := n_review + 1;
  END LOOP;
  -- 3. webhooks that arrived before their message was known
  FOR x IN SELECT id FROM wa_webhook_inbox WHERE processed_at IS NULL AND tries < 50 ORDER BY id LIMIT p_limit LOOP
    IF fn_wa__inbox_process(x.id) <> 'unmatched' THEN n_inbox := n_inbox + 1; END IF;
  END LOOP;
  -- 3b. replay booking-hook failures (duplicate-safe: same booking event => same occurrence_key)
  IF to_regclass('public.booking_events') IS NOT NULL THEN
    FOR x IN SELECT booking_event_id FROM wa_hook_failures WHERE resolved_at IS NULL AND tries < 50
              ORDER BY last_failed_at LIMIT p_limit LOOP
      BEGIN
        PERFORM fn_wa__process_booking_event(x.booking_event_id);
        UPDATE wa_hook_failures SET resolved_at = p_now WHERE booking_event_id = x.booking_event_id;
        n_hook := n_hook + 1;
      EXCEPTION WHEN OTHERS THEN
        UPDATE wa_hook_failures SET tries = tries + 1, error = left(SQLERRM, 500), last_failed_at = p_now
         WHERE booking_event_id = x.booking_event_id;
      END;
    END LOOP;
  END IF;
  -- 4. what the dispatcher must (re)enqueue: queued, or reserved without an open attempt (restart)
  SELECT coalesce(array_agg(id), '{}') INTO dispatch FROM (
    SELECT id FROM wa_messages
     WHERE delivery_status = 'queued' OR (delivery_status = 'reserved' AND open_attempt_id IS NULL)
     ORDER BY created_at LIMIT p_limit) q;
  RETURN jsonb_build_object('lost', n_lost, 'under_review', n_review, 'inbox_processed', n_inbox, 'hook_replayed', n_hook,
    'dispatch', to_jsonb(dispatch));
END $$;

-- reservation reminders (scheduled): one occurrence per reservation start time
CREATE OR REPLACE FUNCTION fn_wa_enqueue_reminders(p_now TIMESTAMPTZ DEFAULT now(), p_hours_ahead INT DEFAULT 2)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE x RECORD; n INT := 0; r JSONB;
BEGIN
  IF to_regclass('public.table_reservations') IS NULL THEN RETURN 0; END IF;
  FOR x IN SELECT tr.*, t.name AS business FROM table_reservations tr
             JOIN wa_accounts a ON a.tenant_id = tr.tenant_id AND a.deleted_at IS NULL
             JOIN tenants t ON t.id = tr.tenant_id
            WHERE tr.status = 'confirmed' AND tr.deleted_at IS NULL AND tr.customer_phone IS NOT NULL
              AND tr.start_at > p_now AND tr.start_at <= p_now + make_interval(hours => p_hours_ahead) LOOP
    r := fn_wa_message_create(x.tenant_id, x.branch_id, x.activity_code, 'reservation_reminder', 'reservation', x.id,
           'start:' || extract(epoch FROM x.start_at)::bigint, x.customer_phone,
           jsonb_build_object('business', x.business, 'time', to_char(x.start_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')));
    IF (r->>'created')::boolean THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;

-- ===========================================================================
-- booking-engine hook: one booking_events row = one occurrence. EXCEPTION-SAFE: never fails the booking.
-- ===========================================================================
-- the work for one booking_events row (shared by the trigger and the failure replay). May raise.
CREATE OR REPLACE FUNCTION fn_wa__process_booking_event(p_event_id BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ev RECORD; rv RECORD; wl RECORD; biz TEXT;
BEGIN
  SELECT * INTO ev FROM booking_events WHERE id = p_event_id;
  IF NOT FOUND THEN RETURN; END IF;
    SELECT name INTO biz FROM tenants WHERE id = ev.tenant_id;
    IF ev.action IN ('reservation.create','reservation.edit') THEN
      SELECT id, branch_id, activity_code, customer_phone, start_at INTO rv
        FROM table_reservations WHERE id = ev.entity_id;
      IF rv.customer_phone IS NOT NULL THEN
        -- edit: same start time => same occurrence (re-saving without a change sends nothing)
        PERFORM fn_wa_message_create(ev.tenant_id, rv.branch_id, rv.activity_code,
          CASE WHEN rv.activity_code = 'workshop' THEN 'appointment_confirmed' ELSE 'reservation_confirmed' END,
          'reservation', rv.id, 'start:' || extract(epoch FROM rv.start_at)::bigint, rv.customer_phone,
          jsonb_build_object('business', biz, 'time', to_char(rv.start_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')));
      END IF;
    ELSIF ev.action = 'waitlist.call' THEN
      SELECT id, branch_id, activity_code, customer_phone, number INTO wl FROM waitlist_entries WHERE id = ev.entity_id;
      IF wl.customer_phone IS NOT NULL THEN
        -- every call press is its own booking_events row => its own occurrence
        PERFORM fn_wa_message_create(ev.tenant_id, wl.branch_id, wl.activity_code, 'waitlist_called',
          'waitlist', wl.id, 'event:' || ev.id, wl.customer_phone,
          jsonb_build_object('business', biz, 'number', wl.number));
      END IF;
    END IF;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_on_booking_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_err TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM wa_accounts WHERE tenant_id = NEW.tenant_id AND deleted_at IS NULL) THEN
    RETURN NULL;   -- tenant not subscribed: zero work
  END IF;
  BEGIN
    PERFORM fn_wa__process_booking_event(NEW.id);
  EXCEPTION WHEN OTHERS THEN
    v_err := SQLERRM;
    -- never fail the booking; never lose the event silently: record it for replay
    BEGIN
      INSERT INTO wa_hook_failures (booking_event_id, tenant_id, error) VALUES (NEW.id, NEW.tenant_id, left(v_err, 500))
      ON CONFLICT (booking_event_id) DO UPDATE SET tries = wa_hook_failures.tries + 1, error = EXCLUDED.error,
        last_failed_at = now(), resolved_at = NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'whatsapp hook failure NOT recorded for booking event %: % / %', NEW.id, v_err, SQLERRM;
    END;
    RAISE WARNING 'whatsapp hook deferred for booking event %: %', NEW.id, v_err;
  END;
  RETURN NULL;
END $$;

DO $$
BEGIN
  IF to_regclass('public.booking_events') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_wa_on_booking_event ON booking_events;
    CREATE TRIGGER trg_wa_on_booking_event AFTER INSERT ON booking_events
      FOR EACH ROW WHEN (NEW.action IN ('reservation.create','reservation.edit','waitlist.call'))
      EXECUTE FUNCTION fn_wa_on_booking_event();
  END IF;
END $$;

-- ===========================================================================
-- permission: capturing recipient consent (anyone who registers customers)
-- ===========================================================================
INSERT INTO permissions (name, resource, action, description) VALUES
  ('whatsapp.consent.capture', 'whatsapp', 'consent', 'Record / withdraw a customer''s WhatsApp consent')
ON CONFLICT (name) DO NOTHING;
INSERT INTO role_permissions (role, permission_key, is_granted) VALUES
  ('superadmin', 'whatsapp.consent.capture', true),
  ('owner',      'whatsapp.consent.capture', true),
  ('manager',    'whatsapp.consent.capture', true),
  ('cashier',    'whatsapp.consent.capture', true)
ON CONFLICT (role, permission_key) DO NOTHING;

-- ===========================================================================
-- grants: tables SELECT-only for service_role; functions per 349 rules (internal helpers: nobody)
-- ===========================================================================
DO $$
DECLARE t TEXT; f RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['wa_messages','wa_message_attempts','wa_webhook_inbox','wa_hook_failures'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL ON %I FROM service_role', t);
      EXECUTE format('GRANT SELECT ON %I TO service_role', t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['wa_messages','wa_message_attempts'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = 'tenant_session_isolation') THEN
      EXECUTE format($p$CREATE POLICY tenant_session_isolation ON %I FOR ALL
        USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
        WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    END IF;
  END LOOP;

  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_wa\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.sig); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      IF f.proname LIKE 'fn\_wa\_\_%' OR f.proname IN ('fn_wa_append_only','fn_wa_rates_guard','fn_wa_ledger_guard','fn_wa_on_booking_event') THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', f.sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down, before any message exists): DROP TRIGGER trg_wa_on_booking_event ON booking_events;
--   DROP TABLE wa_hook_failures, wa_webhook_inbox, wa_message_attempts, wa_messages CASCADE; DROP FUNCTION fn_wa_* (351 list);
--   DELETE FROM permissions WHERE name = 'whatsapp.consent.capture';
