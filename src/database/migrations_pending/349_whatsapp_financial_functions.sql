-- 349_whatsapp_financial_functions.sql   (PENDING — dev/test only). DESIGN_WHATSAPP_PHASE5 v4.2, phase B.
-- The ONLY write path for WhatsApp money. Every function is one transaction, SECURITY DEFINER,
-- EXECUTE granted to service_role only. Errors are raised as 'WA_CODE: message'.
-- Lock order everywhere: entity row (purchase / reservation / refund) -> wallet row.

-- ===========================================================================
-- core
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_wallet_ensure(p_tenant UUID, p_environment TEXT DEFAULT 'test')
RETURNS wa_wallets LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE w wa_wallets;
BEGIN
  INSERT INTO wa_wallets (tenant_id, environment) VALUES (p_tenant, p_environment) ON CONFLICT DO NOTHING;
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant;
  IF w.environment <> p_environment THEN
    RAISE EXCEPTION 'WA_ENVIRONMENT_MISMATCH: wallet is %, request is %', w.environment, p_environment;
  END IF;
  RETURN w;
END $$;

-- Posts one ledger movement and applies it to the wallet (same transaction, wallet row locked).
-- Returns the ledger id; a NEGATIVE id means the idempotency key already existed (nothing applied).
CREATE OR REPLACE FUNCTION fn_wa__post(p_tenant UUID, p_kind TEXT, p_amount BIGINT, p_idem TEXT,
  p_refs JSONB DEFAULT '{}'::jsonb, p_fix BIGINT[] DEFAULT NULL)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  w wa_wallets; d RECORD; v_id BIGINT;
  da BIGINT; dr BIGINT; dp BIGINT; dc BIGINT;
BEGIN
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_WALLET_NOT_FOUND: %', p_tenant; END IF;
  SELECT id INTO v_id FROM wa_wallet_ledger WHERE tenant_id = p_tenant AND idempotency_key = p_idem;
  IF FOUND THEN RETURN -v_id; END IF;

  IF p_kind = 'integrity_fix' THEN
    da := p_fix[1]; dr := p_fix[2]; dp := p_fix[3]; dc := p_fix[4];
  ELSE
    SELECT * INTO d FROM fn_wa__deltas(p_kind, p_amount);
    da := d.d_av; dr := d.d_res; dp := d.d_rp; dc := d.d_con;
  END IF;

  IF w.available_mr + da < 0 THEN
    RAISE EXCEPTION 'WA_INSUFFICIENT_BALANCE: available % < %', w.available_mr, -da;
  END IF;
  IF w.reserved_mr + dr < 0 OR w.refund_pending_mr + dp < 0 OR w.consumed_mr + dc < 0 THEN
    RAISE EXCEPTION 'WA_LEDGER_UNDERFLOW: % would make a balance negative', p_kind;
  END IF;

  UPDATE wa_wallets SET available_mr = available_mr + da, reserved_mr = reserved_mr + dr,
         refund_pending_mr = refund_pending_mr + dp, consumed_mr = consumed_mr + dc,
         seq = seq + 1, updated_at = now()
   WHERE tenant_id = p_tenant RETURNING * INTO w;

  INSERT INTO wa_wallet_ledger (tenant_id, seq, kind, amount_mr,
      d_available_mr, d_reserved_mr, d_refund_pending_mr, d_consumed_mr,
      available_after_mr, reserved_after_mr, refund_pending_after_mr, consumed_after_mr,
      purchase_id, message_id, refund_id, refund_allocation_id, incident_id, branch_id,
      actor_id, reason, reference, idempotency_key, environment)
  VALUES (p_tenant, w.seq, p_kind, p_amount, da, dr, dp, dc,
      w.available_mr, w.reserved_mr, w.refund_pending_mr, w.consumed_mr,
      (p_refs->>'purchase_id')::uuid, (p_refs->>'message_id')::uuid, (p_refs->>'refund_id')::uuid,
      (p_refs->>'refund_allocation_id')::uuid, (p_refs->>'incident_id')::uuid, (p_refs->>'branch_id')::uuid,
      (p_refs->>'actor_id')::uuid, p_refs->>'reason', p_refs->>'reference', p_idem, w.environment)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION fn_wa__audit(p_area TEXT, p_entity TEXT, p_before JSONB, p_after JSONB,
  p_actor UUID, p_reason TEXT, p_reference TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  INSERT INTO wa_platform_audit (area, entity_id, before, after, actor_id, reason, reference)
  VALUES (p_area, p_entity, p_before, p_after, p_actor, p_reason, p_reference);
$$;

CREATE OR REPLACE FUNCTION fn_wa__recon(p_tenant UUID, p_kind TEXT, p_ref_type TEXT, p_ref UUID, p_details JSONB)
RETURNS UUID LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  INSERT INTO wa_reconciliation_items (tenant_id, kind, ref_type, ref_id, details)
  VALUES (p_tenant, p_kind, p_ref_type, p_ref, p_details) RETURNING id;
$$;

-- invoice rounding happens in ONE place: to the halala (10 milli-riyal), half up
CREATE OR REPLACE FUNCTION fn_wa__round_halala(p_mr NUMERIC) RETURNS BIGINT LANGUAGE sql IMMUTABLE AS $$
  SELECT (round(p_mr / 10.0) * 10)::bigint;
$$;

-- ===========================================================================
-- platform administration (audited). Gate consistency is enforced by wa_platform CHECKs.
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_platform_update(p_patch JSONB, p_actor UUID, p_reason TEXT, p_reference TEXT DEFAULT NULL)
RETURNS wa_platform LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  b wa_platform; a wa_platform; k TEXT;
  allowed TEXT[] := ARRAY['live_sending_enabled','commercial_sales_enabled','central_billing_status',
    'central_billing_reference','meta_app_status','allowed_countries','webhook_base_url',
    'default_low_balance_threshold_mr','safety_margin_pct','unknown_review_after_hours','cooldown_seconds',
    'refund_controls'];
  ctl_keys TEXT[] := ARRAY['one_open_request','review_below_mr','review_max_requests','review_window_days',
    'review_recent_purchase_days','review_buy_refund_unused_count'];
  ctl JSONB;
BEGIN
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reason is required'; END IF;
  FOR k IN SELECT jsonb_object_keys(p_patch) LOOP
    IF NOT k = ANY(allowed) THEN RAISE EXCEPTION 'WA_VALIDATION: unknown setting %', k; END IF;
  END LOOP;
  SELECT * INTO b FROM wa_platform WHERE id = 1 FOR UPDATE;
  ctl := b.refund_controls;
  IF p_patch ? 'refund_controls' THEN
    FOR k IN SELECT jsonb_object_keys(p_patch->'refund_controls') LOOP
      IF NOT k = ANY(ctl_keys) THEN RAISE EXCEPTION 'WA_VALIDATION: unknown refund control %', k; END IF;
      IF k = 'one_open_request' THEN
        IF jsonb_typeof(p_patch->'refund_controls'->k) <> 'boolean' THEN
          RAISE EXCEPTION 'WA_VALIDATION: % must be boolean', k; END IF;
      ELSIF jsonb_typeof(p_patch->'refund_controls'->k) <> 'number'
            OR (p_patch->'refund_controls'->>k)::numeric < 0 THEN
        RAISE EXCEPTION 'WA_VALIDATION: % must be a number >= 0', k;
      END IF;
    END LOOP;
    ctl := ctl || (p_patch->'refund_controls');
  END IF;
  UPDATE wa_platform SET
    live_sending_enabled = coalesce((p_patch->>'live_sending_enabled')::boolean, live_sending_enabled),
    commercial_sales_enabled = coalesce((p_patch->>'commercial_sales_enabled')::boolean, commercial_sales_enabled),
    central_billing_status = coalesce(p_patch->>'central_billing_status', central_billing_status),
    central_billing_reference = CASE WHEN p_patch ? 'central_billing_reference'
      THEN p_patch->>'central_billing_reference' ELSE central_billing_reference END,
    meta_app_status = coalesce(p_patch->>'meta_app_status', meta_app_status),
    allowed_countries = CASE WHEN p_patch ? 'allowed_countries'
      THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'allowed_countries')) ELSE allowed_countries END,
    webhook_base_url = CASE WHEN p_patch ? 'webhook_base_url' THEN p_patch->>'webhook_base_url' ELSE webhook_base_url END,
    default_low_balance_threshold_mr = coalesce((p_patch->>'default_low_balance_threshold_mr')::bigint, default_low_balance_threshold_mr),
    safety_margin_pct = coalesce((p_patch->>'safety_margin_pct')::numeric, safety_margin_pct),
    unknown_review_after_hours = coalesce((p_patch->>'unknown_review_after_hours')::int, unknown_review_after_hours),
    cooldown_seconds = coalesce((p_patch->>'cooldown_seconds')::int, cooldown_seconds),
    refund_controls = ctl,
    updated_by = p_actor, updated_at = now()
  WHERE id = 1 RETURNING * INTO a;
  PERFORM fn_wa__audit('platform', '1', to_jsonb(b), to_jsonb(a), p_actor, p_reason, p_reference);
  RETURN a;
