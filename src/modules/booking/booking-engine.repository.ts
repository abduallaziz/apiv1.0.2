import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';
import { mapBookingError } from './booking-errors';

export interface BookingFlags {
  tenant_id: string;
  booking_engine_enabled: boolean;
  engine_activated_at: string | null;
  legacy_release_on_checkout: boolean;
  guard_mode: 'off' | 'warn' | 'enforce';
}

// PostgREST / Postgres codes for "the booking tables are not deployed yet" (stage B: code shipped
// before migrations 340–346). Only these mean "not activated"; any other error is raised.
const NOT_DEPLOYED = new Set(['PGRST205', '42P01', 'PGRST202', '42883']);

/** Thin RPC layer over the booking engine SQL functions (342). The DB is the single write path. */
@Injectable()
export class BookingEngineRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  async rpc<T = unknown>(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const res = await this.supabase.rpc(fn, args);
    if (res.error) throw mapBookingError(res.error);
    return res.data as T;
  }

  async rpcRow<T = Record<string, unknown>>(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const rows = await this.rpc<T[] | T>(fn, args);
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async flags(tenantId: string): Promise<BookingFlags | null> {
    const { data, error } = await this.supabase
      .from('booking_tenant_flags')
      .select(
        'tenant_id, booking_engine_enabled, engine_activated_at, legacy_release_on_checkout, guard_mode',
      )
      .eq('tenant_id', tenantId)
      .maybeSingle<BookingFlags>();
    if (error) {
      if (NOT_DEPLOYED.has(error.code ?? '')) return null;
      throw error;
    }
    return data;
  }

  /** Activated (permanent, §9.1): legacy endpoints must go through the engine functions. */
  async isActivated(tenantId: string | null): Promise<boolean> {
    if (!tenantId) return false;
    return !!(await this.flags(tenantId))?.engine_activated_at;
  }

  async activatedTenantIds(): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('booking_tenant_flags')
      .select('tenant_id')
      .not('engine_activated_at', 'is', null);
    if (error) {
      if (NOT_DEPLOYED.has(error.code ?? '')) return [];
      throw error;
    }
    return (data ?? []).map((r: { tenant_id: string }) => r.tenant_id);
  }

  async resourceIdForTable(
    tenantId: string,
    tableId: string,
  ): Promise<{ id: string; branch_id: string; activity_code: string } | null> {
    const { data, error } = await this.supabase
      .from('booking_resources')
      .select('id, branch_id, activity_code')
      .eq('tenant_id', tenantId)
      .eq('table_id', tableId)
      .is('deleted_at', null)
      .maybeSingle<{ id: string; branch_id: string; activity_code: string }>();
    if (error) throw error;
    return data;
  }

  /** Active session currently occupying a table (activated tenants), or null. */
  async activeSessionForTable(
    tenantId: string,
    tableId: string,
  ): Promise<string | null> {
    const res = await this.resourceIdForTable(tenantId, tableId);
    if (!res) return null;
    const { data, error } = await this.supabase
      .from('booking_assignments')
      .select('session_id, booking_sessions!inner(status)')
      .eq('tenant_id', tenantId)
      .eq('resource_id', res.id)
      .eq('kind', 'occupied')
      .is('released_at', null)
      .eq('booking_sessions.status', 'active')
      .limit(1);
    if (error) throw error;
    return (
      (data?.[0] as { session_id: string } | undefined)?.session_id ?? null
    );
  }

  async entityBranch(
    table:
      | 'table_reservations'
      | 'waitlist_entries'
      | 'booking_sessions'
      | 'booking_resources',
    id: string,
    tenantId: string,
  ): Promise<string | null | undefined> {
    const { data, error } = await this.supabase
      .from(table)
      .select('branch_id')
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle<{ branch_id: string | null }>();
    if (error) throw error;
    return data ? data.branch_id : undefined; // undefined = not found
  }

  async board(tenantId: string, branchId: string, since?: string) {
    const sel = (t: string, cols: string) => {
      const q = this.supabase
        .from(t)
        .select(cols)
        .eq('tenant_id', tenantId)
        .eq('branch_id', branchId);
      return q;
    };
    const resources = sel(
      'booking_resources',
      'id, activity_code, type_code, kind, name, capacity, table_id, user_id, enabled',
    )
      .is('deleted_at', null)
      .order('name');
    const sessions = sel(
      'booking_sessions',
      'id, activity_code, source, status, order_id, reservation_id, waitlist_id, party_size, started_at',
    ).eq('status', 'active');
    const assignments = sel(
      'booking_assignments',
      'id, resource_id, kind, session_id, reservation_id, waitlist_id, period',
    ).is('released_at', null);
    let reservations = sel(
      'table_reservations',
      'id, table_id, activity_code, customer_name, customer_phone, party_size, start_at, end_at, status, notes, session_id, version, checked_in_at',
    )
      .is('deleted_at', null)
      .gte('end_at', new Date(Date.now() - 6 * 3600_000).toISOString())
      .order('start_at');
    let waitlist = sel(
      'waitlist_entries',
      'id, activity_code, number, customer_name, customer_phone, party_size, preferred_kind, status, called_at, call_deadline, queue_key, table_id, session_id, version, created_at',
    )
      .is('deleted_at', null)
      .in('status', ['waiting', 'called', 'no_show'])
      .order('queue_key');
    if (since) {
      reservations = reservations.gte('updated_at', since);
      waitlist = waitlist.gte('updated_at', since);
    }
    const [r, s, a, rv, w] = await Promise.all([
      resources,
      sessions,
      assignments,
      reservations,
      waitlist,
    ]);
    for (const x of [r, s, a, rv, w]) if (x.error) throw x.error;
    return {
      resources: r.data,
      sessions: s.data,
      assignments: a.data,
      reservations: rv.data,
      waitlist: w.data,
      server_time: new Date().toISOString(),
    };
  }

  async settingsRows(tenantId: string, branchId: string | null) {
    const { data, error } = await this.supabase
      .from('booking_settings')
      .select(
        'branch_id, no_show_minutes, call_response_minutes, cleaning_minutes, reservation_minutes, hold_minutes, updated_at',
      )
      .eq('tenant_id', tenantId)
      .or(
        branchId
          ? `branch_id.is.null,branch_id.eq.${branchId}`
          : 'branch_id.is.null',
      );
    if (error) throw error;
    return data ?? [];
  }

  async upsertSettings(
    tenantId: string,
    branchId: string | null,
    values: Record<string, number | null>,
    actorId: string,
  ) {
    let q = this.supabase
      .from('booking_settings')
      .select('id')
      .eq('tenant_id', tenantId);
    q = branchId ? q.eq('branch_id', branchId) : q.is('branch_id', null);
    const { data: existing, error: e1 } = await q.maybeSingle<{ id: string }>();
    if (e1) throw e1;
    const row = {
      ...values,
      updated_by: actorId,
      updated_at: new Date().toISOString(),
    };
    const res = existing
      ? await this.supabase
          .from('booking_settings')
          .update(row)
          .eq('id', existing.id)
      : await this.supabase
          .from('booking_settings')
          .insert({ tenant_id: tenantId, branch_id: branchId, ...row });
    if (res.error) throw mapBookingError(res.error);
  }
}
