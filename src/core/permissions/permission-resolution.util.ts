import { ForbiddenException, Logger } from '@nestjs/common';
import { PermissionsService } from './permissions.service';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import {
  combinePermissionDecision,
  enforceHybridPermissions,
  permissionBypass,
} from './permission-decision';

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
// The rules themselves live in ./permission-decision (pure, shared with the
// batch path PermissionsService.resolveForUsers) — this function only fetches.

async function safeHasPermissionForUser(
  permissionsService: PermissionsService,
  logger: Logger,
  userId: string,
  permissionKey: string,
  tenantId?: string | null,
  token?: string | null,
): Promise<boolean | null> {
  try {
    return await permissionsService.hasPermissionForUser(
      userId,
      permissionKey,
      tenantId,
      token,
    );
  } catch (err) {
    logger.error(
      `[ShadowMode] hasPermissionForUser threw for user=${userId} key=${permissionKey}: ${err instanceof Error ? err.message : err}`,
    );
    // Hardening 2026-12-01: when hybrid is ENFORCED, its decision (user DENY
    // overrides included) is the authoritative one. Falling back to legacy here
    // ignored every user DENY whenever the hybrid read failed (fail-open), so
    // the error is propagated (503 for PermissionUnavailableError). In shadow
    // mode legacy stays authoritative, exactly as before.
    if (enforceHybridPermissions()) throw err;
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

  // A deactivated / deleted / moved user is refused even while its JWT is still
  // valid (up to JWT_EXPIRES_IN). Runs BEFORE the bypass rules: a deactivated
  // superadmin is refused too. Unreadable => PermissionUnavailableError (503).
  // One revision token per request, read BEFORE any permission data and shared
  // by the three checks below (3 -> 2 round trips on a warm cache, same fence).
  const token = await permissionsService.revisionToken(user.tenant_id);
  if (!(await permissionsService.isUserActive(user.sub, user.tenant_id, token)))
    return false;

  // Superadmin, then the internal QA/demo tenant (OUTSIDE production only, see
  // core/security/qa-tenant.ts) bypass all permission checks. user comes from a
  // verified JWT.
  if (permissionBypass(roles, user.tenant_id)) return true;

  const [legacyGranted, hybridGranted] = await Promise.all([
    permissionsService.hasPermission(
      user.role,
      requiredPermission,
      user.tenant_id,
      token,
    ),
    safeHasPermissionForUser(
      permissionsService,
      logger,
      user.sub,
      requiredPermission,
      user.tenant_id,
      token,
    ),
  ]);

  return combinePermissionDecision(
    logger,
    user.sub,
    requiredPermission,
    user.tenant_id,
    legacyGranted,
    hybridGranted,
  );
}
