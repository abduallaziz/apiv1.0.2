import type { Logger } from '@nestjs/common';
import { isQaTenant } from '../security/qa-tenant';

// Pure permission rules shared by EVERY resolution path — the single-user path
// (PermissionsService.hasPermission / hasPermissionForUser + resolveUserPermission,
// i.e. PermissionGuard on every HTTP route) and the batch path
// (PermissionsService.resolveForUsers). Extracted verbatim from those paths
// (Notification Performance P1, 2026-11-30) so the batch path can never carry
// a second copy of the rules. No I/O here: callers fetch, these functions decide.

export type TenantRoleOverride = {
  permission_key: string;
  is_granted: boolean;
};
export type UserPermissionOverride = {
  permission_key: string;
  action: 'GRANT' | 'DENY';
};

// S5 Stage B: tenant_role_permissions applied per key on top of the global
// role_permissions base (is_granted=true adds, false removes). Zero override rows
// returns the global list itself, unchanged.
export function mergeRoleGrants(
  globalKeys: string[],
  overrides: TenantRoleOverride[],
): string[] {
  if (overrides.length === 0) return globalKeys;
  const merged = new Set(globalKeys);
  for (const override of overrides) {
    if (override.is_granted) merged.add(override.permission_key);
    else merged.delete(override.permission_key);
  }
  return Array.from(merged);
}

// Multi-role union + Phase B user overrides (GRANT adds, DENY removes — DENY
// wins over every role grant because it is applied after the union).
export function mergeUserGrants(
  roleGrantLists: Iterable<Iterable<string>>,
  overrides: UserPermissionOverride[],
): Set<string> {
  const merged = new Set<string>();
  for (const keys of roleGrantLists) for (const k of keys) merged.add(k);
  for (const o of overrides) {
    if (o.action === 'GRANT') merged.add(o.permission_key);
    else merged.delete(o.permission_key);
  }
  return merged;
}

// PermissionGuard's bypasses, in its order: superadmin, then the internal QA
// tenant (outside production only — see core/security/qa-tenant.ts).
export function permissionBypass(
  roles: string[],
  tenantId: string | null | undefined,
): boolean {
  if (roles.includes('superadmin')) return true;
  if (isQaTenant(tenantId)) return true;
  return false;
}

export function enforceHybridPermissions(): boolean {
  return process.env.ENFORCE_HYBRID_PERMISSIONS === 'true';
}

// Legacy (single role) vs hybrid (multi-role + user overrides) decision: shadow
// mode logs a divergence and keeps legacy; ENFORCE_HYBRID_PERMISSIONS=true uses
// hybrid unless it could not be computed (null).
export function combinePermissionDecision(
  logger: Logger,
  userId: string,
  requiredPermission: string,
  tenantId: string | null | undefined,
  legacyGranted: boolean,
  hybridGranted: boolean | null,
): boolean {
  if (hybridGranted !== null && hybridGranted !== legacyGranted) {
    logger.warn(
      `[ShadowMode] Permission divergence: user=${userId} key=${requiredPermission} ` +
        `tenant=${tenantId ?? 'null'} legacy=${legacyGranted} hybrid=${hybridGranted}`,
    );
  }

  return enforceHybridPermissions() && hybridGranted !== null
    ? hybridGranted
    : legacyGranted;
}
