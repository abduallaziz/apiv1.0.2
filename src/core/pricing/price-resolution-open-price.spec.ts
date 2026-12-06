import { PriceResolutionService } from './price-resolution.service';

interface ItemRow {
  price: number;
  is_open_price?: boolean;
  is_active: boolean;
  deleted_at: string | null;
}

// Fake Supabase: only the `items` read PriceResolutionService does first.
interface FakeBuilder {
  select: () => FakeBuilder;
  eq: (c: string, v: unknown) => FakeBuilder;
  maybeSingle: () => Promise<{ data: ItemRow | null; error: null }>;
}

function makeService(items: Record<string, ItemRow>) {
  const supabase = {
    from(table: string): FakeBuilder {
      const eqs: Record<string, unknown> = {};
      const b: FakeBuilder = {
        select: () => b,
        eq: (c: string, v: unknown) => {
          eqs[c] = v;
          return b;
        },
        maybeSingle: () => {
          if (table !== 'items') throw new Error(`unfixtured ${table}`);
          return Promise.resolve({
            data: items[eqs['id'] as string] ?? null,
            error: null,
          });
        },
      };
      return b;
    },
  };
  const permissions = { hasPermissionForEnforcedMode: jest.fn() };
  const roles = { resolveEffectiveRole: jest.fn() };
  const service = new PriceResolutionService(
    supabase as never,
    permissions as never,
    roles as never,
  );
  return { service, permissions, roles };
}

const BASE = {
  userId: 'u1',
  tenantId: 't1',
  branchId: 'b1',
  itemId: 'open-1',
  hasInvoiceLevelDiscount: false,
};
const OPEN: ItemRow = {
  price: 0,
  is_open_price: true,
  is_active: true,
  deleted_at: null,
};

describe('PriceResolutionService — open-price items', () => {
  it('accepts the cashier-entered positive price as the price (normal sale, no override machinery)', async () => {
    const { service, permissions, roles } = makeService({ 'open-1': OPEN });
    const r = await service.resolvePrice({ ...BASE, requestedUnitPrice: 60 });
    expect(r).toEqual({ kind: 'no_override', officialUnitPrice: 60 });
    expect(permissions.hasPermissionForEnforcedMode).not.toHaveBeenCalled();
    expect(roles.resolveEffectiveRole).not.toHaveBeenCalled();
  });

  it.each([0, -5, NaN])(
    'rejects an open-price line with price %p (never free / never invalid)',
    async (bad) => {
      const { service } = makeService({ 'open-1': OPEN });
      const r = await service.resolvePrice({
        ...BASE,
        requestedUnitPrice: bad,
      });
      expect(r).toMatchObject({
        kind: 'rejected',
        reasonCode: 'open_price_required',
      });
    },
  );

  it('a normal fixed-price item is unchanged: server price wins, increase still needs the override path', async () => {
    const { service } = makeService({
      'fixed-1': {
        price: 40,
        is_open_price: false,
        is_active: true,
        deleted_at: null,
      },
    });
    const same = await service.resolvePrice({
      ...BASE,
      itemId: 'fixed-1',
      requestedUnitPrice: 40,
    });
    expect(same).toEqual({ kind: 'no_override', officialUnitPrice: 40 });
  });

  it('an item row without the flag (pre-migration shape) behaves as fixed-price', async () => {
    const { service } = makeService({
      'legacy-1': { price: 25, is_active: true, deleted_at: null },
    });
    const r = await service.resolvePrice({
      ...BASE,
      itemId: 'legacy-1',
      requestedUnitPrice: 25,
    });
    expect(r).toEqual({ kind: 'no_override', officialUnitPrice: 25 });
  });

  it('an inactive/deleted open-price item is still not found', async () => {
    const { service } = makeService({
      'open-1': { ...OPEN, is_active: false },
    });
    const r = await service.resolvePrice({ ...BASE, requestedUnitPrice: 50 });
    expect(r).toMatchObject({
      kind: 'rejected',
      reasonCode: 'item_or_variant_not_found',
    });
  });
});
