import { Inject, Injectable, Logger } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { PermissionsService } from '../permissions/permissions.service';
import { resolveUserPermission } from '../permissions/permission-resolution.util';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { BranchAuthorizationService } from './branch-authorization.service';

/**
 * Who is asking to see an order (invoice / kitchen ticket), as the request knows it.
 * `isolatedBranchId` is the tenant context branch under branch isolation (null otherwise);
 * the user's own branch restriction comes from the token (`user.branch_id`).
 */
export interface InvoiceViewer {
  tenantId: string | null;
  userId: string;
  user: JwtPayload;
  isolatedBranchId: string | null;
}

/** The order columns the visibility decision needs. */
export interface ViewableOrder {
  /** When the loaded row carries it, it must be the viewer's tenant (defense in depth: repositories already filter by tenant). */
  tenant_id?: string | null;
  branch_id?: string | null;
  cashier_id?: string | null;
  table_id?: string | null;
}

/**
 * 'invoice': tenant -> branch -> ownership / invoice.view.all|branch / table exception.
 * 'branch' : tenant -> branch only (kitchen tickets: staff print their colleagues' orders).
 */
export type InvoiceViewMode = 'invoice' | 'branch';

export function toInvoiceViewer(
  tenant: {
    tenantId: string | null;
    branchId: string | null;
    isolated: boolean;
  },
  user: JwtPayload,
): InvoiceViewer {
  return {
    tenantId: tenant.tenantId,
    userId: user?.sub,
    user,
    isolatedBranchId:
      tenant.isolated && tenant.branchId ? tenant.branchId : null,
  };
}

/**
 * The single place that decides whether a user may see an order. Reused by every route that
 * prints or reads an invoice so the rules are never copied.
 *
 * Order of the checks (an earlier denial can never be overridden by a later permission):
 *  1. tenant (the order was loaded inside the caller's tenant; a missing tenant is denied)
 *  2. branch: a restricted user (users.branch_id) never leaves their branch, whatever permissions
 *     they hold (including invoice.view.all); only a central user reaches every branch. An order
 *     with no branch is never assigned to one: a restricted user sees it only if it is theirs.
 *  3. scope: owner of the order, invoice.view.all, invoice.view.branch, or the dine-in exception
 *     (table order + tables.manage + the order's branch is the user's authorized branch: their own
 *     branch, or for a central user the branch of their currently open shift).
 *
 * Any failure while reading permissions, branch or shift narrows access (returns false).
 */
@Injectable()
export class InvoiceViewScopeService {
  private readonly logger = new Logger(InvoiceViewScopeService.name);

  constructor(
    private readonly permissions: PermissionsService,
    private readonly branchAuthorization: BranchAuthorizationService,
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  async canView(
    viewer: InvoiceViewer,
    order: ViewableOrder | null | undefined,
    mode: InvoiceViewMode = 'invoice',
  ): Promise<boolean> {
    try {
      return await this.decide(viewer, order, mode);
    } catch (err) {
      this.logger.warn(
        `invoice view decision failed closed: ${err instanceof Error ? err.message : err}`,
      );
      return false;
    }
  }

  private async decide(
    viewer: InvoiceViewer,
    order: ViewableOrder | null | undefined,
    mode: InvoiceViewMode,
  ): Promise<boolean> {
    if (!order || !viewer?.tenantId || !viewer.userId) return false;
    if (order.tenant_id != null && order.tenant_id !== viewer.tenantId)
      return false;

    const userBranch = viewer.user?.branch_id ?? null;
    const contextBranch = viewer.isolatedBranchId;
    const orderBranch = order.branch_id ?? null;
    const isOwner = !!order.cashier_id && order.cashier_id === viewer.userId;

    // 2. branch
    if (orderBranch === null) {
      // never assigned to a branch automatically: a restricted user only sees their own legacy order
      if (userBranch !== null || contextBranch !== null) return isOwner;
    } else {
      if (contextBranch !== null && orderBranch !== contextBranch) return false;
      const access = await this.branchAuthorization.authorizeRecordAccess(
        {
          tenantId: viewer.tenantId,
          userId: viewer.userId,
          branchId: userBranch,
        },
        orderBranch,
      );
      if (!access.allowed) return false;
    }

    if (mode === 'branch') return true;

    // 3. scope
    if (isOwner) return true;
    if (await this.has(viewer, 'invoice.view.all')) return true;
    if (await this.has(viewer, 'invoice.view.branch')) return true;
    return this.tableException(viewer, order, orderBranch, userBranch);
  }

  /** A colleague's dine-in order, inside the branch the user is authorized for. */
  private async tableException(
    viewer: InvoiceViewer,
    order: ViewableOrder,
    orderBranch: string | null,
    userBranch: string | null,
  ): Promise<boolean> {
    if (!order.table_id || orderBranch === null) return false;
    if (!(await this.has(viewer, 'tables.manage'))) return false;
    // restricted: their own branch; central: the branch of their open shift (no shift, no exception)
    const authorized = userBranch ?? (await this.openShiftBranch(viewer));
    return authorized !== null && authorized === orderBranch;
  }

  private async has(viewer: InvoiceViewer, key: string): Promise<boolean> {
    try {
      return (
        (await resolveUserPermission(
          this.permissions,
          this.logger,
          viewer.user,
          key,
        )) === true
      );
    } catch {
      return false;
    }
  }

  private async openShiftBranch(viewer: InvoiceViewer): Promise<string | null> {
    try {
      const { data, error } = await this.supabase
        .from('shifts')
        .select('branch_id')
        .eq('tenant_id', viewer.tenantId)
        .eq('cashier_id', viewer.userId)
        .eq('status', 'open')
        .is('deleted_at', null)
        .order('opened_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      const row = data as { branch_id?: string | null };
      return row.branch_id ?? null;
    } catch {
      return null;
    }
  }
}