END $$;

-- New rate version. Never retroactive; closes the open version of the same key at its start.
CREATE OR REPLACE FUNCTION fn_wa_rate_create(p_country TEXT, p_category TEXT, p_meta_cost NUMERIC,
  p_cost_currency TEXT, p_fx_rate NUMERIC, p_sell_price_mr BIGINT, p_environment TEXT,
  p_effective_from TIMESTAMPTZ, p_actor UUID, p_reason TEXT, p_override_reason TEXT DEFAULT NULL)
RETURNS wa_rates LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  prev wa_rates; r wa_rates; margin NUMERIC; floor_sar NUMERIC;
  v_from TIMESTAMPTZ := coalesce(p_effective_from, now());
BEGIN
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reason is required'; END IF;
  IF v_from < now() - interval '1 minute' THEN
    RAISE EXCEPTION 'WA_RATE_RETROACTIVE: a rate can never start in the past';
  END IF;
  SELECT safety_margin_pct INTO margin FROM wa_platform WHERE id = 1;
  floor_sar := p_meta_cost * p_fx_rate * (1 + margin / 100);           -- full precision
  IF (p_sell_price_mr::numeric / 1000) < floor_sar AND coalesce(trim(p_override_reason), '') = '' THEN
    RAISE EXCEPTION 'WA_PRICE_BELOW_MARGIN: sell % SAR < cost x (1 + % pct) = % SAR',
      p_sell_price_mr::numeric / 1000, margin, round(floor_sar, 6);
  END IF;
  SELECT * INTO prev FROM wa_rates
   WHERE environment = p_environment AND country_code = p_country AND meta_category = p_category
     AND effective_to IS NULL FOR UPDATE;
  IF FOUND THEN
    IF v_from <= prev.effective_from THEN
      RAISE EXCEPTION 'WA_RATE_RETROACTIVE: new version must start after the current one';
    END IF;
    UPDATE wa_rates SET effective_to = v_from WHERE id = prev.id;
  END IF;
  INSERT INTO wa_rates (country_code, meta_category, meta_cost, cost_currency, fx_rate, sell_price_mr,
    margin_override_reason, environment, effective_from, created_by)
  VALUES (p_country, p_category, p_meta_cost, p_cost_currency, p_fx_rate, p_sell_price_mr,
    nullif(trim(p_override_reason), ''), p_environment, v_from, p_actor)
  RETURNING * INTO r;
  PERFORM fn_wa__audit('rate', r.id::text, to_jsonb(prev), to_jsonb(r), p_actor, p_reason, NULL);
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_rate_effective(p_environment TEXT, p_country TEXT, p_category TEXT,
  p_at TIMESTAMPTZ DEFAULT now())
RETURNS wa_rates LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT * FROM wa_rates
   WHERE environment = p_environment AND country_code = p_country AND meta_category = p_category
     AND effective_from <= p_at AND (effective_to IS NULL OR effective_to > p_at)
   ORDER BY effective_from DESC LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION fn_wa_package_upsert(p_id UUID, p_code TEXT, p_name_ar TEXT, p_name_en TEXT,
  p_price_mr BIGINT, p_credit_mr BIGINT, p_environment TEXT, p_is_active BOOLEAN, p_sort INT,
  p_actor UUID, p_reason TEXT)
RETURNS wa_packages LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE b wa_packages; a wa_packages;
BEGIN
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reason is required'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO wa_packages (code, name_ar, name_en, price_mr, credit_mr, environment, is_active, sort_order)
    VALUES (p_code, p_name_ar, p_name_en, p_price_mr, p_credit_mr, p_environment, coalesce(p_is_active, true), coalesce(p_sort, 0))
    RETURNING * INTO a;
  ELSE
    SELECT * INTO b FROM wa_packages WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: package'; END IF;
    -- price changes never affect existing purchases (they snapshot price/credit)
    UPDATE wa_packages SET code = coalesce(p_code, code), name_ar = coalesce(p_name_ar, name_ar),
      name_en = coalesce(p_name_en, name_en), price_mr = coalesce(p_price_mr, price_mr),
      credit_mr = coalesce(p_credit_mr, credit_mr), is_active = coalesce(p_is_active, is_active),
      sort_order = coalesce(p_sort, sort_order), updated_at = now()
    WHERE id = p_id RETURNING * INTO a;
  END IF;
  PERFORM fn_wa__audit('package', a.id::text, to_jsonb(b), to_jsonb(a), p_actor, p_reason, NULL);
  RETURN a;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_tax_policy_create(p_environment TEXT, p_vat_registered BOOLEAN,
  p_vat_number TEXT, p_vat_rate NUMERIC, p_invoice_mode TEXT, p_approved_by UUID, p_approved_ref TEXT,
  p_actor UUID, p_reason TEXT)
RETURNS wa_tax_policies LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE prev wa_tax_policies; a wa_tax_policies;
BEGIN
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reason is required'; END IF;
  SELECT * INTO prev FROM wa_tax_policies WHERE environment = p_environment AND effective_to IS NULL FOR UPDATE;
  IF FOUND THEN UPDATE wa_tax_policies SET effective_to = now() WHERE id = prev.id; END IF;
  INSERT INTO wa_tax_policies (environment, vat_registered, vat_number, vat_rate, invoice_mode, approved_by, approved_ref)
  VALUES (p_environment, p_vat_registered, p_vat_number, p_vat_rate, p_invoice_mode, p_approved_by, p_approved_ref)
  RETURNING * INTO a;
  PERFORM fn_wa__audit('tax_policy', a.id::text, to_jsonb(prev), to_jsonb(a), p_actor, p_reason, p_approved_ref);
  RETURN a;
