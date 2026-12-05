import { Inject, Injectable } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';
import { mapWaError } from './whatsapp-errors';

/**
 * Thin layer over the WhatsApp financial SQL functions (349). The database is the single write
 * path: the API role can only SELECT wa_* tables; every money movement is one function call.
 */
@Injectable()
export class WaWalletRepository {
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

  async rpcRow<T = Record<string, unknown>>(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const rows = await this.rpc<T[] | T>(fn, args);
    return Array.isArray(rows) ? rows[0] : rows;
  }

  private async select<T>(
    q: PromiseLike<{ data: unknown; error: { message?: string } | null }>,
  ): Promise<T> {
    const { data, error } = await q;
    if (error) throw mapWaError(error);
    return data as T;
  }

  wallet(tenantId: string) {
    return this.select<Record<string, unknown> | null>(
      this.supabase
        .from('wa_wallets')
        .select(
          'tenant_id, available_mr, reserved_mr, refund_pending_mr, consumed_mr, low_balance_threshold_mr, integrity_hold, environment, updated_at',
        )
        .eq('tenant_id', tenantId)
        .maybeSingle(),
    );
  }

  platform() {
    return this.select<Record<string, unknown>>(
      this.supabase.from('wa_platform').select('*').eq('id', 1).single(),
    );
  }

  packages(environment: string) {
    return this.select<Record<string, unknown>[]>(
      this.supabase
        .from('wa_packages')
        .select('id, code, name_ar, name_en, price_mr, credit_mr, sort_order')
        .eq('environment', environment)
        .eq('is_active', true)
        .is('deleted_at', null)
        .order('sort_order'),
    );
  }

  effectiveRate(environment: string, country: string, category: string) {
    return this.rpcRow<{ id: string | null; sell_price_mr: number | null }>(
      'fn_wa_rate_effective',
      { p_environment: environment, p_country: country, p_category: category },
    );
  }

  purchases(tenantId: string) {
    return this.select<Record<string, unknown>[]>(
      this.supabase
        .from('wa_purchases')
        .select(
          'id, branch_id, package_id, price_mr, vat_amount_mr, total_mr, credit_mr, status, provider, paid_at, created_at, environment',
        )
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(200),
    );
  }

  purchase(tenantId: string, id: string) {
    return this.select<Record<string, any> | null>(
      this.supabase
        .from('wa_purchases')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('id', id)
        .maybeSingle(),
    );
  }

  refunds(tenantId: string) {
    return this.select<Record<string, unknown>[]>(
      this.supabase
        .from('wa_refunds')
        .select(
          'id, amount_mr, status, flags, created_at, decided_at, closed_at, wa_refund_allocations(id, purchase_id, amount_mr, gateway_amount_mr, status, resolved_at)',
        )
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(100),
    );
  }

  allocation(id: string) {
    return this.select<Record<string, any> | null>(
      this.supabase
        .from('wa_refund_allocations')
        .select('*')
        .eq('id', id)
        .maybeSingle(),
    );
  }

  /** usage per branch from message reservations (the financial record of each message) */
  usage(tenantId: string, from: string, to: string, branchId: string | null) {
    let q = this.supabase
      .from('wa_reservations')
      .select('branch_id, status, amount_mr, reconcile_credited_at')
      .eq('tenant_id', tenantId)
      .gte('reserved_at', from)
      .lt('reserved_at', to);
    if (branchId) q = q.eq('branch_id', branchId);
    return this.select<
      {
        branch_id: string | null;
        status: string;
        amount_mr: number;
        reconcile_credited_at: string | null;
      }[]
    >(q.limit(50000));
  }

  rates(environment: string) {
    return this.select<Record<string, unknown>[]>(
      this.supabase
        .from('wa_rates')
        .select('*')
        .eq('environment', environment)
        .order('effective_from', { ascending: false }),
    );
  }

  incidents(status?: string) {
    let q = this.supabase.from('wa_wallet_incidents').select('*');
    if (status) q = q.eq('status', status);
    return this.select<Record<string, unknown>[]>(
      q.order('detected_at', { ascending: false }).limit(200),
    );
  }

  reconciliation(status = 'open') {
    return this.select<Record<string, unknown>[]>(
      this.supabase
        .from('wa_reconciliation_items')
        .select('*')
        .eq('status', status)
        .order('created_at', { ascending: false })
        .limit(500),
    );
  }

  refundsForReview() {
    return this.select<Record<string, unknown>[]>(
      this.supabase
        .from('wa_refunds')
        .select('*, wa_refund_allocations(*)')
        .in('status', ['in_review', 'in_progress'])
        .order('created_at'),
    );
  }
}
