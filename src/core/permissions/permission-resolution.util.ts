import { ForbiddenException, Logger } from '@nestjs/common';
import { PermissionsService } from './permissions.service';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { isQaTenant } from '../security/qa-tenant';
import { enforceHybridPermissions } from './permission-enforcement.flag';

// Single source of truth for "is this authenticated user allowed
// requiredPermission" — extracted verbatim from PermissionGuard.canActivate
// (byte-identical decision logic, not a reimplementation) so PermissionGuard
// (every HTTP route) and ActionExecutorService (#21 Phase 7 authorization
// patch — scan-triggered actions, which never go through an HTTP route/
// guard at all) make this decision through exactly one code path. Adding a
// second caller must never mean a second copy of superadmin/test-tenant
// bypass rules, the owner force-true rule (still inside PermissionsService.
// hasPermission itself, untouched), or the shadow-mode hybrid-permission
// comparison — all of that stays exactly as it already was.

async function safeHasPermissionForUser(
  permissionsService: PermissionsService,
  logger: Logger,
  userId: string,
  permissionKey: string,
  tenantId?: string | null,
  primaryRole?: string | null,
): Promise<boolean | null> {
  try {
    return await permissionsService.hasPermissionForUser(
      userId,
      permissionKey,
      tenantId,
      primaryRole,
    );
  } catch (err) {
    logger.error(
      `[ShadowMode] hasPermissionForUser threw for user=${userId} key=${permissionKey}: ${err instanceof Error ? err.message : err}`,
    );
    return null;
  }
}

export async function resolveUserPermission(
  permissionsService: PermissionsService,
  logger: Logger,
  user: JwtPayload | undefined,
  requiredPermission: string,
): Promise<boolean> {
  if (!user) throw new ForbiddenException('No authenticated user');

  const roles: string[] = Array.isArray(user.roles)
    ? user.roles
    : user.role
      ? [user.role]
      : [];

  // Superadmin bypasses all permission checks
  if (roles.includes('superadmin')) return true;

  // Internal QA/demo tenant bypasses permission checks OUTSIDE production only
  // (see core/security/qa-tenant.ts). user comes from a verified JWT.
  if (isQaTenant(user.tenant_id)) return true;

  const [legacyGranted, hybridGranted] = await Promise.all([
    permissionsService.hasPermission(
      user.role,
      requiredPermission,
      user.tenant_id,
    ),
    safeHasPermissionForUser(
      permissionsService,
      logger,
      user.sub,
      requiredPermission,
      user.tenant_id,
      user.role,
    ),
  ]);

  if (hybridGranted !== null && hybridGranted !== legacyGranted) {
    logger.warn(
      `[ShadowMode] Permission divergence: user=${user.sub} key=${requiredPermission} ` +
        `tenant=${user.tenant_id ?? 'null'} legacy=${legacyGranted} hybrid=${hybridGranted}`,
    );
  }

  if (enforceHybridPermissions()) {
    // Hybrid is the enforced source. If it could not be computed, fail closed:
    // falling back to legacy could grant a key a per-user DENY removes.
    if (hybridGranted === null) {
      logger.error(
        `[Permissions] hybrid enforced but unresolved, denying user=${user.sub} key=${requiredPermission}`,
      );
      return false;
    }
    return hybridGranted;
  }
  return legacyGranted;
}