END $$;

-- ===========================================================================
-- purchases (mock provider in test). Credit ONLY on a confirmed payment event, exactly once.
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_purchase_create(p_tenant UUID, p_branch UUID, p_package UUID,
  p_idem TEXT, p_actor UUID, p_environment TEXT DEFAULT 'test', p_provider TEXT DEFAULT 'mock')
RETURNS wa_purchases LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE pk wa_packages; tp wa_tax_policies; pl wa_platform; r wa_purchases; v_vat BIGINT;
BEGIN
  PERFORM fn_wa_wallet_ensure(p_tenant, p_environment);
  SELECT * INTO r FROM wa_purchases WHERE tenant_id = p_tenant AND idempotency_key = p_idem;
  IF FOUND THEN RETURN r; END IF;

  IF p_environment = 'live' THEN
    SELECT * INTO pl FROM wa_platform WHERE id = 1;
    IF NOT (pl.commercial_sales_enabled AND pl.central_billing_status = 'approved' AND pl.meta_app_status = 'live') THEN
      RAISE EXCEPTION 'WA_SALES_DISABLED: commercial sales are not enabled (Meta / central billing not approved)';
    END IF;
  END IF;
  SELECT * INTO tp FROM wa_tax_policies WHERE environment = p_environment AND effective_to IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WA_TAX_POLICY_MISSING: no approved % tax policy (G14)', p_environment;
  END IF;
  SELECT * INTO pk FROM wa_packages WHERE id = p_package AND deleted_at IS NULL AND is_active
     AND environment = p_environment;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: package'; END IF;

  v_vat := fn_wa__round_halala(pk.price_mr * tp.vat_rate);
  INSERT INTO wa_purchases (tenant_id, branch_id, package_id, price_mr, credit_mr, tax_policy_id, vat_rate,
    vat_amount_mr, total_mr, provider, idempotency_key, environment, created_by)
  VALUES (p_tenant, p_branch, pk.id, pk.price_mr, pk.credit_mr, tp.id, tp.vat_rate, v_vat, pk.price_mr + v_vat,
    p_provider, p_idem, p_environment, p_actor)
  ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
  RETURNING * INTO r;
  IF r.id IS NULL THEN
    SELECT * INTO r FROM wa_purchases WHERE tenant_id = p_tenant AND idempotency_key = p_idem;
  END IF;
  RETURN r;
END $$;

-- Payment provider event (webhook). Returns a result code; never credits twice.
CREATE OR REPLACE FUNCTION fn_wa_payment_event(p_provider TEXT, p_event_id TEXT, p_purchase UUID,
  p_provider_payment_id TEXT, p_amount_mr BIGINT, p_success BOOLEAN, p_payload JSONB DEFAULT '{}'::jsonb)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE ev_id BIGINT; p wa_purchases; res TEXT;
BEGIN
  INSERT INTO wa_payment_events (provider, provider_event_id, type, purchase_id, payload)
  VALUES (p_provider, p_event_id, 'payment', p_purchase, coalesce(p_payload, '{}'::jsonb))
  ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id INTO ev_id;
  IF ev_id IS NULL THEN RETURN 'duplicate_event'; END IF;

  SELECT * INTO p FROM wa_purchases WHERE id = p_purchase FOR UPDATE;
  IF NOT FOUND THEN
    res := 'unknown_purchase';
  ELSIF p.provider <> p_provider THEN
    res := 'provider_mismatch';
    PERFORM fn_wa__recon(p.tenant_id, 'payment_mismatch', 'purchase', p.id,
      jsonb_build_object('reason', res, 'event', p_event_id));
  ELSIF p.status = 'paid' THEN
    res := 'already_paid';
    IF p_success AND p_provider_payment_id IS DISTINCT FROM p.provider_payment_id THEN
      res := 'second_payment_review';     -- money taken twice: human review, never a second credit
      PERFORM fn_wa__recon(p.tenant_id, 'payment_mismatch', 'purchase', p.id,
        jsonb_build_object('reason', res, 'event', p_event_id, 'payment', p_provider_payment_id));
    END IF;
  ELSIF NOT p_success THEN
    IF p.status = 'pending' THEN
      UPDATE wa_purchases SET status = 'failed', updated_at = now() WHERE id = p.id;
    END IF;
    res := 'failed';
  ELSIF p.status <> 'pending' THEN
    res := 'late_success_review';
    PERFORM fn_wa__recon(p.tenant_id, 'payment_mismatch', 'purchase', p.id,
      jsonb_build_object('reason', res, 'event', p_event_id, 'status', p.status));
  ELSIF p_amount_mr IS DISTINCT FROM p.total_mr THEN
    res := 'amount_mismatch';
    PERFORM fn_wa__recon(p.tenant_id, 'payment_mismatch', 'purchase', p.id,
      jsonb_build_object('reason', res, 'expected', p.total_mr, 'got', p_amount_mr));
  ELSE
    UPDATE wa_purchases SET status = 'paid', provider_payment_id = p_provider_payment_id, paid_at = now(),
           credited_at = now(), updated_at = now() WHERE id = p.id;
    PERFORM fn_wa__post(p.tenant_id, 'credit_purchase', p.credit_mr, 'purchase:' || p.id,
      jsonb_build_object('purchase_id', p.id, 'branch_id', p.branch_id));
    res := 'credited';
  END IF;
  UPDATE wa_payment_events SET result = res, tenant_id = p.tenant_id WHERE id = ev_id;
  RETURN res;
END $$;

-- ===========================================================================
-- message money: reserve -> settle (only with billing evidence) | release
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_reserve(p_tenant UUID, p_branch UUID, p_message UUID,
  p_country TEXT, p_category TEXT, p_environment TEXT DEFAULT 'test')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE w wa_wallets; rt wa_rates; ex wa_reservations;
BEGIN
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'no_wallet'); END IF;
  SELECT * INTO ex FROM wa_reservations WHERE message_id = p_message;
  IF FOUND THEN
    IF ex.tenant_id <> p_tenant THEN RAISE EXCEPTION 'WA_FORBIDDEN: message belongs to another tenant'; END IF;
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'amount_mr', ex.amount_mr, 'status', ex.status);
  END IF;
  IF w.environment <> p_environment THEN
    RAISE EXCEPTION 'WA_ENVIRONMENT_MISMATCH: wallet is %, request is %', w.environment, p_environment;
  END IF;
  IF w.integrity_hold THEN RETURN jsonb_build_object('ok', false, 'code', 'integrity_hold'); END IF;
  SELECT * INTO rt FROM fn_wa_rate_effective(p_environment, p_country, p_category, now());
  IF rt.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'no_rate'); END IF;
  IF w.available_mr < rt.sell_price_mr THEN
    RETURN jsonb_build_object('ok', false, 'code', 'insufficient_balance');
  END IF;

  PERFORM fn_wa__post(p_tenant, 'reserve', rt.sell_price_mr, 'reserve:' || p_message,
    jsonb_build_object('message_id', p_message, 'branch_id', p_branch));
  INSERT INTO wa_reservations (message_id, tenant_id, branch_id, rate_id, amount_mr, meta_cost_estimate,
    cost_currency, fx_rate, environment)
  VALUES (p_message, p_tenant, p_branch, rt.id, rt.sell_price_mr, rt.meta_cost, rt.cost_currency, rt.fx_rate, w.environment);
  INSERT INTO wa_meta_cost_entries (tenant_id, branch_id, message_id, kind, amount, currency, fx_rate, environment)
  VALUES (p_tenant, p_branch, p_message, 'estimate', rt.meta_cost, rt.cost_currency, rt.fx_rate, w.environment);
  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'amount_mr', rt.sell_price_mr, 'rate_id', rt.id);
