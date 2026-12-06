import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

// GET /auth/me: base-role permissions are unchanged; keys granted through
// custom roles (user_roles / tenant_role_permissions) are unioned on top.

const USER = {
  id: 'user-1',
  name: 'Mohammed',
  email: 'm@test.com',
  role: 'none',
  tenant_id: 'tenant-a',
  is_active: true,
  created_at: '2026-01-01',
  branch_id: 'branch-a',
};

function build(opts: {
  user?: typeof USER | null;
  baseGrants?: string[];
  effective?: string[] | Error;
}) {
  const user = opts.user === undefined ? USER : opts.user;
  const supabase: any = {
    from: jest.fn((table: string) => {
      const chain: any = {
        select: jest.fn(() => chain),
        eq: jest.fn(() => chain),
        is: jest.fn(() => chain),
        single: jest.fn(() =>
          Promise.resolve({ data: user, error: user ? null : new Error('x') }),
        ),
        maybeSingle: jest.fn(() =>
          Promise.resolve({ data: null, error: null }),
        ),
        then: (resolve: (v: unknown) => unknown) =>
          resolve({
            data:
              table === 'role_permissions'
                ? (opts.baseGrants ?? []).map((permission_key) => ({
                    permission_key,
                  }))
                : [],
            error: null,
          }),
      };
      return chain;
    }),
  };
  const permissions = {
    getEffectiveKeysForUser: jest.fn(() =>
      opts.effective instanceof Error
        ? Promise.reject(opts.effective)
        : Promise.resolve(opts.effective ?? []),
    ),
  };
  const service = new AuthService(
    supabase,
    {} as any,
    {} as any,
    { getOrThrow: jest.fn(() => 'https://fake') } as any,
    {} as any,
    {} as any,
    permissions as any,
  );
  return { service, permissions };
}

describe('AuthService.me — custom role permissions', () => {
  it('base role none + custom role: returns the custom role keys', async () => {
    const { service, permissions } = build({
      effective: ['expenses.view', 'expenses.manage'],
    });
    const me = await service.me('user-1');
    expect(me.permissions.sort()).toEqual(['expenses.manage', 'expenses.view']);
    expect(permissions.getEffectiveKeysForUser).toHaveBeenCalledWith(
      'user-1',
      'tenant-a',
      'none',
    );
  });

  it('DENY wins: a key removed from the effective set is not re-added from the base role', async () => {
    const { service } = build({
      user: { ...USER, role: 'cashier' },
      baseGrants: ['pos.sell', 'orders.view'],
      effective: ['orders.view'],
    });
    const me = await service.me('user-1');
    expect(me.permissions).toEqual(['orders.view']);
  });

  it('system + custom role: effective set is returned as is', async () => {
    const { service } = build({
      user: { ...USER, role: 'cashier' },
      baseGrants: ['pos.sell'],
      effective: ['pos.sell', 'expenses.view'],
    });
    const me = await service.me('user-1');
    expect(me.permissions.sort()).toEqual(['expenses.view', 'pos.sell']);
  });

  it('owner: full effective set is returned', async () => {
    const { service } = build({
      user: { ...USER, role: 'owner' },
      baseGrants: ['a'],
      effective: ['a', 'b', 'c'],
    });
    expect((await service.me('user-1')).permissions.sort()).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('none with no custom role: empty list', async () => {
    const { service } = build({ effective: [] });
    expect((await service.me('user-1')).permissions).toEqual([]);
  });

  it('lookup failure falls back to the base permissions (me still answers)', async () => {
    const { service } = build({
      user: { ...USER, role: 'cashier' },
      baseGrants: ['pos.sell'],
      effective: new Error('boom'),
    });
    expect((await service.me('user-1')).permissions).toEqual(['pos.sell']);
  });

  it('owner: failed effective lookup falls back to the owner base keys', async () => {
    const { service } = build({
      user: { ...USER, role: 'owner' },
      baseGrants: ['a', 'b'],
      effective: new Error('owner permission keys unavailable'),
    });
    expect((await service.me('user-1')).permissions.sort()).toEqual(['a', 'b']);
  });

  it('unknown user is still rejected', async () => {
    const { service } = build({ user: null });
    await expect(service.me('nope')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
