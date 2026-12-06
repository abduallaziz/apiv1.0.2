import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { UsersService } from './users.service';

const TENANT = { tenantId: 't1' } as any;

function setup(opts: {
  count: number;
  userRole?: string;
  legacyRole?: { id: string; name: string } | null;
  insertImpl?: (u: string, r: string, p: boolean) => Promise<void>;
}) {
  const repo = {
    findById: jest.fn().mockResolvedValue({
      data: { id: 'u1', role: opts.userRole ?? 'cashier' },
      error: null,
    }),
    findAccessibleRole: jest
      .fn()
      .mockResolvedValue({ id: 'custom', tenant_id: 't1', name: 'Custom' }),
    countUserRoles: jest.fn().mockResolvedValue(opts.count),
    findSystemRoleByName: jest
      .fn()
      .mockResolvedValue(
        opts.legacyRole === undefined
          ? { id: 'sys-cashier', name: 'cashier' }
          : opts.legacyRole,
      ),
    insertUserRole: jest.fn(opts.insertImpl ?? (() => Promise.resolve())),
  };
  const perms = { invalidateUserPermissions: jest.fn() };
  const audit = { log: jest.fn() };
  const svc = new UsersService(
    repo as any,
    audit as any,
    {} as any,
    {} as any,
    perms as any,
    {} as any,
  );
  return { svc, repo, perms };
}

describe('UsersService.addRole', () => {
  it('legacy user (0 rows): creates primary from users.role, then adds custom as secondary', async () => {
    const { svc, repo } = setup({ count: 0 });
    await svc.addRole('u1', 'custom', TENANT, 'actor');
    expect(repo.insertUserRole.mock.calls).toEqual([
      ['u1', 'sys-cashier', true],
      ['u1', 'custom', false],
    ]);
  });

  it('user with existing rows: only inserts the new role as secondary', async () => {
    const { svc, repo } = setup({ count: 1 });
    await svc.addRole('u1', 'custom', TENANT, 'actor');
    expect(repo.findSystemRoleByName).not.toHaveBeenCalled();
    expect(repo.insertUserRole.mock.calls).toEqual([['u1', 'custom', false]]);
  });

  it('legacy user adding their own users.role: single primary row, no duplicate', async () => {
    const { svc, repo } = setup({
      count: 0,
      legacyRole: { id: 'custom', name: 'cashier' },
    });
    await svc.addRole('u1', 'custom', TENANT, 'actor');
    expect(repo.insertUserRole.mock.calls).toEqual([['u1', 'custom', true]]);
  });

  it('legacy user whose primary role cannot be resolved: refuses, inserts nothing', async () => {
    const { svc, repo } = setup({ count: 0, legacyRole: null });
    await expect(svc.addRole('u1', 'custom', TENANT, 'actor')).rejects.toThrow(
      InternalServerErrorException,
    );
    expect(repo.insertUserRole).not.toHaveBeenCalled();
  });

  it('duplicate role still maps to Conflict', async () => {
    const { svc } = setup({
      count: 1,
      insertImpl: () => Promise.reject({ code: '23505' }),
    });
    await expect(svc.addRole('u1', 'custom', TENANT, 'actor')).rejects.toThrow(
      ConflictException,
    );
  });

  it('unknown role id: NotFound before any write', async () => {
    const { svc, repo } = setup({ count: 0 });
    repo.findAccessibleRole.mockResolvedValue(null);
    await expect(svc.addRole('u1', 'x', TENANT, 'actor')).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.insertUserRole).not.toHaveBeenCalled();
  });

  it('invalidates the permission cache after a successful add', async () => {
    const { svc, perms } = setup({ count: 0 });
    await svc.addRole('u1', 'custom', TENANT, 'actor');
    expect(perms.invalidateUserPermissions).toHaveBeenCalledWith('u1', 't1');
  });
});
