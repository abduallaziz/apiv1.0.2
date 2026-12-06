import { PermissionsService } from '../permissions/permissions.service';
import { BranchAuthorizationService } from './branch-authorization.service';
import {
  InvoiceViewScopeService,
  InvoiceViewer,
  InvoiceListFilter,
} from './invoice-view-scope';
import { InvoicesRepository } from '../../modules/invoices/repositories/invoices.repository';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

// Equivalence test: the filter the list endpoint sends to the database must select exactly the
// rows canView(..., 'invoice') allows. The PostgREST expressions the repository emits are
// evaluated by a tiny interpreter against an in-memory matrix of orders.

const T = '11111111-1111-4111-8111-111111111111';
const B1 = '22222222-2222-4222-8222-222222222221';
const B2 = '22222222-2222-4222-8222-222222222222';
const ME = '33333333-3333-4333-8333-333333333331';
const OTHER = '33333333-3333-4333-8333-333333333332';
const TABLE = '44444444-4444-4444-8444-444444444441';

type Row = {
  id: string;
  branch_id: string | null;
  cashier_id: string;
  table_id: string | null;
  status: string;
  held: boolean;
  held_by: string | null;
  held_visibility: string | null;
};

function splitTop(expr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of expr) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function evalExpr(expr: string, row: Row): boolean {
  const g = /^(and|or)\((.*)\)$/.exec(expr);
  if (g) {
    const parts = splitTop(g[2]).map((p) => evalExpr(p, row));
    return g[1] === 'and' ? parts.every(Boolean) : parts.some(Boolean);
  }
  const m = /^([a-z_]+)\.(.+)$/.exec(expr);
  if (!m) throw new Error(`unparsable filter: ${expr}`);
  const v = (row as unknown as Record<string, unknown>)[m[1]];
  // the textual form PostgREST compares against: strings as they are, booleans as true/false
  const text =
    typeof v === 'string' ? v : typeof v === 'boolean' ? String(v) : null;
  if (m[2] === 'is.true') return v === true;
  if (m[2] === 'is.false') return v === false;
  if (m[2] === 'is.null') return v === null;
  if (m[2] === 'not.is.null') return v !== null;
  if (m[2].startsWith('eq.')) return text === m[2].slice(3);
  if (m[2].startsWith('neq.')) return text !== m[2].slice(4);
  throw new Error(`unsupported operator: ${expr}`);
}

class FakeQuery {
  preds: Array<(r: Row) => boolean> = [];
  exprs: string[] = [];
  eq(col: string, val: string) {
    this.preds.push(
      (r) => (r as unknown as Record<string, unknown>)[col] === val,
    );
    return this;
  }
  or(expr: string) {
    this.exprs.push(expr);
    this.preds.push((r) => splitTop(expr).some((p) => evalExpr(p, r)));
    return this;
  }
  run(rows: Row[]) {
    return rows.filter((r) => this.preds.every((p) => p(r)));
  }
}

function viewer(
  role: string,
  userId: string,
  branch: string | null,
  isolated: string | null = null,
): InvoiceViewer {
  const user: JwtPayload = {
    sub: userId,
    email: 'e@example.test',
    role,
    tenant_id: T,
    session_id: 's',
    business_type: null,
    activity: null,
    branch_id: branch,
  };
  return { tenantId: T, userId, user, isolatedBranchId: isolated };
}

function build(grants: Record<string, string[]>, shiftBranch: string | null) {
  const decide = (role: string, key: string) =>
    Promise.resolve((grants[role] ?? []).includes(key));
  const permissions = {
    hasPermission: jest.fn((role: string, key: string) => decide(role, key)),
    hasPermissionForUser: jest.fn(
      (_u: string, key: string, _t?: string | null, role?: string | null) =>
        decide(role ?? '', key),
    ),
  };
  type Chain = Record<'select' | 'eq' | 'is' | 'order' | 'limit', jest.Mock> & {
    maybeSingle: jest.Mock;
  };
  const chain = {} as Chain;
  for (const m of ['select', 'eq', 'is', 'order', 'limit'] as const) {
    chain[m] = jest.fn(() => chain);
  }
  chain.maybeSingle = jest.fn(() =>
    Promise.resolve({
      data: shiftBranch ? { branch_id: shiftBranch } : null,
      error: null,
    }),
  );
  return new InvoiceViewScopeService(
    permissions as unknown as PermissionsService,
    new BranchAuthorizationService({} as never),
    { from: () => chain } as never,
  );
}

