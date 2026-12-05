import { PermissionsService } from './permissions.service';
import { RedisCacheService } from '../cache/redis-cache.service';

// Minimal fake Supabase client — enough surface to drive the three queries
// PermissionsService makes: role_permissions, tenant_role_permissions, roles.
function buildFakeSupabase(fixtures: {
  globalGrants: Record<string, string[]>; // role -> granted permission_keys
  systemRoleIds: Record<string, string>; // role name -> roles.id
  overrides: Record<string, { permission_key: string; is_granted: boolean }[]>; // `${tenantId}:${roleId}` -> rows
  allPermissionKeys?: string[]; // fixture for the `permissions` table (owner force-true path)
  userRoles?: Record<string, string[]>; // userId -> role names (fetchUserRoleNames)
  userOverrides?: Record<
    string,
    { permission_key: string; action: 'GRANT' | 'DENY' }[]
  >; // userId -> active overrides
  users?: Record<string, { role: string }>; // userId -> users row (primary role)
  onUsersRead?: () => void;
}) {
  return {
    from(table: string) {
      const builder: any = {
        _table: table,
        _eqs: {} as Record<string, unknown>,
        select() {
          return builder;
        },
        eq(col: string, val: unknown) {
          builder._eqs[col] = val;
          return builder;
        },
        neq(col: string, val: unknown) {
          builder._neqs = builder._neqs ?? {};
          builder._neqs[col] = val;
          return builder;
        },
        is(col: string, val: unknown) {
          builder._eqs[col] = val;
          return builder;
        },
        async maybeSingle() {
          if (table === 'roles') {
            const name = builder._eqs['name'] as string;
            const id = fixtures.systemRoleIds[name];
            return id
              ? { data: { id }, error: null }
              : { data: null, error: null };
          }
          if (table === 'users') {
            fixtures.onUsersRead?.();
            const row = fixtures.users?.[builder._eqs['id'] as string];
            return { data: row ?? null, error: null };
          }
          throw new Error(`maybeSingle not fixtured for table ${table}`);
        },
        then(resolve: (v: unknown) => unknown) {
          // supports `await builder` directly (no maybeSingle call)
          if (table === 'role_permissions') {
            const role = builder._eqs['role'] as string;
            const rows = (fixtures.globalGrants[role] ?? []).map((k) => ({
              permission_key: k,
            }));
            return resolve({ data: rows, error: null });
          }
          if (table === 'tenant_role_permissions') {
            const tenantId = builder._eqs['tenant_id'] as string;
            const roleId = builder._eqs['role_id'] as string;
            const rows = fixtures.overrides[`${tenantId}:${roleId}`] ?? [];
            return resolve({ data: rows, error: null });
          }
          if (table === 'permissions') {
            const rows = (fixtures.allPermissionKeys ?? []).map((name) => ({
              name,
            }));
            return resolve({ data: rows, error: null });
          }
          if (table === 'user_roles') {
            const userId = builder._eqs['user_id'] as string;
            const names = fixtures.userRoles?.[userId] ?? [];
            return resolve({
              data: names.map((name) => ({ role: { name } })),
              error: null,
            });
          }
          if (table === 'user_permissions_override') {
            const userId = builder._eqs['user_id'] as string;
            const rows = fixtures.userOverrides?.[userId] ?? [];
            return resolve({ data: rows, error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return builder;
    },
  };
}

function buildNoopCache(): RedisCacheService {
  // Cache always misses — isolates the resolution algorithm from caching
  // behavior for these tests; cache-specific behavior is covered separately.
  return {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    delByPrefix: jest.fn().mockResolvedValue(undefined),
  } as unknown as RedisCacheService;
}

describe('PermissionsService — S5 Stage B (per-permission merge)', () => {
  const TENANT_A = 'tenant-a';
  const TENANT_B = 'tenant-b';
  const MANAGER_ROLE_ID = 'role-manager-id';

  function service(
    overrides: Record<
      string,
      { permission_key: string; is_granted: boolean }[]
    > = {},
  ) {
    const supabase = buildFakeSupabase({
      globalGrants: {
        manager: ['expenses.view', 'expenses.approve'],
      },
      systemRoleIds: { manager: MANAGER_ROLE_ID },
      overrides,
    });
    const cache = buildNoopCache();
    return new PermissionsService(supabase as any, cache);
  }

  it('worked example: tenant override removes exactly one permission, others untouched', async () => {
    const svc = service({
      [`${TENANT_A}:${MANAGER_ROLE_ID}`]: [
        { permission_key: 'expenses.approve', is_granted: false },
      ],
    });

    await expect(
      svc.hasPermission('manager', 'expenses.view', TENANT_A),
    ).resolves.toBe(true);
    await expect(
      svc.hasPermission('manager', 'expenses.approve', TENANT_A),
    ).resolves.toBe(false);
    await expect(
      svc.hasPermission('manager', 'payroll.view', TENANT_A),
    ).resolves.toBe(false);
  });

  it('tenant override can grant a permission beyond the global default', async () => {
    const svc = service({
      [`${TENANT_A}:${MANAGER_ROLE_ID}`]: [
        { permission_key: 'payroll.view', is_granted: true },
      ],
    });

    await expect(
      svc.hasPermission('manager', 'payroll.view', TENANT_A),
    ).resolves.toBe(true);
  });

  it('zero override rows resolves identically to the pre-Stage-B global-only behavior', async () => {
    const svc = service({}); // no overrides for any tenant

    await expect(
      svc.hasPermission('manager', 'expenses.view', TENANT_A),
    ).resolves.toBe(true);
    await expect(
      svc.hasPermission('manager', 'expenses.approve', TENANT_A),
    ).resolves.toBe(true);
    await expect(
      svc.hasPermission('manager', 'payroll.view', TENANT_A),
    ).resolves.toBe(false);
  });

  it('no cross-tenant leakage: tenant A override does not affect tenant B', async () => {
    const svc = service({
      [`${TENANT_A}:${MANAGER_ROLE_ID}`]: [
        { permission_key: 'expenses.approve', is_granted: false },
      ],
    });

    await expect(
      svc.hasPermission('manager', 'expenses.approve', TENANT_A),
    ).resolves.toBe(false);
    await expect(
      svc.hasPermission('manager', 'expenses.approve', TENANT_B),
    ).resolves.toBe(true);
  });

  it('multiple overrides in the same role are all applied (add and remove together)', async () => {
    const svc = service({
      [`${TENANT_A}:${MANAGER_ROLE_ID}`]: [
        { permission_key: 'expenses.approve', is_granted: false },
        { permission_key: 'payroll.view', is_granted: true },
      ],
    });

    await expect(
      svc.hasPermission('manager', 'expenses.view', TENANT_A),
    ).resolves.toBe(true);
    await expect(
      svc.hasPermission('manager', 'expenses.approve', TENANT_A),
    ).resolves.toBe(false);
    await expect(
      svc.hasPermission('manager', 'payroll.view', TENANT_A),
    ).resolves.toBe(true);
  });

  it('REQUIRED: missing tenant context (tenantId null/undefined) never queries tenant_role_permissions and matches existing global behavior exactly', async () => {
    const overrideSpy: Record<
      string,
      { permission_key: string; is_granted: boolean }[]
    > = {
      // deliberately populated so the test would FAIL if the service
      // incorrectly queried tenant_role_permissions without a tenantId
      [`undefined:${MANAGER_ROLE_ID}`]: [
        { permission_key: 'expenses.view', is_granted: false },
      ],
    };
    const svc = service(overrideSpy);

    await expect(
      svc.hasPermission('manager', 'expenses.view', null),
    ).resolves.toBe(true);
    await expect(
      svc.hasPermission('manager', 'expenses.approve'),
    ).resolves.toBe(true); // tenantId omitted entirely
    await expect(
      svc.hasPermission('manager', 'payroll.view', undefined),
    ).resolves.toBe(false);
  });

  it('cache key format is tenant-scoped when tenantId is present, unscoped when absent', async () => {
    const supabase = buildFakeSupabase({
      globalGrants: { manager: ['expenses.view'] },
      systemRoleIds: { manager: MANAGER_ROLE_ID },
      overrides: {},
    });
    const cache = buildNoopCache();
    const svc = new PermissionsService(supabase as any, cache);

    await svc.hasPermission('manager', 'expenses.view', TENANT_A);
    await svc.hasPermission('manager', 'expenses.view', null);

    expect(cache.set).toHaveBeenCalledWith(
      `permissions:tenant:${TENANT_A}:role:manager`,
      expect.any(Array),
      600,
    );
    expect(cache.set).toHaveBeenCalledWith(
      'permissions:role:manager',
      expect.any(Array),
      600,
    );
  });

  it('cache hit short-circuits before any DB query (merged result is what gets cached)', async () => {
    const cache = buildNoopCache();
    (cache.get as jest.Mock).mockResolvedValueOnce(['expenses.view']); // pre-merged, cached value

    const supabase = {
      from: jest.fn(() => {
        throw new Error('DB should not be queried on a cache hit');
      }),
    };

    const svc = new PermissionsService(supabase as any, cache);
    await expect(
      svc.hasPermission('manager', 'expenses.view', TENANT_A),
    ).resolves.toBe(true);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  describe('owner is forced true unconditionally', () => {
    it('hasPermission short-circuits to true for any key, without touching the DB or cache at all', async () => {
      const supabase = {
        from: jest.fn(() => {
          throw new Error('owner must never query the DB');
        }),
      };
      const cache = buildNoopCache();
      const svc = new PermissionsService(supabase as any, cache);

      await expect(
        svc.hasPermission('owner', 'anything.at.all', TENANT_A),
      ).resolves.toBe(true);
      await expect(svc.hasPermission('owner', 'payroll.view')).resolves.toBe(
        true,
      ); // even with no tenant context
      expect(supabase.from).not.toHaveBeenCalled();
      expect(cache.get).not.toHaveBeenCalled();
    });

    it('getResolutionDetail returns every non-superadmin permission as granted, ignoring a stray override row that would otherwise deny one', async () => {
      const OWNER_ROLE_ID = 'role-owner-id';
      const supabase = buildFakeSupabase({
        globalGrants: {},
        systemRoleIds: { owner: OWNER_ROLE_ID },
        allPermissionKeys: [
          'expenses.view',
          'expenses.approve',
          'payroll.view',
        ],
        overrides: {
          // If this were honored, expenses.approve would resolve to denied —
          // proving the force-true path ignores tenant_role_permissions
          // entirely for 'owner', not merely happens to agree with it.
          [`${TENANT_A}:${OWNER_ROLE_ID}`]: [
            { permission_key: 'expenses.approve', is_granted: false },
          ],
        },
      });
      const cache = buildNoopCache();
      const svc = new PermissionsService(supabase as any, cache);

      const detail = await svc.getResolutionDetail('owner', TENANT_A);
      expect(detail.grantedKeys).toEqual(
        new Set(['expenses.view', 'expenses.approve', 'payroll.view']),
      );
      expect(detail.overrides.size).toBe(0);
    });
  });

  describe('Phase B — user_permissions_override (Hybrid RBAC+ABAC)', () => {
    const USER_ID = 'user-1';
    const MANAGER_ROLE_ID = 'role-manager-id';

    it('owner bypass is unconditional — overrides are never even queried', async () => {
      const supabase = {
        from: jest.fn((table: string) => {
          if (table === 'user_roles') {
            return {
              select: () => ({
                eq: () =>
                  Promise.resolve({
                    data: [{ role: { name: 'owner' } }],
                    error: null,
                  }),
              }),
            };
          }
          throw new Error(`must not query ${table} for an owner`);
        }),
      };
      const cache = buildNoopCache();
      const svc = new PermissionsService(supabase as any, cache);

      await expect(
        svc.hasPermissionForUser(USER_ID, 'anything.at.all', TENANT_A),
      ).resolves.toBe(true);
    });

    it('GRANT override adds a permission the base role does not have', async () => {
      const supabase = buildFakeSupabase({
        globalGrants: { manager: ['expenses.view'] },
        systemRoleIds: { manager: MANAGER_ROLE_ID },
        overrides: {},
        userRoles: { [USER_ID]: ['manager'] },
        userOverrides: {
          [USER_ID]: [{ permission_key: 'payroll.view', action: 'GRANT' }],
        },
      });
      const cache = buildNoopCache();
      const svc = new PermissionsService(supabase as any, cache);

      await expect(
        svc.hasPermissionForUser(USER_ID, 'expenses.view', TENANT_A),
      ).resolves.toBe(true);
      await expect(
        svc.hasPermissionForUser(USER_ID, 'payroll.view', TENANT_A),
      ).resolves.toBe(true);
    });

    it('DENY override removes a permission the base role otherwise grants', async () => {
      const supabase = buildFakeSupabase({
        globalGrants: { manager: ['expenses.view', 'expenses.approve'] },
        systemRoleIds: { manager: MANAGER_ROLE_ID },
        overrides: {},
        userRoles: { [USER_ID]: ['manager'] },
        userOverrides: {
          [USER_ID]: [{ permission_key: 'expenses.approve', action: 'DENY' }],
        },
      });
      const cache = buildNoopCache();
      const svc = new PermissionsService(supabase as any, cache);

      await expect(
        svc.hasPermissionForUser(USER_ID, 'expenses.view', TENANT_A),
      ).resolves.toBe(true);
      await expect(
        svc.hasPermissionForUser(USER_ID, 'expenses.approve', TENANT_A),
      ).resolves.toBe(false);
    });
  });
});

describe('PermissionsService.getEffectiveKeysForUser (GET /auth/me)', () => {
  const TENANT = 'tenant-a';
  const USER = 'user-1';
  const ACCT_ROLE_ID = 'role-acct-id';
  const CASHIER_ROLE_ID = 'role-cashier-id';

  function svc(
    fixtures: {
      userRoles?: Record<string, string[]>;
      userOverrides?: Record<
        string,
        { permission_key: string; action: 'GRANT' | 'DENY' }[]
      >;
      tenantCashier?: { permission_key: string; is_granted: boolean }[];
    } = {},
  ) {
    const supabase = buildFakeSupabase({
      globalGrants: {
        cashier: ['pos.sell', 'orders.view'],
        none: [],
      },
      systemRoleIds: { acct: ACCT_ROLE_ID, cashier: CASHIER_ROLE_ID },
      overrides: {
        [`${TENANT}:${ACCT_ROLE_ID}`]: [
          { permission_key: 'expenses.view', is_granted: true },
          { permission_key: 'expenses.manage', is_granted: true },
          { permission_key: 'expenses.approve', is_granted: false },
        ],
        [`${TENANT}:${CASHIER_ROLE_ID}`]: fixtures.tenantCashier ?? [],
      },
      allPermissionKeys: ['pos.sell', 'orders.view', 'expenses.view'],
      userRoles: fixtures.userRoles,
      userOverrides: fixtures.userOverrides,
    });
    return new PermissionsService(supabase as any, buildNoopCache());
  }

  it('base role none + custom role: returns the custom role grants', async () => {
    const keys = await svc({
      userRoles: { [USER]: ['acct'] },
    }).getEffectiveKeysForUser(USER, TENANT, 'none');
    expect(keys.sort()).toEqual(['expenses.manage', 'expenses.view']);
  });

  it('no user_roles rows: primary system role grants', async () => {
    const keys = await svc().getEffectiveKeysForUser(USER, TENANT, 'cashier');
    expect(keys.sort()).toEqual(['orders.view', 'pos.sell']);
  });

  it('base role none and no custom role: empty', async () => {
    expect(await svc().getEffectiveKeysForUser(USER, TENANT, 'none')).toEqual(
      [],
    );
  });

  it('primary system role + custom role are unioned', async () => {
    const keys = await svc({
      userRoles: { [USER]: ['acct'] },
    }).getEffectiveKeysForUser(USER, TENANT, 'cashier');
    expect(keys.sort()).toEqual([
      'expenses.manage',
      'expenses.view',
      'orders.view',
      'pos.sell',
    ]);
  });

  it('user DENY removes a key granted by the base role', async () => {
    const keys = await svc({
      userOverrides: {
        [USER]: [{ permission_key: 'pos.sell', action: 'DENY' }],
      },
    }).getEffectiveKeysForUser(USER, TENANT, 'cashier');
    expect(keys).toEqual(['orders.view']);
  });

  it('tenant override denial on the base role is respected', async () => {
    const keys = await svc({
      tenantCashier: [{ permission_key: 'orders.view', is_granted: false }],
    }).getEffectiveKeysForUser(USER, TENANT, 'cashier');
    expect(keys).toEqual(['pos.sell']);
  });

  it('user DENY removes a key granted by a custom role', async () => {
    const keys = await svc({
      userRoles: { [USER]: ['acct'] },
      userOverrides: {
        [USER]: [{ permission_key: 'expenses.manage', action: 'DENY' }],
      },
    }).getEffectiveKeysForUser(USER, TENANT, 'none');
    expect(keys).toEqual(['expenses.view']);
  });

  it('user GRANT adds a key no role has', async () => {
    const keys = await svc({
      userRoles: { [USER]: ['acct'] },
      userOverrides: {
        [USER]: [{ permission_key: 'reports.view', action: 'GRANT' }],
      },
    }).getEffectiveKeysForUser(USER, TENANT, 'cashier');
    expect(keys).toContain('reports.view');
    expect(keys).toContain('pos.sell');
  });

  it('owner resolves to every key and ignores overrides', async () => {
    const keys = await svc({
      userOverrides: {
        [USER]: [{ permission_key: 'pos.sell', action: 'DENY' }],
      },
    }).getEffectiveKeysForUser(USER, TENANT, 'owner');
    expect(keys.sort()).toEqual(['expenses.view', 'orders.view', 'pos.sell']);
  });
  it('owner: an empty/failed permission-key read throws instead of returning []', async () => {
    const supabase = buildFakeSupabase({
      globalGrants: {},
      systemRoleIds: {},
      overrides: {},
      allPermissionKeys: [],
    });
    const empty = new PermissionsService(supabase as any, buildNoopCache());
    await expect(
      empty.getEffectiveKeysForUser(USER, TENANT, 'owner'),
    ).rejects.toThrow('owner permission keys unavailable');
  });
});

describe('PermissionsService — Legacy/Hybrid parity (role set rule)', () => {
  const TENANT = 'tenant-a';
  const CUSTOM_ID = 'role-acct-id';

  function svc(f: {
    userRoles?: Record<string, string[]>;
    userOverrides?: Record<
      string,
      { permission_key: string; action: 'GRANT' | 'DENY' }[]
    >;
    users?: Record<string, { role: string }>;
    onUsersRead?: () => void;
  }) {
    const supabase = buildFakeSupabase({
      globalGrants: {
        cashier: ['pos.sell', 'orders.view'],
        manager: ['orders.view', 'expenses.manage'],
        none: [],
      },
      systemRoleIds: { acct: CUSTOM_ID },
      overrides: {
        [`${TENANT}:${CUSTOM_ID}`]: [
          { permission_key: 'expenses.view', is_granted: true },
          { permission_key: 'pos.sell', is_granted: true },
        ],
      },
      allPermissionKeys: ['pos.sell', 'orders.view', 'expenses.view'],
      ...f,
    });
    return new PermissionsService(supabase as any, buildNoopCache());
  }

  describe('accounts with no user_roles rows (the 5 prod accounts)', () => {
    it('cashier falls back to users.role instead of losing everything', async () => {
      const s = svc({ users: { u1: { role: 'cashier' } } });
      await expect(
        s.hasPermissionForUser('u1', 'pos.sell', TENANT),
      ).resolves.toBe(true);
      await expect(
        s.hasPermissionForUser('u1', 'expenses.manage', TENANT),
      ).resolves.toBe(false);
      await expect(
        s.getEffectiveKeysForUser('u1', TENANT, 'cashier'),
      ).resolves.toEqual(expect.arrayContaining(['pos.sell', 'orders.view']));
    });

    it('owner falls back to users.role and keeps every permission', async () => {
      const s = svc({ users: { u1: { role: 'owner' } } });
      await expect(
        s.hasPermissionForUser('u1', 'anything.at.all', TENANT),
      ).resolves.toBe(true);
    });

    it('role none stays without permissions (no accidental grant)', async () => {
      const s = svc({ users: { u1: { role: 'none' } } });
      await expect(
        s.hasPermissionForUser('u1', 'pos.sell', TENANT),
      ).resolves.toBe(false);
    });

    it('unknown user (no users row either) is denied', async () => {
      await expect(
        svc({}).hasPermissionForUser('ghost', 'pos.sell', TENANT),
      ).resolves.toBe(false);
    });
  });

  it('known primary role is used without an extra users query', async () => {
    const onUsersRead = jest.fn();
    const s = svc({ onUsersRead });
    await expect(
      s.hasPermissionForUser('u1', 'pos.sell', TENANT, 'cashier'),
    ).resolves.toBe(true);
    expect(onUsersRead).not.toHaveBeenCalled();
  });

  it('primary role and held custom role are unioned, no duplicates', async () => {
    const s = svc({ userRoles: { u1: ['cashier', 'acct'] } });
    const keys = await s.getEffectiveKeysForUser('u1', TENANT, 'cashier');
    expect(keys.sort()).toEqual(['expenses.view', 'orders.view', 'pos.sell']);
  });

  it('primary role missing from user_roles is still honoured when known', async () => {
    const s = svc({ userRoles: { u1: ['acct'] } });
    await expect(
      s.hasPermissionForUser('u1', 'orders.view', TENANT, 'cashier'),
    ).resolves.toBe(true);
  });

  it('base role none + custom role: custom grants apply', async () => {
    const s = svc({ userRoles: { u1: ['acct'] } });
    await expect(
      s.hasPermissionForUser('u1', 'expenses.view', TENANT, 'none'),
    ).resolves.toBe(true);
  });

  it('DENY beats a grant from another role (enforcement and display agree)', async () => {
    const s = svc({
      userRoles: { u1: ['cashier', 'acct'] },
      userOverrides: { u1: [{ permission_key: 'pos.sell', action: 'DENY' }] },
    });
    await expect(
      s.hasPermissionForUser('u1', 'pos.sell', TENANT, 'cashier'),
    ).resolves.toBe(false);
    const keys = await s.getEffectiveKeysForUser('u1', TENANT, 'cashier');
    expect(keys).not.toContain('pos.sell');
  });

  it('enforcement and /auth/me list agree for every key', async () => {
    const s = svc({
      userRoles: { u1: ['acct'] },
      userOverrides: {
        u1: [{ permission_key: 'orders.view', action: 'GRANT' }],
      },
    });
    const keys = await s.getEffectiveKeysForUser('u1', TENANT, 'none');
    for (const k of ['pos.sell', 'orders.view', 'expenses.view', 'x.y']) {
      await expect(
        s.hasPermissionForUser('u1', k, TENANT, 'none'),
      ).resolves.toBe(keys.includes(k));
    }
  });

  it('owner + cashier multi-role user stays owner (all permissions)', async () => {
    const s = svc({
      userRoles: { u1: ['owner', 'cashier'] },
      userOverrides: { u1: [{ permission_key: 'pos.sell', action: 'DENY' }] },
    });
    await expect(
      s.hasPermissionForUser('u1', 'pos.sell', TENANT, 'owner'),
    ).resolves.toBe(true);
  });
});

describe('PermissionsService.getEnforcedKeysForUser (/auth/me = what the guard enforces)', () => {
  const TENANT = 'tenant-a';
  const CASHIER_ID = 'role-cashier-id';
  const ACCT_ID = 'role-acct-id';
  const original = process.env.ENFORCE_HYBRID_PERMISSIONS;
  afterEach(() => {
    if (original === undefined) delete process.env.ENFORCE_HYBRID_PERMISSIONS;
    else process.env.ENFORCE_HYBRID_PERMISSIONS = original;
  });

  function svc(
    f: {
      userRoles?: Record<string, string[]>;
      userOverrides?: Record<
        string,
        { permission_key: string; action: 'GRANT' | 'DENY' }[]
      >;
      allKeys?: string[];
    } = {},
  ) {
    const supabase = buildFakeSupabase({
      globalGrants: { cashier: ['pos.sell', 'orders.view'], none: [] },
      systemRoleIds: { cashier: CASHIER_ID, acct: ACCT_ID },
      overrides: {
        [`${TENANT}:${CASHIER_ID}`]: [
          { permission_key: 'orders.view', is_granted: false },
        ],
        [`${TENANT}:${ACCT_ID}`]: [
          { permission_key: 'expenses.view', is_granted: true },
        ],
      },
      allPermissionKeys: f.allKeys ?? [
        'pos.sell',
        'orders.view',
        'expenses.view',
      ],
      userRoles: f.userRoles,
      userOverrides: f.userOverrides,
    });
    return new PermissionsService(supabase as any, buildNoopCache());
  }

  describe('hybrid disabled (default): legacy set only', () => {
    beforeEach(() => delete process.env.ENFORCE_HYBRID_PERMISSIONS);

    it('custom role on a none user is NOT shown (legacy would refuse it)', async () => {
      const keys = await svc({
        userRoles: { u1: ['acct'] },
      }).getEnforcedKeysForUser('u1', TENANT, 'none');
      expect(keys).toEqual([]);
    });

    it('per-user GRANT is not shown (not enforced in legacy)', async () => {
      const keys = await svc({
        userOverrides: {
          u1: [{ permission_key: 'reports.view', action: 'GRANT' }],
        },
      }).getEnforcedKeysForUser('u1', TENANT, 'cashier');
      expect(keys).not.toContain('reports.view');
    });

    it('tenant-override DENY on the primary role is applied', async () => {
      const keys = await svc().getEnforcedKeysForUser('u1', TENANT, 'cashier');
      expect(keys).toEqual(['pos.sell']);
    });

    it('every listed key is actually granted by hasPermission (legacy)', async () => {
      const s = svc({ userRoles: { u1: ['acct'] } });
      const keys = await s.getEnforcedKeysForUser('u1', TENANT, 'cashier');
      for (const k of keys)
        await expect(s.hasPermission('cashier', k, TENANT)).resolves.toBe(true);
    });

    it('owner: all keys; empty read throws', async () => {
      await expect(
        svc().getEnforcedKeysForUser('u1', TENANT, 'owner'),
      ).resolves.toHaveLength(3);
      await expect(
        svc({ allKeys: [] }).getEnforcedKeysForUser('u1', TENANT, 'owner'),
      ).rejects.toThrow('owner permission keys unavailable');
    });
  });

  describe('hybrid enabled: effective set', () => {
    beforeEach(() => {
      process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    });

    it('custom role on a none user is shown', async () => {
      const keys = await svc({
        userRoles: { u1: ['acct'] },
      }).getEnforcedKeysForUser('u1', TENANT, 'none');
      expect(keys).toEqual(['expenses.view']);
    });

    it('per-user DENY wins over another role and over the base role', async () => {
      const keys = await svc({
        userRoles: { u1: ['cashier', 'acct'] },
        userOverrides: {
          u1: [
            { permission_key: 'pos.sell', action: 'DENY' },
            { permission_key: 'expenses.view', action: 'DENY' },
          ],
        },
      }).getEnforcedKeysForUser('u1', TENANT, 'cashier');
      expect(keys).toEqual([]);
    });
  });
});

describe('PermissionsService.hasPermissionForEnforcedMode (services without a JWT)', () => {
  const TENANT = 'tenant-a';
  const original = process.env.ENFORCE_HYBRID_PERMISSIONS;
  afterEach(() => {
    if (original === undefined) delete process.env.ENFORCE_HYBRID_PERMISSIONS;
    else process.env.ENFORCE_HYBRID_PERMISSIONS = original;
  });

  function svc(f: {
    users?: Record<string, { role: string }>;
    userRoles?: Record<string, string[]>;
    userOverrides?: Record<
      string,
      { permission_key: string; action: 'GRANT' | 'DENY' }[]
    >;
  }) {
    const supabase = buildFakeSupabase({
      globalGrants: { cashier: ['invoice.price_override'], none: [] },
      systemRoleIds: { acct: 'acct-id' },
      overrides: {
        [`${TENANT}:acct-id`]: [
          { permission_key: 'invoice.price_override', is_granted: true },
        ],
      },
      allPermissionKeys: ['invoice.price_override'],
      ...f,
    });
    return new PermissionsService(supabase as any, buildNoopCache());
  }

  describe('legacy (default)', () => {
    beforeEach(() => delete process.env.ENFORCE_HYBRID_PERMISSIONS);

    it('uses the primary role from users.role', async () => {
      const s = svc({ users: { u1: { role: 'cashier' } } });
      await expect(
        s.hasPermissionForEnforcedMode('u1', 'invoice.price_override', TENANT),
      ).resolves.toBe(true);
    });

    it('custom role is not honoured (same as the guard)', async () => {
      const s = svc({
        users: { u1: { role: 'none' } },
        userRoles: { u1: ['acct'] },
      });
      await expect(
        s.hasPermissionForEnforcedMode('u1', 'invoice.price_override', TENANT),
      ).resolves.toBe(false);
    });

    it('per-user GRANT is not honoured; owner is allowed', async () => {
      const s = svc({
        users: { u1: { role: 'none' }, u2: { role: 'owner' } },
        userOverrides: {
          u1: [{ permission_key: 'invoice.price_override', action: 'GRANT' }],
        },
      });
      await expect(
        s.hasPermissionForEnforcedMode('u1', 'invoice.price_override', TENANT),
      ).resolves.toBe(false);
      await expect(
        s.hasPermissionForEnforcedMode('u2', 'invoice.price_override', TENANT),
      ).resolves.toBe(true);
    });

    it('unknown user fails closed', async () => {
      await expect(
        svc({}).hasPermissionForEnforcedMode(
          'ghost',
          'invoice.price_override',
          TENANT,
        ),
      ).resolves.toBe(false);
    });
  });

  describe('hybrid enforced', () => {
    beforeEach(() => {
      process.env.ENFORCE_HYBRID_PERMISSIONS = 'true';
    });

    it('custom role is honoured', async () => {
      const s = svc({ userRoles: { u1: ['acct'] } });
      await expect(
        s.hasPermissionForEnforcedMode(
          'u1',
          'invoice.price_override',
          TENANT,
          'none',
        ),
      ).resolves.toBe(true);
    });

    it('per-user DENY beats the base role', async () => {
      const s = svc({
        userRoles: { u1: ['cashier'] },
        userOverrides: {
          u1: [{ permission_key: 'invoice.price_override', action: 'DENY' }],
        },
      });
      await expect(
        s.hasPermissionForEnforcedMode(
          'u1',
          'invoice.price_override',
          TENANT,
          'cashier',
        ),
      ).resolves.toBe(false);
    });
  });
});
