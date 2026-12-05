import { Injectable } from '@nestjs/common';
import { ScopedRepository } from '../../../core/tenant/scoped.repository';
import { SupabaseClient } from '@supabase/supabase-js';
import { TenantContext } from '../../../core/tenant/tenant.context';
import {
  branchStamp,
  withBranch,
} from '../../../core/tenant/branch-scope-id.util';

@Injectable()
export class CategoriesRepository extends ScopedRepository {
  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  /** Select builder scoped to the tenant and (under isolation) to the branch. */
  private scoped(table: string, tenantId: string, branchId?: string | null) {
    return withBranch(this.scopedQuery(table, this.ctx(tenantId)), branchId);
  }

  private ctx(tenantId: string): TenantContext {
    return { tenantId } as TenantContext;
  }

  async findAll(tenantId: string, type?: string, branchId?: string | null) {
    let query = this.scoped('categories', tenantId, branchId)
      .select('id, name, type, is_active, created_at, sort_order')
      .eq('is_active', true)
      .order('sort_order')
      .order('created_at');

    if (type) {
      query = query.eq('type', type);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data;
  }

  async findById(id: string, tenantId: string, branchId?: string | null) {
    const { data, error } = await this.scoped('categories', tenantId, branchId)
      .select('id, name, type, is_active, created_at, sort_order')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  /**
   * An ACTIVE category with this name (case-insensitive, matched literally) in
   * the same tenant — and branch, under isolation. Used to refuse duplicates:
   * branch publishing matches categories by name, so two with one name would
   * be merged ambiguously.
   */
  async findActiveByName(
    tenantId: string,
    name: string,
    branchId?: string | null,
    excludeId?: string,
  ): Promise<{ id: string } | null> {
    let query = this.scoped('categories', tenantId, branchId)
      .select('id')
      .eq('is_active', true)
      // Escape % _ \ so the name is compared literally.
      .ilike(
        'name',
        name.replace(/[\\%_]/g, (c) => `\\${c}`),
      )
      .limit(1);
    if (excludeId) query = query.neq('id', excludeId);
    const { data, error } = await query;
    if (error) throw error;
    return data?.[0] ?? null;
  }

  async create(
    tenantId: string,
    payload: Record<string, unknown>,
    branchId?: string | null,
  ) {
    const { data: last } = await this.scoped('categories', tenantId, branchId)
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1);
    const nextOrder = ((last?.[0]?.sort_order as number | undefined) ?? 0) + 1;
    const { data, error } = await this.supabase
      .from('categories')
      .insert({
        ...payload,
        sort_order: nextOrder,
        tenant_id: tenantId,
        ...branchStamp(branchId),
        is_active: true,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async update(id: string, tenantId: string, payload: Record<string, unknown>) {
    const { data, error } = await this.supabase
      .from('categories')
      .update(payload)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async hasLinkedItems(id: string, tenantId: string): Promise<boolean> {
    const { count, error } = await this.supabase
      .from('items')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', id)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null);
    if (error) throw error;
    return (count ?? 0) > 0;
  }

  async softDelete(id: string, tenantId: string) {
    const { error } = await this.supabase
      .from('categories')
      .update({ is_active: false })
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }

  /** Ids of active categories in scope that match the given ids. */
  async findActiveIdsIn(
    tenantId: string,
    ids: string[],
    branchId?: string | null,
  ): Promise<string[]> {
    const { data, error } = await this.scoped('categories', tenantId, branchId)
      .select('id')
      .eq('is_active', true)
      .in('id', ids);
    if (error) throw error;
    return (data ?? []).map((r: { id: string }) => r.id);
  }

  async setSortOrder(tenantId: string, id: string, sortOrder: number) {
    const { error } = await this.supabase
      .from('categories')
      .update({ sort_order: sortOrder })
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }
}
