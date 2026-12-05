import { Injectable, Inject } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../../shared/supabase/supabase.module';
import { Reservation, ReservationRow } from '../tables.types';

const SELECT =
  'id, table_id, customer_name, customer_phone, party_size, reservation_time, status, notes, created_at, tables(name)';

@Injectable()
export class ReservationsRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  private map(row: ReservationRow): Reservation {
    return { ...row, table_name: row.tables?.name ?? null, tables: undefined };
  }

  async findAll(
    tenantId: string,
    filters: { tableId?: string; from?: string; to?: string; status?: string },
    branchId?: string | null,
    excludeDeleted = false,
  ) {
    let q = this.supabase
      .from('table_reservations')
      .select(branchId ? SELECT.replace('tables(', 'tables!inner(') : SELECT)
      .eq('tenant_id', tenantId)
      .order('reservation_time', { ascending: true });
    // engine soft-deletes (phase 3). Only filtered for activated tenants: the column does not
    // exist before migration 341 (stage B), and legacy rows are never soft-deleted.
    if (excludeDeleted) q = q.is('deleted_at', null);
    // branch isolation: a reservation belongs to the branch of its table
    if (branchId) q = q.eq('tables.branch_id', branchId);
    if (filters.tableId) q = q.eq('table_id', filters.tableId);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.from) q = q.gte('reservation_time', filters.from);
    if (filters.to) q = q.lte('reservation_time', filters.to);

    const { data, error } = await q;
    if (error) throw error;
    return ((data ?? []) as unknown as ReservationRow[]).map((r) =>
      this.map(r),
    );
  }

  async findById(id: string, tenantId: string, branchId?: string | null, excludeDeleted = false) {
    let q = this.supabase
      .from('table_reservations')
      .select(branchId ? SELECT.replace('tables(', 'tables!inner(') : SELECT)
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (excludeDeleted) q = q.is('deleted_at', null);
    if (branchId) q = q.eq('tables.branch_id', branchId);
    const { data, error } = await q.maybeSingle();
    if (error) throw error;
    return data ? this.map(data as unknown as ReservationRow) : null;
  }

  /** Capacity of a live table of this tenant, or null when it does not exist. */
  async findTable(
    tableId: string,
    tenantId: string,
    branchId?: string | null,
  ): Promise<{ id: string; capacity: number | null } | null> {
    let q = this.supabase
      .from('tables')
      .select('id, capacity')
      .eq('id', tableId)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null);
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error } = await q.maybeSingle<{ id: string; capacity: number | null }>();
    if (error) throw error;
    return data;
  }

  /** Confirmed/seated bookings of a table inside [from, to] (double-booking check). */
  async countActiveInWindow(
    tenantId: string,
    tableId: string,
    from: string,
    to: string,
    excludeId?: string,
  ): Promise<number> {
    let q = this.supabase
      .from('table_reservations')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('table_id', tableId)
      .in('status', ['confirmed', 'seated'])
      .gte('reservation_time', from)
      .lte('reservation_time', to);
    if (excludeId) q = q.neq('id', excludeId);
    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  }

  async remove(id: string, tenantId: string) {
    const { error } = await this.supabase
      .from('table_reservations')
      .delete()
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }

  async tableBelongsToTenant(
    tableId: string,
    tenantId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('tables')
      .select('id')
      .eq('id', tableId)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    return !!data;
  }

  async create(tenantId: string, dto: object) {
    const { data, error } = await this.supabase
      .from('table_reservations')
      .insert({ tenant_id: tenantId, ...dto })
      .select(SELECT)
      .single();
    if (error) throw error;
    return this.map(data as unknown as ReservationRow);
  }

  async update(id: string, tenantId: string, dto: object) {
    const { data, error } = await this.supabase
      .from('table_reservations')
      .update(dto)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select(SELECT)
      .single();
    if (error) throw error;
    return this.map(data as unknown as ReservationRow);
  }
}
