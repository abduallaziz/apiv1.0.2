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
  if (m[2] === 'is.null') return v === null;
  if (m[2] === 'not.is.null') return v !== null;
  if (m[2].startsWith('eq.')) return v === m[2].slice(3);
  throw new Error(`unsupported operator: ${expr}`);
}

class FakeQuery {
  preds: Array<(r: Row) => boolean> = [];
  eq(col: string, val: string) {
    this.preds.push(
      (r) => (r as unknown as Record<string, unknown>)[col] === val,
    );
    return this;
  }
  or(expr: string) {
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
  const apply = (q: FakeQuery, f: InvoiceListFilter, me: string) =>
    (
      repo as unknown as {
        applyViewFilter: (
          q: FakeQuery,
          f: InvoiceListFilter,
          me: string,
        ) => FakeQuery;
      }
    ).applyViewFilter(q, f, me);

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
    expect(rows.every((r) => r.cashier_id === ME)).toBe(true);
    expect(rows.some((r) => r.branch_id === B2)).toBe(false);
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