const ROWS: Row[] = [];
for (const branch of [B1, B2, null])
  for (const cashier of [ME, OTHER])
    for (const table of [null, TABLE])
      ROWS.push({
        id: `${branch}-${cashier}-${table}`,
        branch_id: branch,
        cashier_id: cashier,
        table_id: table,
        status: 'completed',
        held: false,
        held_by: null,
        held_visibility: null,
      });
// parked carts: every branch x holder x visibility (a hold is a pending order without a table)
for (const branch of [B1, B2, null])
  for (const holder of [ME, OTHER])
    for (const visibility of ['self', 'all_cashiers'])
      ROWS.push({
        id: `held-${branch}-${holder}-${visibility}`,
        branch_id: branch,
        cashier_id: holder,
        table_id: null,
        status: 'pending',
        held: true,
        held_by: holder,
        held_visibility: visibility,
      });

const GRANTS = {
  cashier: ['invoice.view'],
  waiter: ['invoice.view', 'tables.manage'],
  manager: ['invoice.view', 'invoice.view.branch'],
  owner: ['invoice.view', 'invoice.view.all'],
};

type Case = {
  name: string;
  v: InvoiceViewer;
  shift: string | null;
  requested?: string;
};
const CASES: Case[] = [
  { name: 'restricted cashier', v: viewer('cashier', ME, B1), shift: null },
  {
    name: 'restricted waiter (tables.manage)',
    v: viewer('waiter', ME, B1),
    shift: null,
  },
  {
    name: 'restricted manager (view.branch)',
    v: viewer('manager', ME, B1),
    shift: null,
  },
  {
    name: 'restricted user holding view.all',
    v: viewer('owner', ME, B1),
    shift: null,
  },
  { name: 'central cashier', v: viewer('cashier', ME, null), shift: null },
  {
    name: 'central waiter with open shift in B1',
    v: viewer('waiter', ME, null),
    shift: B1,
  },
  {
    name: 'central waiter without open shift',
    v: viewer('waiter', ME, null),
    shift: null,
  },
  { name: 'central owner', v: viewer('owner', ME, null), shift: null },
  { name: 'central manager', v: viewer('manager', ME, null), shift: null },
  {
    name: 'central owner, explicit branch B2',
    v: viewer('owner', ME, null),
    shift: null,
    requested: B2,
  },
  {
    name: 'central cashier, explicit branch B1',
    v: viewer('cashier', ME, null),
    shift: null,
    requested: B1,
  },
  {
    name: 'central waiter (shift B1), explicit branch B2',
    v: viewer('waiter', ME, null),
    shift: B1,
    requested: B2,
  },
  {
    name: 'central owner under isolation context B1',
    v: viewer('owner', ME, null, B1),
    shift: null,
  },
  {
    name: 'central cashier under isolation context B1',
    v: viewer('cashier', ME, null, B1),
    shift: null,
  },
  {
    name: 'restricted cashier under isolation context B1',
    v: viewer('cashier', ME, B1, B1),
    shift: null,
  },
];

