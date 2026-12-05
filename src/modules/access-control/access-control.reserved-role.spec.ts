import { ConflictException } from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { AccessControlService } from './access-control.service';
import { AccessControlRepository } from './access-control.repository';
import { PermissionsService } from '../../core/permissions/permissions.service';
import { AuditService } from '../../core/audit/audit.service';
import { TenantContext } from '../../core/tenant/tenant-context';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

// Migration 324 (WP-A, trigger trg_roles_reserved_name_guard): the DB refuses a tenant role named like a
// system role (SQLSTATE 23514, message "Role name "x" is reserved for system roles and cannot be used by a
// tenant role"). The API turns that into a 409, like a duplicate name.
const insertFails = (error: { code: string; message: string }) =>
  ({
    from: () => ({
      insert: () => ({
        select: () => ({
          single: () => Promise.resolve({ data: null, error }),
        }),
      }),
    }),
  }) as unknown as SupabaseClient;

const build = (error: { code: string; message: string }) =>
  new AccessControlService(
    new AccessControlRepository(insertFails(error)),
    {} as PermissionsService,
    { log: jest.fn() } as unknown as AuditService,
  );

const tenant = { tenantId: 't1' } as TenantContext;
const actor = { sub: 'u1', role: 'owner', tenant_id: 't1' } as JwtPayload;

describe('createRole: reserved system role names', () => {
  it('maps the 324 trigger error to 409 with a clear message', async () => {
    const svc = build({
      code: '23514',
      message:
        'Role name "owner" is reserved for system roles and cannot be used by a tenant role',
    });
    const p = svc.createRole('owner', null, tenant, actor);
    await expect(p).rejects.toBeInstanceOf(ConflictException);
    await expect(p).rejects.toThrow(/reserved for a system role/);
  });

  it('an unrelated check violation is not mislabelled', async () => {
    const svc = build({ code: '23514', message: 'some other check failed' });
    await expect(
      svc.createRole('x', null, tenant, actor),
    ).rejects.not.toBeInstanceOf(ConflictException);
  });

  it('the duplicate-name mapping is unchanged', async () => {
    const svc = build({ code: '23505', message: 'duplicate key value' });
    await expect(svc.createRole('x', null, tenant, actor)).rejects.toThrow(
      /already exists/,
    );
  });
});
