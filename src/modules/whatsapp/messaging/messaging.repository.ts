import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../../shared/supabase/supabase.module';
import { mapWaError } from '../whatsapp-errors';

export interface PrepareResult {
  proceed: boolean;
  status: string;
  reason?: string;
  message_id?: string;
  to?: string;
  template?: string;
  language?: string;
  vars?: Record<string, unknown>;
  phone_number_id?: string;
  provider?: string;
  environment?: string;
}

/** RPC layer over the 351 messaging functions. The API role can only SELECT wa_* tables. */
@Injectable()
export class MessagingRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  async rpc<T = unknown>(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const res = await this.supabase.rpc(fn, args);
    if (res.error) throw mapWaError(res.error);
    return res.data as T;
  }

  private async select<T>(
    q: PromiseLike<{ data: unknown; error: { message?: string } | null }>,
  ): Promise<T> {
    const { data, error } = await q;
    if (error) throw mapWaError(error);
    return data as T;
  }

  createMessage(args: {
    tenantId: string;
    branchId: string | null;
    activity: string | null;
    eventKey: string;
    entity: string;
    entityId: string | null;
    occurrenceRef: string;
    phone: string | null;
    vars: Record<string, unknown>;
    language?: 'ar' | 'en';
  }) {
    return this.rpc<{
      created: boolean;
      id?: string;
      duplicate?: boolean;
      skipped?: string;
      status?: string;
    }>('fn_wa_message_create', {
      p_tenant: args.tenantId,
      p_branch: args.branchId,
      p_activity: args.activity,
      p_event_key: args.eventKey,
      p_entity: args.entity,
      p_entity_id: args.entityId,
      p_occurrence_ref: args.occurrenceRef,
      p_phone: args.phone,
      p_vars: args.vars,
      p_language: args.language ?? 'ar',
    });
  }

  prepare(messageId: string) {
    return this.rpc<PrepareResult>('fn_wa_message_prepare', {
      p_message: messageId,
    });
  }

  attemptStart(messageId: string) {
    return this.rpc<string | null>('fn_wa_message_attempt_start', {
      p_message: messageId,
    });
  }

  attemptResult(
    attemptId: string,
    outcome: string,
    providerMessageId: string | null,
    error: string | null,
  ) {
    return this.rpc<string>('fn_wa_message_attempt_result', {
      p_attempt: attemptId,
      p_outcome: outcome,
      p_provider_message_id: providerMessageId,
      p_error: error,
    });
  }

  ingest(
    provider: 'fake' | 'meta',
    eventKey: string,
    payload: Record<string, unknown>,
  ) {
    return this.rpc<string>('fn_wa_webhook_ingest', {
      p_provider: provider,
      p_event_key: eventKey,
      p_payload: payload,
    });
  }

  reconcileTick() {
    return this.rpc<{
      lost: number;
      under_review: number;
      inbox_processed: number;
      dispatch: string[];
    }>('fn_wa_reconcile_tick', {});
  }

  enqueueReminders(hoursAhead: number) {
    return this.rpc<number>('fn_wa_enqueue_reminders', {
      p_hours_ahead: hoursAhead,
    });
  }

  consentSet(
    tenantId: string,
    phone: string,
    granted: boolean,
    source: string,
    actorId: string | null,
  ) {
    return this.rpc('fn_wa_consent_set', {
      p_tenant: tenantId,
      p_phone: phone,
      p_granted: granted,
      p_source: source,
      p_actor: actorId,
    });
  }

  consent(tenantId: string, phoneE164: string) {
    return this.select<Record<string, unknown> | null>(
      this.supabase
        .from('wa_consents')
        .select(
          'phone_e164, status, source, captured_at, revoked_at, revoke_source',
        )
        .eq('tenant_id', tenantId)
        .eq('phone_e164', phoneE164)
        .maybeSingle(),
    );
  }

  eventSet(
    tenantId: string,
    eventKey: string,
    enabled: boolean,
    actorId: string,
  ) {
    return this.rpc('fn_wa_tenant_event_set', {
      p_tenant: tenantId,
      p_event_key: eventKey,
      p_enabled: enabled,
      p_actor: actorId,
    });
  }

  catalog() {
    return this.select<
      {
        event_key: string;
        activity_codes: string[];
        default_enabled: boolean;
        template_key: string;
      }[]
    >(
      this.supabase
        .from('wa_event_catalog')
        .select(
          'event_key, activity_codes, default_enabled, template_key, body_ar, body_en',
        )
        .eq('is_active', true)
        .eq('has_source', true), // events with no real source are never offered
    );
  }

  tenantEvents(tenantId: string) {
    return this.select<{ event_key: string; enabled: boolean }[]>(
      this.supabase
        .from('wa_tenant_events')
        .select('event_key, enabled')
        .eq('tenant_id', tenantId),
    );
  }

  account(tenantId: string) {
    // token_enc is NEVER selected
    return this.select<Record<string, unknown> | null>(
      this.supabase
        .from('wa_accounts')
        .select(
          'id, provider, environment, onboarding_mode, link_status, display_phone, verified_name, name_status, phone_status, quality, enabled, admin_suspended, last_error, connected_at',
        )
        .eq('tenant_id', tenantId)
        .is('deleted_at', null)
        .maybeSingle(),
    );
  }

  accountState(tenantId: string) {
    return this.rpc<string>('fn_wa_account_state', { p_tenant: tenantId });
  }

  accountUpdate(
    tenantId: string,
    patch: Record<string, unknown>,
    actorId: string,
    reason: string,
  ) {
    return this.rpc('fn_wa_account_update', {
      p_tenant: tenantId,
      p_patch: patch,
      p_actor: actorId,
      p_reason: reason,
    });
  }

  connectFake(
    tenantId: string,
    displayPhone: string,
    name: string,
    actorId: string,
  ) {
    return this.rpc('fn_wa_account_connect_fake', {
      p_tenant: tenantId,
      p_display_phone: displayPhone,
      p_name: name,
      p_actor: actorId,
    });
  }

  messages(
    tenantId: string,
    opts: { branchId: string | null; status?: string; limit: number },
  ) {
    let q = this.supabase
      .from('wa_messages')
      .select(
        'id, branch_id, event_key, entity, entity_id, to_phone, delivery_status, block_reason, billing_status, evidence_is_test, attempts, created_at, accepted_at, delivered_at, read_at, failed_at, settled_at',
      )
      .eq('tenant_id', tenantId);
    if (opts.branchId) q = q.eq('branch_id', opts.branchId);
    if (opts.status) q = q.eq('delivery_status', opts.status);
    return this.select<Record<string, unknown>[]>(
      q.order('created_at', { ascending: false }).limit(opts.limit),
    );
  }

  customerPhone(tenantId: string, customerId: string) {
    return this.select<{ phone: string | null } | null>(
      this.supabase
        .from('customers')
        .select('phone')
        .eq('tenant_id', tenantId)
        .eq('id', customerId)
        .maybeSingle(),
    );
  }

  tenantName(tenantId: string) {
    return this.select<{ name: string } | null>(
      this.supabase
        .from('tenants')
        .select('name')
        .eq('id', tenantId)
        .maybeSingle(),
    );
  }
}