describe('invoice list filter matches canView exactly', () => {
  const repo = new InvoicesRepository({} as never, {} as never);
  // exactly how InvoicesRepository.findAll calls it: the open-table rule rides inside the same tree
  const OPEN_TABLE_RULE = 'or(table_id.is.null,status.neq.pending)';
  const apply = (q: FakeQuery, f: InvoiceListFilter, me: string) =>
    (
      repo as unknown as {
        applyViewFilter: (
          q: FakeQuery,
          f: InvoiceListFilter,
          me: string,
          alsoRequire?: string,
        ) => FakeQuery;
      }
    ).applyViewFilter(q, f, me, OPEN_TABLE_RULE);

  it.each(CASES)('$name', async ({ v, shift, requested }) => {
    const svc = build(GRANTS, shift);
    const filter = await svc.listFilter(v, requested ?? null);
    const q = apply(new FakeQuery(), filter, v.userId);
    if (requested) q.eq('branch_id', requested); // what findAll does with the effective branch
    const fromDb = q
      .run(ROWS)
      .map((r) => r.id)
      .sort();

    const expected: string[] = [];
    for (const r of ROWS) {
      if (requested && r.branch_id !== requested) continue;
      if (await svc.canView(v, r, 'invoice')) expected.push(r.id);
    }
    expect(fromDb).toEqual(expected.sort());
  });

  // findAll pins the requested branch with a top-level `branch_id = X`; when the scope's branch is
  // that same X the branch tests inside the visibility tree are redundant and are dropped. This
  // must change NOTHING about which rows come back.
  const applyPinned = (
    q: FakeQuery,
    f: InvoiceListFilter,
    me: string,
    pinned: string | null,
  ) =>
    (
      repo as unknown as {
        applyViewFilter: (
          q: FakeQuery,
          f: InvoiceListFilter,
          me: string,
          alsoRequire?: string,
          pinned?: string | null,
        ) => FakeQuery;
      }
    ).applyViewFilter(q, f, me, OPEN_TABLE_RULE, pinned);

  describe('branch-pinned simplification (generic-plan fix) is equivalent', () => {
    const grid = CASES.flatMap((c) =>
      [B1, B2].map((b) => ({
        ...c,
        pin: b,
        label: `${c.name} / branch ${b === B1 ? 'B1' : 'B2'}`,
      })),
    );
    it.each(grid)(
      '$label: same rows as canView and as the full tree',
      async ({ v, shift, pin }) => {
        const svc = build(GRANTS, shift);
        const f = await svc.listFilter(v, pin);
        if (f.kind === 'deny') return;
        const full = new FakeQuery();
        applyPinned(full, f, v.userId, null).eq('branch_id', pin);
        const pinned = new FakeQuery();
        applyPinned(pinned, f, v.userId, pin).eq('branch_id', pin);
        const ids = (q: FakeQuery) =>
          q
            .run(ROWS)
            .map((r) => r.id)
            .sort();
        const expected: string[] = [];
        for (const r of ROWS) {
          if (r.branch_id !== pin) continue;
          if (await svc.canView(v, r, 'invoice')) expected.push(r.id);
        }
        expect(ids(pinned)).toEqual(expected.sort());
        expect(ids(pinned)).toEqual(ids(full)); // nothing extra, nothing lost
      },
    );

    it('drops only branch tests: held and ownership/privacy tests stay in the pinned tree', async () => {
      const svc = build(GRANTS, null);
      const v = viewer('cashier', ME, B1);
      const f = await svc.listFilter(v, B1);
      const q = applyPinned(new FakeQuery(), f, ME, B1);
      const text = q.exprs.join('|');
      expect(text).not.toMatch(/branch_id/);
      expect(text).toContain('held.is.false');
      expect(text).toContain('held.is.true');
      expect(text).toContain(`held_by.eq.${ME}`);
      expect(text).toContain('held_visibility.eq.all_cashiers');
    });

    it('without a pinned branch the full branch scope is kept (restricted viewer, no branch param)', async () => {
      const svc = build(GRANTS, null);
      const v = viewer('cashier', ME, B1);
      const f = await svc.listFilter(v, null);
      const text = applyPinned(new FakeQuery(), f, ME, null).exprs.join('|');
      expect(text).toContain(`branch_id.eq.${B1}`);
    });

    it('a pinned branch different from the scope branch keeps the full tree', async () => {
      const svc = build(GRANTS, null);
      const v = viewer('cashier', ME, B1);
      const f = await svc.listFilter(v, B1);
      const text = applyPinned(new FakeQuery(), f, ME, B2).exprs.join('|');
      expect(text).toContain(`branch_id.eq.${B1}`);
    });

    it('rows without a branch never appear once a branch is pinned (top-level condition), simplified or not', async () => {
      const svc = build(GRANTS, null);
      const v = viewer('cashier', ME, B1);
      const f = await svc.listFilter(v, B1);
      const q = applyPinned(new FakeQuery(), f, ME, B1).eq('branch_id', B1);
      expect(q.run(ROWS).some((r) => r.branch_id === null)).toBe(false);
    });
  });

  it('a restricted user can never list another branch, even when asking for it or holding view.all', async () => {
    const svc = build(GRANTS, null);
    const f = await svc.listFilter(viewer('owner', ME, B1), B2);
    expect(f.kind).toBe('deny');
    const q = apply(new FakeQuery(), f, ME);
    expect(q.run(ROWS)).toEqual([]);
  });

  it('fails closed when permissions cannot be read: only own rows, never the whole branch', async () => {
    const failing = new InvoiceViewScopeService(
      {
        hasPermission: () => Promise.reject(new Error('down')),
        hasPermissionForUser: () => Promise.reject(new Error('down')),
      } as unknown as PermissionsService,
      new BranchAuthorizationService({} as never),
      {} as never,
    );
    const v = viewer('owner', ME, B1);
    const f = await failing.listFilter(v, null);
    const rows = apply(new FakeQuery(), f, ME).run(ROWS);
    // only the viewer's own rows - plus carts parked as shared inside their own branch (that rule
    // needs no permission at all); never someone else's private cart, never another branch
    expect(
      rows.every(
        (r) =>
          r.cashier_id === ME ||
          (r.held &&
            r.held_visibility === 'all_cashiers' &&
            r.branch_id === B1),
      ),
    ).toBe(true);
    expect(rows.some((r) => r.branch_id === B2)).toBe(false);
    expect(
      rows.some(
        (r) => r.held && r.held_by === OTHER && r.held_visibility === 'self',
      ),
    ).toBe(false);
  });

  it('view.all, view.branch and the owner role never lift the privacy of a private parked cart', async () => {
    for (const [role, branch] of [
      ['owner', null],
      ['owner', B1],
      ['manager', null],
      ['manager', B1],
    ] as const) {
      const svc = build(GRANTS, null);
      const v = viewer(role, ME, branch);
      const f = await svc.listFilter(v, null);
      const rows = apply(new FakeQuery(), f, ME).run(ROWS);
      expect(
        rows.some(
          (r) => r.held && r.held_visibility === 'self' && r.held_by === OTHER,
        ),
      ).toBe(false);
      // ...while their own private cart and a colleague's shared cart (their scope) stay visible
      expect(rows.some((r) => r.held && r.held_by === ME)).toBe(true);
      expect(
        rows.some(
          (r) =>
            r.held &&
            r.held_by === OTHER &&
            r.held_visibility === 'all_cashiers',
        ),
      ).toBe(true);
    }
  });

  it('the three read routes agree: a held row is judged by the same rule everywhere', async () => {
    const svc = build(GRANTS, null);
    for (const [role, branch] of [
      ['cashier', B1],
      ['manager', B1],
      ['owner', null],
    ] as const) {
      const v = viewer(role, ME, branch);
      for (const r of ROWS.filter((x) => x.held)) {
        expect(await svc.canView(v, r, 'invoice')).toBe(
          await svc.canViewHeld(v, r),
        );
      }
    }
  });

  it('rejects anything that is not a UUID before it reaches a filter string', async () => {
    const svc = build(GRANTS, null);
    const evil = viewer('cashier', ME, 'x),id.neq.0');
    expect((await svc.listFilter(evil, null)).kind).toBe('deny');
    expect(
      (await svc.listFilter(viewer('cashier', 'bad,id', B1), null)).kind,
    ).toBe('deny');
    expect(
      (await svc.listFilter(viewer('owner', ME, null), 'b2,or')).kind,
    ).toBe('deny');
  });

  it('cache tag is shared only for central whole-scope viewers', async () => {
    const svc = build(GRANTS, null);
    const central = await svc.listFilter(viewer('owner', ME, null), null);
    const restricted = await svc.listFilter(viewer('owner', ME, B1), null);
    const cashier = await svc.listFilter(viewer('cashier', ME, null), null);
    expect(central.kind === 'allow' && central.cacheTag).toBe('shared');
    expect(restricted.kind === 'allow' && restricted.cacheTag).toContain(ME);
    expect(cashier.kind === 'allow' && cashier.cacheTag).toContain(ME);
  });
});