END $$;

CREATE OR REPLACE FUNCTION fn_wa_settle(p_message UUID, p_evidence TEXT, p_reference TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r wa_reservations;
BEGIN
  IF p_evidence IS NULL OR p_evidence NOT IN ('delivered_webhook','pricing_webhook','meta_invoice','manual_ref') THEN
    RAISE EXCEPTION 'WA_EVIDENCE_REQUIRED: settlement needs Meta billing evidence';
  END IF;
  IF p_evidence = 'manual_ref' AND coalesce(trim(p_reference), '') = '' THEN
    RAISE EXCEPTION 'WA_EVIDENCE_REQUIRED: manual settlement needs a reference';
  END IF;
  SELECT * INTO r FROM wa_reservations WHERE message_id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: reservation'; END IF;
  IF r.status = 'settled' THEN RETURN 'already_settled'; END IF;
  IF r.status = 'released' THEN
    -- Meta billed a message we already released: Sefay bears it; never re-debit the customer silently
    PERFORM fn_wa__recon(r.tenant_id, 'cost_variance', 'message', r.message_id,
      jsonb_build_object('reason', 'billed_after_release', 'evidence', p_evidence, 'reference', p_reference));
    RETURN 'released_conflict';
  END IF;
  PERFORM fn_wa__post(r.tenant_id, 'settle', r.amount_mr, 'settle:' || r.message_id,
    jsonb_build_object('message_id', r.message_id, 'branch_id', r.branch_id, 'reference', p_reference));
  UPDATE wa_reservations SET status = 'settled', billing_status = 'billable', billing_evidence = p_evidence,
         evidence_reference = p_reference, settled_at = now() WHERE message_id = r.message_id;
  UPDATE wa_reconciliation_items SET status = 'resolved', resolution = 'settled:' || p_evidence, resolved_at = now()
   WHERE ref_id = r.message_id AND kind = 'unresolved_message' AND status = 'open';
  INSERT INTO wa_revenue_entries (tenant_id, branch_id, message_id, kind, amount_mr, environment)
  VALUES (r.tenant_id, r.branch_id, r.message_id, 'settle', r.amount_mr, r.environment);
  RETURN 'settled';
END $$;

CREATE OR REPLACE FUNCTION fn_wa_release(p_message UUID, p_reason TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r wa_reservations;
BEGIN
  IF coalesce(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reason is required'; END IF;
  SELECT * INTO r FROM wa_reservations WHERE message_id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: reservation'; END IF;
  IF r.status = 'released' THEN RETURN 'already_released'; END IF;
  IF r.status = 'settled' THEN
    RAISE EXCEPTION 'WA_INVALID_TRANSITION: settled message — use reconcile credit';
  END IF;
  PERFORM fn_wa__post(r.tenant_id, 'release', r.amount_mr, 'release:' || r.message_id,
    jsonb_build_object('message_id', r.message_id, 'branch_id', r.branch_id, 'reason', p_reason));
  UPDATE wa_reservations SET status = 'released', billing_status = 'not_billable', release_reason = p_reason,
         released_at = now() WHERE message_id = r.message_id;
  UPDATE wa_reconciliation_items SET status = 'resolved', resolution = 'released', resolved_at = now()
   WHERE ref_id = r.message_id AND kind = 'unresolved_message' AND status = 'open';
  RETURN 'released';
END $$;

-- unknown outcome past the review window: NO money moves; the amount stays reserved for reconciliation
CREATE OR REPLACE FUNCTION fn_wa_mark_under_review(p_message UUID, p_details JSONB DEFAULT '{}'::jsonb)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r wa_reservations;
BEGIN
  SELECT * INTO r FROM wa_reservations WHERE message_id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: reservation'; END IF;
  IF r.status <> 'reserved' THEN RETURN 'not_reserved'; END IF;
  IF r.billing_status = 'under_review' THEN RETURN 'already_under_review'; END IF;
  UPDATE wa_reservations SET billing_status = 'under_review' WHERE message_id = p_message;
  PERFORM fn_wa__recon(r.tenant_id, 'unresolved_message', 'message', p_message, coalesce(p_details, '{}'::jsonb));
  RETURN 'under_review';
END $$;

-- give back a settled message proven not billed by Meta (never debits a customer)
CREATE OR REPLACE FUNCTION fn_wa_reconcile_credit(p_message UUID, p_reference TEXT, p_actor UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r wa_reservations;
BEGIN
  IF coalesce(trim(p_reference), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: reference is required'; END IF;
  SELECT * INTO r FROM wa_reservations WHERE message_id = p_message FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: reservation'; END IF;
  IF r.status <> 'settled' THEN RAISE EXCEPTION 'WA_INVALID_TRANSITION: only settled messages'; END IF;
  IF r.reconcile_credited_at IS NOT NULL THEN RETURN 'already_credited'; END IF;
  PERFORM fn_wa__post(r.tenant_id, 'reconcile_credit', r.amount_mr, 'reconcile:' || r.message_id,
    jsonb_build_object('message_id', r.message_id, 'branch_id', r.branch_id, 'actor_id', p_actor, 'reference', p_reference));
  UPDATE wa_reservations SET reconcile_credited_at = now(), billing_status = 'not_billable' WHERE message_id = p_message;
  INSERT INTO wa_revenue_entries (tenant_id, branch_id, message_id, kind, amount_mr, environment)
  VALUES (r.tenant_id, r.branch_id, r.message_id, 'reverse', -r.amount_mr, r.environment);
  PERFORM fn_wa__audit('reconcile_credit', p_message::text, to_jsonb(r), NULL, p_actor, 'not billed by Meta', p_reference);
  RETURN 'credited';
END $$;

-- ===========================================================================
-- admin adjustment (superadmin in the API). Blocked while the wallet is on integrity hold.
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_admin_adjust(p_tenant UUID, p_direction TEXT, p_amount BIGINT,
  p_reason TEXT, p_reference TEXT, p_actor UUID, p_idem TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE w wa_wallets; v_id BIGINT;
BEGIN
  IF coalesce(trim(p_reason), '') = '' OR coalesce(trim(p_reference), '') = '' THEN
    RAISE EXCEPTION 'WA_VALIDATION: reason and reference are required';
  END IF;
  IF p_direction NOT IN ('credit','debit') OR p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'WA_VALIDATION: direction credit|debit and a positive amount';
  END IF;
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_WALLET_NOT_FOUND: %', p_tenant; END IF;
  IF w.integrity_hold THEN
    RAISE EXCEPTION 'WA_INTEGRITY_HOLD: resolve the open wallet incident (root cause) instead of adjusting';
  END IF;
  v_id := fn_wa__post(p_tenant, 'admin_' || p_direction, p_amount, p_idem,
    jsonb_build_object('actor_id', p_actor, 'reason', p_reason, 'reference', p_reference));
  IF v_id > 0 THEN
    PERFORM fn_wa__audit('wallet_adjust', p_tenant::text, to_jsonb(w),
      (SELECT to_jsonb(x) FROM wa_wallets x WHERE tenant_id = p_tenant), p_actor, p_reason, p_reference);
  END IF;
  RETURN abs(v_id);
END $$;

CREATE OR REPLACE FUNCTION fn_wa_wallet_set_threshold(p_tenant UUID, p_threshold_mr BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_threshold_mr IS NOT NULL AND p_threshold_mr < 0 THEN RAISE EXCEPTION 'WA_VALIDATION: threshold >= 0'; END IF;
  UPDATE wa_wallets SET low_balance_threshold_mr = p_threshold_mr, updated_at = now() WHERE tenant_id = p_tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_WALLET_NOT_FOUND: %', p_tenant; END IF;
END $$;

-- ===========================================================================
-- refunds (§16): only `available`, LIFO over paid purchases, each allocation settles independently
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa__refund_derive(p_refund UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE f wa_refunds; n_open INT; n_ok INT; n_fail INT; v TEXT;
BEGIN
  SELECT * INTO f FROM wa_refunds WHERE id = p_refund;
  IF f.status = 'rejected' THEN RETURN f.status; END IF;
  SELECT count(*) FILTER (WHERE status IN ('pending','submitted','manual_required')),
         count(*) FILTER (WHERE status = 'succeeded'),
         count(*) FILTER (WHERE status = 'failed')
    INTO n_open, n_ok, n_fail FROM wa_refund_allocations WHERE refund_id = p_refund;
  v := CASE WHEN n_open > 0 THEN (CASE WHEN f.status = 'in_review' THEN 'in_review' ELSE 'in_progress' END)
            WHEN n_fail = 0 THEN 'completed'
            WHEN n_ok = 0 THEN 'failed'
            ELSE 'partially_completed' END;
  UPDATE wa_refunds SET status = v,
         closed_at = CASE WHEN v IN ('completed','failed','partially_completed') THEN coalesce(closed_at, now()) END
   WHERE id = p_refund;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_refund_request(p_tenant UUID, p_amount BIGINT, p_actor UUID, p_idem TEXT)
RETURNS wa_refunds LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  w wa_wallets; ctl JSONB; f wa_refunds; v_flags TEXT[] := '{}'; v_left BIGINT; v_take BIGINT;
  pu RECORD; v_total_refundable BIGINT := 0; n_recent INT; n_unused INT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'WA_VALIDATION: positive amount'; END IF;
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_WALLET_NOT_FOUND: %', p_tenant; END IF;
  SELECT * INTO f FROM wa_refunds WHERE tenant_id = p_tenant AND idempotency_key = p_idem;
  IF FOUND THEN RETURN f; END IF;
  SELECT refund_controls INTO ctl FROM wa_platform WHERE id = 1;

  -- R1: the ONLY automatic rejection
  IF coalesce((ctl->>'one_open_request')::boolean, true)
     AND EXISTS (SELECT 1 FROM wa_refunds WHERE tenant_id = p_tenant AND status IN ('in_review','in_progress')) THEN
    RAISE EXCEPTION 'WA_REFUND_OPEN_EXISTS: a refund request is already open';
  END IF;
  -- reserved money is never refundable until settled/released (only `available`)
  IF p_amount > w.available_mr THEN
    RAISE EXCEPTION 'WA_REFUND_EXCEEDS_AVAILABLE: requested % > available %', p_amount, w.available_mr;
  END IF;
  SELECT coalesce(sum(p.credit_mr - coalesce(a.used, 0)), 0) INTO v_total_refundable
    FROM wa_purchases p
    LEFT JOIN (SELECT purchase_id, sum(amount_mr) used FROM wa_refund_allocations
                WHERE status <> 'failed' GROUP BY purchase_id) a ON a.purchase_id = p.id
   WHERE p.tenant_id = p_tenant AND p.status = 'paid';
  IF p_amount > v_total_refundable THEN
    RAISE EXCEPTION 'WA_REFUND_EXCEEDS_PAID: only % is backed by paid purchases', v_total_refundable;
  END IF;

  -- R2..R5: review flags, never rejection
  IF p_amount < coalesce((ctl->>'review_below_mr')::bigint, 0) THEN v_flags := array_append(v_flags, 'below_min'); END IF;
  SELECT count(*) INTO n_recent FROM wa_refunds
   WHERE tenant_id = p_tenant
     AND created_at > now() - make_interval(days => coalesce((ctl->>'review_window_days')::int, 90));
  IF n_recent >= coalesce((ctl->>'review_max_requests')::int, 2) THEN v_flags := array_append(v_flags, 'frequent'); END IF;
  -- buy-then-refund without consumption: prior refunds with no settlement since their purchases
  SELECT count(*) INTO n_unused FROM wa_refunds r
   WHERE r.tenant_id = p_tenant AND r.status <> 'rejected'
     AND NOT EXISTS (SELECT 1 FROM wa_wallet_ledger l
                      WHERE l.tenant_id = p_tenant AND l.kind = 'settle'
                        AND l.created_at < r.created_at
                        AND l.created_at > (SELECT min(p.paid_at) FROM wa_refund_allocations a
                                              JOIN wa_purchases p ON p.id = a.purchase_id WHERE a.refund_id = r.id));
  IF NOT EXISTS (SELECT 1 FROM wa_wallet_ledger l WHERE l.tenant_id = p_tenant AND l.kind = 'settle'
                   AND l.created_at > (SELECT max(paid_at) FROM wa_purchases WHERE tenant_id = p_tenant AND status = 'paid')) THEN
    n_unused := n_unused + 1;
  END IF;
  IF n_unused >= coalesce((ctl->>'review_buy_refund_unused_count')::int, 2) THEN
    v_flags := array_append(v_flags, 'suspicious_pattern');
  END IF;

  INSERT INTO wa_refunds (tenant_id, amount_mr, status, flags, controls_snapshot, idempotency_key, requested_by, environment)
  VALUES (p_tenant, p_amount, 'in_review', v_flags, ctl, p_idem, p_actor, w.environment)
  RETURNING * INTO f;
  PERFORM fn_wa__post(p_tenant, 'refund_hold', p_amount, 'refund_hold:' || f.id,
    jsonb_build_object('refund_id', f.id, 'actor_id', p_actor));

  -- LIFO allocation over paid purchases (newest money first)
  v_left := p_amount;
  FOR pu IN
    SELECT p.id, p.paid_at, p.credit_mr, p.total_mr, p.credit_mr - coalesce(a.used, 0) AS refundable
      FROM wa_purchases p
      LEFT JOIN (SELECT purchase_id, sum(amount_mr) used FROM wa_refund_allocations
                  WHERE status <> 'failed' GROUP BY purchase_id) a ON a.purchase_id = p.id
     WHERE p.tenant_id = p_tenant AND p.status = 'paid'
     ORDER BY p.paid_at DESC, p.id DESC
  LOOP
    EXIT WHEN v_left = 0;
    CONTINUE WHEN pu.refundable <= 0;
    v_take := least(v_left, pu.refundable);
    IF pu.paid_at > now() - make_interval(days => coalesce((ctl->>'review_recent_purchase_days')::int, 7))
       AND NOT 'recent_purchase' = ANY(v_flags) THEN
      v_flags := array_append(v_flags, 'recent_purchase');
    END IF;
    INSERT INTO wa_refund_allocations (refund_id, tenant_id, purchase_id, amount_mr, gateway_amount_mr)
    VALUES (f.id, p_tenant, pu.id, v_take,
            greatest(10, fn_wa__round_halala(v_take::numeric * pu.total_mr / pu.credit_mr)));
    v_left := v_left - v_take;
  END LOOP;
  UPDATE wa_refunds SET flags = v_flags WHERE id = f.id RETURNING * INTO f;
  PERFORM fn_wa__audit('refund', f.id::text, NULL, to_jsonb(f), p_actor, 'requested', NULL);
  RETURN f;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_refund_approve(p_refund UUID, p_actor UUID, p_note TEXT)
RETURNS wa_refunds LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE f wa_refunds;
BEGIN
  SELECT * INTO f FROM wa_refunds WHERE id = p_refund FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: refund'; END IF;
  IF f.status <> 'in_review' THEN RAISE EXCEPTION 'WA_INVALID_TRANSITION: refund is %', f.status; END IF;
  UPDATE wa_refunds SET status = 'in_progress', reviewed_by = p_actor, review_note = p_note, decided_at = now()
   WHERE id = p_refund RETURNING * INTO f;
  PERFORM fn_wa__audit('refund', f.id::text, NULL, to_jsonb(f), p_actor, 'approved', p_note);
  RETURN f;
END $$;

-- reject: the WHOLE held amount returns to available (never confiscated)
CREATE OR REPLACE FUNCTION fn_wa_refund_reject(p_refund UUID, p_actor UUID, p_note TEXT)
RETURNS wa_refunds LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE f wa_refunds; a RECORD;
BEGIN
  IF coalesce(trim(p_note), '') = '' THEN RAISE EXCEPTION 'WA_VALIDATION: a note is required'; END IF;
  SELECT * INTO f FROM wa_refunds WHERE id = p_refund FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: refund'; END IF;
  IF f.status NOT IN ('in_review','in_progress')
     OR EXISTS (SELECT 1 FROM wa_refund_allocations WHERE refund_id = p_refund AND status <> 'pending') THEN
    RAISE EXCEPTION 'WA_INVALID_TRANSITION: refund already sent to the gateway';
  END IF;
  FOR a IN SELECT * FROM wa_refund_allocations WHERE refund_id = p_refund FOR UPDATE LOOP
    UPDATE wa_refund_allocations SET status = 'failed', error = 'rejected', resolved_at = now() WHERE id = a.id;
    PERFORM fn_wa__post(f.tenant_id, 'refund_cancel', a.amount_mr, 'refund:' || a.id || ':failed',
      jsonb_build_object('refund_id', f.id, 'refund_allocation_id', a.id, 'actor_id', p_actor, 'reason', 'rejected'));
  END LOOP;
  UPDATE wa_refunds SET status = 'rejected', reviewed_by = p_actor, review_note = p_note,
         decided_at = now(), closed_at = now() WHERE id = p_refund RETURNING * INTO f;
  PERFORM fn_wa__audit('refund', f.id::text, NULL, to_jsonb(f), p_actor, 'rejected', p_note);
  RETURN f;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_refund_allocation_submit(p_alloc UUID)
RETURNS wa_refund_allocations LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE a wa_refund_allocations; f wa_refunds;
BEGIN
  SELECT * INTO a FROM wa_refund_allocations WHERE id = p_alloc FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: allocation'; END IF;
  SELECT * INTO f FROM wa_refunds WHERE id = a.refund_id;
  IF f.status <> 'in_progress' THEN RAISE EXCEPTION 'WA_INVALID_TRANSITION: refund not approved'; END IF;
  IF a.status = 'submitted' THEN RETURN a; END IF;
  IF a.status <> 'pending' THEN RAISE EXCEPTION 'WA_INVALID_TRANSITION: allocation is %', a.status; END IF;
  UPDATE wa_refund_allocations SET status = 'submitted', submitted_at = now() WHERE id = p_alloc RETURNING * INTO a;
  RETURN a;
END $$;

CREATE OR REPLACE FUNCTION fn_wa_refund_allocation_manual(p_alloc UUID, p_actor UUID, p_note TEXT)
RETURNS wa_refund_allocations LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE a wa_refund_allocations;
BEGIN
  SELECT * INTO a FROM wa_refund_allocations WHERE id = p_alloc FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: allocation'; END IF;
  IF a.status <> 'submitted' THEN RAISE EXCEPTION 'WA_INVALID_TRANSITION: allocation is %', a.status; END IF;
  UPDATE wa_refund_allocations SET status = 'manual_required', error = p_note WHERE id = p_alloc RETURNING * INTO a;
  PERFORM fn_wa__audit('refund', a.refund_id::text, NULL, to_jsonb(a), p_actor, 'manual_required', p_note);
  RETURN a;
END $$;

-- Gateway result for ONE allocation. Success with a smaller confirmed amount splits the allocation.
-- p_confirmed_gateway_mr is the money the gateway confirms (same unit as gateway_amount_mr).
CREATE OR REPLACE FUNCTION fn_wa_refund_allocation_result(p_alloc UUID, p_provider TEXT, p_event_id TEXT,
  p_success BOOLEAN, p_confirmed_gateway_mr BIGINT, p_gateway_ref TEXT, p_fee_mr BIGINT DEFAULT 0,
  p_error TEXT DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  a wa_refund_allocations; f wa_refunds; ev_id BIGINT; res TEXT;
  v_conf BIGINT; v_ok_mr BIGINT; v_child UUID;
BEGIN
  IF p_event_id IS NOT NULL THEN
    INSERT INTO wa_payment_events (provider, provider_event_id, type, refund_allocation_id, payload)
    VALUES (p_provider, p_event_id, 'refund', p_alloc,
            jsonb_build_object('success', p_success, 'confirmed', p_confirmed_gateway_mr, 'ref', p_gateway_ref))
    ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id INTO ev_id;
    IF ev_id IS NULL THEN RETURN 'duplicate_event'; END IF;
  END IF;

  SELECT * INTO a FROM wa_refund_allocations WHERE id = p_alloc;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_NOT_FOUND: allocation'; END IF;
  SELECT * INTO f FROM wa_refunds WHERE id = a.refund_id FOR UPDATE;
  SELECT * INTO a FROM wa_refund_allocations WHERE id = p_alloc FOR UPDATE;

  IF a.status IN ('succeeded','failed') THEN
    IF (p_success AND a.status = 'succeeded') OR (NOT p_success AND a.status = 'failed') THEN
      res := 'already_resolved';
    ELSE
      res := 'conflict';    -- never moves money: human review
      PERFORM fn_wa__recon(a.tenant_id, 'refund_conflict', 'refund_allocation', a.id,
        jsonb_build_object('recorded', a.status, 'incoming_success', p_success, 'event', p_event_id, 'ref', p_gateway_ref));
    END IF;
  ELSIF a.status NOT IN ('submitted','manual_required') THEN
    RAISE EXCEPTION 'WA_INVALID_TRANSITION: allocation is %', a.status;
  ELSIF p_success AND a.status = 'manual_required' AND coalesce(trim(p_gateway_ref), '') = '' THEN
    RAISE EXCEPTION 'WA_VALIDATION: a manual refund needs the transfer reference';
  ELSIF p_success THEN
    v_conf := coalesce(p_confirmed_gateway_mr, a.gateway_amount_mr);
    IF v_conf > a.gateway_amount_mr THEN
      PERFORM fn_wa__recon(a.tenant_id, 'refund_conflict', 'refund_allocation', a.id,
        jsonb_build_object('reason', 'gateway_refunded_more', 'expected', a.gateway_amount_mr, 'confirmed', v_conf));
      v_conf := a.gateway_amount_mr;
    END IF;
    v_ok_mr := CASE WHEN v_conf = a.gateway_amount_mr THEN a.amount_mr
                    ELSE floor(a.amount_mr::numeric * v_conf / a.gateway_amount_mr)::bigint END;
    IF v_ok_mr <= 0 THEN
      -- nothing usable confirmed: treat as a failure of this allocation
      UPDATE wa_refund_allocations SET status = 'failed', error = 'zero_confirmed', resolved_at = now() WHERE id = a.id;
      PERFORM fn_wa__post(a.tenant_id, 'refund_cancel', a.amount_mr, 'refund:' || a.id || ':failed',
        jsonb_build_object('refund_id', a.refund_id, 'refund_allocation_id', a.id));
      res := 'failed';
    ELSE
      IF v_ok_mr < a.amount_mr THEN
        -- split: the confirmed part succeeds, the remainder fails back to available — independently
        INSERT INTO wa_refund_allocations (refund_id, tenant_id, purchase_id, parent_allocation_id, amount_mr,
          gateway_amount_mr, status, error, resolved_at)
        VALUES (a.refund_id, a.tenant_id, a.purchase_id, a.id, a.amount_mr - v_ok_mr,
          greatest(1, a.gateway_amount_mr - v_conf), 'failed', 'partial_confirmation', now())
        RETURNING id INTO v_child;
        PERFORM fn_wa__post(a.tenant_id, 'refund_cancel', a.amount_mr - v_ok_mr, 'refund:' || v_child || ':failed',
          jsonb_build_object('refund_id', a.refund_id, 'refund_allocation_id', v_child, 'reason', 'partial_confirmation'));
      END IF;
      UPDATE wa_refund_allocations SET status = 'succeeded', amount_mr = v_ok_mr, gateway_amount_mr = v_conf,
             gateway_ref = p_gateway_ref, resolved_at = now() WHERE id = a.id;
      PERFORM fn_wa__post(a.tenant_id, 'refund_complete', v_ok_mr, 'refund:' || a.id || ':succeeded',
        jsonb_build_object('refund_id', a.refund_id, 'refund_allocation_id', a.id, 'reference', p_gateway_ref));
      res := CASE WHEN v_child IS NULL THEN 'succeeded' ELSE 'partially_succeeded' END;
    END IF;
  ELSE
    UPDATE wa_refund_allocations SET status = 'failed', error = coalesce(p_error, 'gateway_failed'),
           resolved_at = now() WHERE id = a.id;
    PERFORM fn_wa__post(a.tenant_id, 'refund_cancel', a.amount_mr, 'refund:' || a.id || ':failed',
      jsonb_build_object('refund_id', a.refund_id, 'refund_allocation_id', a.id, 'reason', p_error));
    res := 'failed';
  END IF;

  -- gateway fee: Sefay's expense, never the customer's wallet (§16.3)
  IF coalesce(p_fee_mr, 0) > 0 AND res IN ('succeeded','partially_succeeded','failed') THEN
    UPDATE wa_refund_allocations SET gateway_fee_mr = gateway_fee_mr + p_fee_mr WHERE id = a.id;
    INSERT INTO wa_platform_expenses (kind, amount_mr, tenant_id, ref_type, ref_id, note, environment)
    VALUES ('refund_gateway_fee', p_fee_mr, a.tenant_id, 'refund_allocation', a.id, p_gateway_ref, f.environment);
  END IF;

  IF ev_id IS NOT NULL THEN
    UPDATE wa_payment_events SET result = res, tenant_id = a.tenant_id WHERE id = ev_id;
  END IF;
  PERFORM fn_wa__refund_derive(a.refund_id);
  RETURN res;
END $$;

-- ===========================================================================
-- integrity: rebuild (read-only), verify (hold + incident), resolve (root cause + reference)
-- ===========================================================================
CREATE OR REPLACE FUNCTION fn_wa_wallet_rebuild(p_tenant UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE w wa_wallets; s RECORD; chain_bad INT; v_ok BOOLEAN;
BEGIN
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_WALLET_NOT_FOUND: %', p_tenant; END IF;
  SELECT coalesce(sum(d_available_mr), 0)::bigint av, coalesce(sum(d_reserved_mr), 0)::bigint res,
         coalesce(sum(d_refund_pending_mr), 0)::bigint rp, coalesce(sum(d_consumed_mr), 0)::bigint con,
         coalesce(max(seq), 0)::bigint last_seq, count(*)::bigint n
    INTO s FROM wa_wallet_ledger WHERE tenant_id = p_tenant;
  -- chain: seq contiguous 1..n and every snapshot = previous snapshot + own deltas
  SELECT count(*) INTO chain_bad FROM (
    SELECT seq, lag(seq) OVER o AS pseq,
           available_after_mr - d_available_mr AS av0, lag(available_after_mr, 1, 0::bigint) OVER o AS pav,
           reserved_after_mr - d_reserved_mr AS r0, lag(reserved_after_mr, 1, 0::bigint) OVER o AS pr,
           refund_pending_after_mr - d_refund_pending_mr AS p0, lag(refund_pending_after_mr, 1, 0::bigint) OVER o AS pp,
           consumed_after_mr - d_consumed_mr AS c0, lag(consumed_after_mr, 1, 0::bigint) OVER o AS pc
      FROM wa_wallet_ledger WHERE tenant_id = p_tenant WINDOW o AS (ORDER BY seq)) x
   WHERE seq <> coalesce(pseq, 0) + 1 OR av0 <> pav OR r0 <> pr OR p0 <> pp OR c0 <> pc;
  v_ok := chain_bad = 0 AND s.last_seq = s.n AND w.seq = s.last_seq
          AND w.available_mr = s.av AND w.reserved_mr = s.res
          AND w.refund_pending_mr = s.rp AND w.consumed_mr = s.con;
  RETURN jsonb_build_object(
    'ok', v_ok, 'chain_ok', chain_bad = 0 AND s.last_seq = s.n AND w.seq = s.last_seq,
    'wallet', jsonb_build_object('available_mr', w.available_mr, 'reserved_mr', w.reserved_mr,
       'refund_pending_mr', w.refund_pending_mr, 'consumed_mr', w.consumed_mr, 'seq', w.seq),
    'ledger', jsonb_build_object('available_mr', s.av, 'reserved_mr', s.res,
       'refund_pending_mr', s.rp, 'consumed_mr', s.con, 'seq', s.last_seq, 'rows', s.n),
    'diffs', jsonb_build_object('available_mr', w.available_mr - s.av, 'reserved_mr', w.reserved_mr - s.res,
       'refund_pending_mr', w.refund_pending_mr - s.rp, 'consumed_mr', w.consumed_mr - s.con));
END $$;

CREATE OR REPLACE FUNCTION fn_wa_wallet_verify(p_tenant UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r JSONB; w wa_wallets; v_inc UUID;
BEGIN
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WA_WALLET_NOT_FOUND: %', p_tenant; END IF;
  r := fn_wa_wallet_rebuild(p_tenant);
  IF (r->>'ok')::boolean THEN RETURN r; END IF;
  -- stop sending for THIS tenant only; keep every row as evidence
  UPDATE wa_wallets SET integrity_hold = true, updated_at = now() WHERE tenant_id = p_tenant;
  SELECT id INTO v_inc FROM wa_wallet_incidents WHERE tenant_id = p_tenant AND status = 'open';
  IF v_inc IS NULL THEN
    INSERT INTO wa_wallet_incidents (tenant_id, diffs, wallet_snapshot, chain_ok)
    VALUES (p_tenant, r, to_jsonb(w), (r->>'chain_ok')::boolean) RETURNING id INTO v_inc;
    PERFORM fn_wa__audit('incident', v_inc::text, NULL, r, NULL, 'wallet/ledger mismatch detected', NULL);
  END IF;
  RETURN r || jsonb_build_object('incident_id', v_inc);
END $$;

CREATE OR REPLACE FUNCTION fn_wa_wallet_verify_all()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE t UUID; bad INT := 0;
BEGIN
  FOR t IN SELECT tenant_id FROM wa_wallets LOOP
    IF NOT (fn_wa_wallet_verify(t)->>'ok')::boolean THEN bad := bad + 1; END IF;
  END LOOP;
  RETURN bad;
END $$;

-- Corrective settlement: superadmin (API), documented root cause + reference, explicit target values,
-- one integrity_fix ledger row (before/after kept), then MUST re-verify clean or everything rolls back.
CREATE OR REPLACE FUNCTION fn_wa_incident_resolve(p_incident UUID, p_root_cause TEXT, p_reference TEXT,
  p_actor UUID, p_target JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  inc wa_wallet_incidents; w wa_wallets; r JSONB; s RECORD;
  t_av BIGINT; t_res BIGINT; t_rp BIGINT; t_con BIGINT; v_seq BIGINT; after JSONB;
BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'WA_VALIDATION: actor is required'; END IF;
  IF length(coalesce(trim(p_root_cause), '')) < 10 OR coalesce(trim(p_reference), '') = '' THEN
    RAISE EXCEPTION 'WA_VALIDATION: a documented root cause and a reference are required';
  END IF;
  SELECT * INTO inc FROM wa_wallet_incidents WHERE id = p_incident FOR UPDATE;
  IF NOT FOUND OR inc.status <> 'open' THEN RAISE EXCEPTION 'WA_NOT_FOUND: open incident'; END IF;
  SELECT * INTO w FROM wa_wallets WHERE tenant_id = inc.tenant_id FOR UPDATE;
  t_av := (p_target->>'available_mr')::bigint; t_res := (p_target->>'reserved_mr')::bigint;
  t_rp := (p_target->>'refund_pending_mr')::bigint; t_con := (p_target->>'consumed_mr')::bigint;
  IF t_av IS NULL OR t_res IS NULL OR t_rp IS NULL OR t_con IS NULL
     OR least(t_av, t_res, t_rp, t_con) < 0 THEN
    RAISE EXCEPTION 'WA_VALIDATION: explicit non-negative target for all four balances';
  END IF;
  -- reserved / refund_pending must equal what open reservations / allocations really hold
  IF t_res <> (SELECT coalesce(sum(amount_mr), 0) FROM wa_reservations WHERE tenant_id = inc.tenant_id AND status = 'reserved')
     OR t_rp <> (SELECT coalesce(sum(amount_mr), 0) FROM wa_refund_allocations
                  WHERE tenant_id = inc.tenant_id AND status IN ('pending','submitted','manual_required')) THEN
    RAISE EXCEPTION 'WA_INCIDENT_TARGET_INCONSISTENT: reserved / refund_pending targets must match open records';
  END IF;
  SELECT coalesce(sum(d_available_mr), 0)::bigint av, coalesce(sum(d_reserved_mr), 0)::bigint res,
         coalesce(sum(d_refund_pending_mr), 0)::bigint rp, coalesce(sum(d_consumed_mr), 0)::bigint con,
         coalesce(max(seq), 0)::bigint last_seq
    INTO s FROM wa_wallet_ledger WHERE tenant_id = inc.tenant_id;
  v_seq := s.last_seq + 1;
  INSERT INTO wa_wallet_ledger (tenant_id, seq, kind, amount_mr,
      d_available_mr, d_reserved_mr, d_refund_pending_mr, d_consumed_mr,
      available_after_mr, reserved_after_mr, refund_pending_after_mr, consumed_after_mr,
      incident_id, actor_id, reason, reference, idempotency_key, environment)
  VALUES (inc.tenant_id, v_seq, 'integrity_fix',
      abs(t_av - s.av) + abs(t_res - s.res) + abs(t_rp - s.rp) + abs(t_con - s.con),
      t_av - s.av, t_res - s.res, t_rp - s.rp, t_con - s.con, t_av, t_res, t_rp, t_con,
      inc.id, p_actor, p_root_cause, p_reference, 'integrity_fix:' || inc.id, w.environment);
  UPDATE wa_wallets SET available_mr = t_av, reserved_mr = t_res, refund_pending_mr = t_rp, consumed_mr = t_con,
         seq = v_seq, updated_at = now() WHERE tenant_id = inc.tenant_id;
  r := fn_wa_wallet_rebuild(inc.tenant_id);
  IF NOT (r->>'ok')::boolean THEN
    RAISE EXCEPTION 'WA_INCIDENT_NOT_RESOLVED: verification still fails after the fix: %', r;
  END IF;
  after := (SELECT to_jsonb(x) FROM wa_wallets x WHERE tenant_id = inc.tenant_id);
  UPDATE wa_wallets SET integrity_hold = false WHERE tenant_id = inc.tenant_id;
  UPDATE wa_wallet_incidents SET status = 'resolved', root_cause = p_root_cause, reference = p_reference,
         before_values = to_jsonb(w), after_values = after, resolved_by = p_actor, resolved_at = now()
   WHERE id = inc.id;
  PERFORM fn_wa__audit('incident', inc.id::text, to_jsonb(w), after, p_actor, p_root_cause, p_reference);
  RETURN r;
END $$;

-- ===========================================================================
-- grants: service_role only
-- ===========================================================================
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_wa\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', f.sig);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', f.sig);
    END IF;
    -- internal helpers and trigger functions are reached only from inside the SECURITY DEFINER
    -- functions (owner context): NO role, not even service_role, may call them directly
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      IF f.sig::text ~ '^fn_wa__' OR f.sig::text ~ '^fn_wa_(append_only|rates_guard|ledger_guard)\(' THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', f.sig);
      ELSE
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ROLLBACK (down): DROP FUNCTION fn_wa_* (all signatures above). Tables are untouched.
