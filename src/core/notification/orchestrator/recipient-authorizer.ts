import { Injectable, Logger } from '@nestjs/common';
import { PermissionsService } from '../../permissions/permissions.service';
import { resolveUserPermission } from '../../permissions/permission-resolution.util';
import type { JwtPayload } from '../../../shared/types/jwt-payload.type';
import type { RecipientAuthorizer } from './notify.types';

/**
 * Recipient permission = EXACTLY what Sefay enforces on an HTTP request for that user (PermissionGuard's
 * single decision path: system + custom roles, tenant_role_permissions, user grant/deny overrides, owner rule,
 * hybrid flag). No parallel permission engine.
 */
@Injectable()
export class PermissionEngineAuthorizer implements RecipientAuthorizer {
  private readonly logger = new Logger(PermissionEngineAuthorizer.name);

  constructor(private readonly permissions: PermissionsService) {}

  can(
    user: { id: string; role: string; roles: string[]; tenantId: string },
    permission: string,
  ): Promise<boolean> {
    const payload = {
      sub: user.id,
      role: user.role,
      roles: user.roles.length ? user.roles : [user.role],
      tenant_id: user.tenantId,
    } as JwtPayload;
    return resolveUserPermission(
      this.permissions,
      this.logger,
      payload,
      permission,
    );
  }
}