describe('held orders (canViewHeld)', () => {
  const held = (over: Record<string, unknown>) => ({
    branch_id: B1,
    cashier_id: OTHER,
    table_id: null,
    held: true,
    held_by: OTHER,
    held_visibility: 'self',
    ...over,
  });

  it('private hold: only the holder; shared hold: any user of the branch', async () => {
    const svc = build(GRANTS, null);
    const me = viewer('cashier', ME, B1);
    expect(await svc.canViewHeld(me, held({}))).toBe(false);
    expect(await svc.canViewHeld(me, held({ held_by: ME }))).toBe(true);
    expect(
      await svc.canViewHeld(me, held({ held_visibility: 'all_cashiers' })),
    ).toBe(true);
  });

  it('view.all does not widen a private hold of someone else', async () => {
    const svc = build(GRANTS, null);
    expect(await svc.canViewHeld(viewer('owner', ME, null), held({}))).toBe(
      false,
    );
  });

  it('a shared hold of another branch stays hidden from a restricted user', async () => {
    const svc = build(GRANTS, null);
    expect(
      await svc.canViewHeld(
        viewer('cashier', ME, B1),
        held({ branch_id: B2, held_visibility: 'all_cashiers' }),
      ),
    ).toBe(false);
  });

  it('a non-held order is never served as a held order', async () => {
    const svc = build(GRANTS, null);
    expect(
      await svc.canViewHeld(
        viewer('owner', ME, null),
        held({ held: false, held_by: ME }),
      ),
    ).toBe(false);
    expect(await svc.canViewHeld(viewer('owner', ME, null), null)).toBe(false);
  });
});

describe('the real list query: one explicit PostgREST logic tree', () => {
  const calls: Array<[string, unknown[]]> = [];
  const stub = (() => {
    const handler: ProxyHandler<object> = {
      get: (_t, prop: string) => {
        if (prop === 'then') return undefined;
        return (...args: unknown[]) => {
          calls.push([prop, args]);
          if (prop === 'range')
            return Promise.resolve({ data: [], error: null });
          return proxy;
        };
      },
    };
    const proxy: unknown = new Proxy({}, handler);
    return { from: () => proxy };
  })();
  const repo = new InvoicesRepository(stub as never, {} as never);

  const balanced = (s: string) => {
    let d = 0;
    for (const ch of s) {
      if (ch === '(') d++;
      if (ch === ')') d--;
      if (d < 0) return false;
    }
    return d === 0;
  };

  it('sends exactly ONE `or` parameter that carries the open-table rule and the visibility rule, next to a separate tenant eq', async () => {
    calls.length = 0;
    const svc = build(GRANTS, null);
    const v = viewer('cashier', ME, B1);
    const filter = await svc.listFilter(v, B1);
    await repo.findAll(
      { tenantId: T, branchId: B1, isolated: false },
      B1,
      undefined,
      undefined,
      undefined,
      undefined,
      { filter, userId: ME },
    );
    const ors = calls.filter(([m]) => m === 'or');
    expect(ors).toHaveLength(1); // never two `or` parameters left to combine by chance
    const expr = ors[0][1][0] as string;
    expect(
      expr.startsWith('and(or(table_id.is.null,status.neq.pending),or('),
    ).toBe(true);
    expect(balanced(expr)).toBe(true);
    expect(expr).toContain('held.is.false');
    expect(expr).toContain('held.is.true');
    // the tenant is its own top-level condition, never inside the OR
    expect(
      calls.some(([m, a]) => m === 'eq' && a[0] === 'tenant_id' && a[1] === T),
    ).toBe(true);
    expect(expr).not.toContain('tenant_id');
  });

  it('every shape the filter can take yields a balanced tree whose alternatives are all closed', async () => {
    for (const c of CASES) {
      calls.length = 0;
      const filter = await build(GRANTS, c.shift).listFilter(
        c.v,
        c.requested ?? null,
      );
      if (filter.kind === 'deny') continue;
      (
        repo as unknown as {
          applyViewFilter: (
            q: unknown,
            f: InvoiceListFilter,
            me: string,
            also?: string,
          ) => unknown;
        }
      ).applyViewFilter(
        new Proxy(
          {},
          {
            get:
              () =>
              (...a: unknown[]) => {
                calls.push(['or', a]);
                return {};
              },
          },
        ),
        filter,
        c.v.userId,
        'or(table_id.is.null,status.neq.pending)',
      );
      const expr = calls[0][1][0] as string;
      expect(balanced(expr)).toBe(true);
      expect(expr).not.toMatch(/,,|\(,|,\)/);
    }
  });
});
