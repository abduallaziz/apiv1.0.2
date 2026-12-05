import { ConflictException } from '@nestjs/common';
import { ItemsService } from './items.service';
import { ItemsRepository } from './repositories/items.repository';
import { UpdateItemDto } from './dto/update-item.dto';

type StockRow = { variant_id: string | null; qty: number };
type Opts = {
  has_inventory?: boolean | null;
  has_variants?: boolean | null;
  stock?: StockRow[];
  // is_active flag per variant (soft-deleted = false)
  variants?: boolean[];
};

const MSG_DISABLE_VARIANTS =
  'Cannot disable variants while the item has active variants or variant stock — remove the variants and adjust their stock to zero first';
const MSG_ENABLE_VARIANTS =
  'Cannot enable variants while the item has parent-level stock — adjust it to zero first';
const MSG_DISABLE_INVENTORY =
  'Cannot disable inventory tracking while stock is on hand — adjust the stock to zero first';

/** In-memory stand-in for the two guard queries, same semantics as the SQL. */
function setup(o: Opts = {}) {
  const stock = o.stock ?? [];
  const variants = o.variants ?? [];
  const repo = {
    findById: jest.fn().mockResolvedValue({
      id: 'i1',
      category_id: null,
      costing_method: 'average',
      has_inventory: o.has_inventory === undefined ? true : o.has_inventory,
      has_variants: o.has_variants === undefined ? false : o.has_variants,
    }),
    sumStockAcrossWarehouses: jest.fn().mockResolvedValue(0),
    findCategoryScope: jest.fn(),
    hasNonZeroStock: jest.fn(
      (_t: string, _i: string, level: 'any' | 'parent' | 'variant') =>
        Promise.resolve(
          stock.some(
            (r) =>
              r.qty !== 0 &&
              (level === 'any' ||
                (level === 'parent' && r.variant_id === null) ||
                (level === 'variant' && r.variant_id !== null)),
          ),
        ),
    ),
    hasActiveVariants: jest.fn(() => Promise.resolve(variants.some((a) => a))),
    update: jest.fn((_i: string, _t: string, p: object) => Promise.resolve(p)),
  };
  const cache = { get: jest.fn(), set: jest.fn(), delByPrefix: jest.fn() };
  const svc = new ItemsService(
    repo as never,
    cache as never,
    { generateForItem: jest.fn() } as never,
  );
  const run = (dto: UpdateItemDto) => svc.update('i1', 't1', dto);
  return { repo, run };
}

const P = (qty: number): StockRow => ({ variant_id: null, qty });
const V = (qty: number, id = 'v1'): StockRow => ({ variant_id: id, qty });

describe('API-F2 has_inventory true → false', () => {
  const dto = { has_inventory: false } as UpdateItemDto;
  it.each([
    ['positive parent stock', [P(5)]],
    ['negative parent stock', [P(-3)]],
    ['positive variant stock', [V(2)]],
    ['negative variant stock', [V(-2)]],
    ['opposite balances across two warehouses', [P(5), P(-5)]],
    ['opposite balances parent vs variant', [P(5), V(-5)]],
    ['opposite balances between two variants', [V(5, 'v1'), V(-5, 'v2')]],
  ])('rejects with 409: %s', async (_n, stock) => {
    const { run, repo } = setup({ stock });
    await expect(run(dto)).rejects.toThrow(MSG_DISABLE_INVENTORY);
    await expect(run(dto)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it.each([
    ['all rows zero', [P(0), V(0)]],
    ['no stock rows', []],
  ])('accepts: %s', async (_n, stock) => {
    const { run, repo } = setup({ stock });
    await run(dto);
    expect(repo.update).toHaveBeenCalled();
  });
});

describe('API-F2 has_variants true → false', () => {
  const dto = { has_variants: false } as UpdateItemDto;
  it('rejects with an active variant (no stock)', async () => {
    const { run, repo } = setup({ has_variants: true, variants: [true] });
    await expect(run(dto)).rejects.toThrow(MSG_DISABLE_VARIANTS);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('rejects with a soft-deleted variant that still has stock', async () => {
    const { run, repo } = setup({
      has_variants: true,
      variants: [false],
      stock: [V(4)],
    });
    await expect(run(dto)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('rejects negative variant stock and opposite balances between variants', async () => {
    for (const stock of [[V(-1)], [V(3, 'a'), V(-3, 'b')]]) {
      const { run, repo } = setup({
        has_variants: true,
        variants: [false],
        stock,
      });
      await expect(run(dto)).rejects.toBeInstanceOf(ConflictException);
      expect(repo.update).not.toHaveBeenCalled();
    }
  });
  it('accepts soft-deleted variants whose balance is zero', async () => {
    const { run, repo } = setup({
      has_variants: true,
      variants: [false, false],
      stock: [V(0, 'a'), V(0, 'b')],
    });
    await run(dto);
    expect(repo.update).toHaveBeenCalled();
  });
  it('accepts an item with no variants and no stock rows', async () => {
    const { run, repo } = setup({ has_variants: true });
    await run(dto);
    expect(repo.update).toHaveBeenCalled();
  });
  it('parent-level stock alone does not block disabling variants', async () => {
    const { run, repo } = setup({ has_variants: true, stock: [P(9)] });
    await run(dto);
    expect(repo.update).toHaveBeenCalled();
  });
});

describe('API-F2 has_variants false → true', () => {
  const dto = { has_variants: true } as UpdateItemDto;
  it.each([
    ['positive parent stock', [P(5)]],
    ['negative parent stock', [P(-1)]],
    ['opposite parent balances in two warehouses', [P(5), P(-5)]],
  ])('rejects with 409: %s', async (_n, stock) => {
    const { run, repo } = setup({ has_variants: false, stock });
    await expect(run(dto)).rejects.toThrow(MSG_ENABLE_VARIANTS);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('accepts when only variant-level stock exists', async () => {
    const { run, repo } = setup({ has_variants: false, stock: [V(3)] });
    await run(dto);
    expect(repo.update).toHaveBeenCalled();
  });
  it('accepts with no stock', async () => {
    const { run, repo } = setup({ has_variants: false });
    await run(dto);
    expect(repo.update).toHaveBeenCalled();
  });
});

describe('API-F2 transitions that must not fire the guard', () => {
  const heavy: Opts = {
    stock: [P(5), V(-2)],
    variants: [true],
  };
  it('re-sending the current values changes nothing', async () => {
    const { run, repo } = setup({
      ...heavy,
      has_inventory: true,
      has_variants: true,
    });
    await run({ has_inventory: true, has_variants: true } as UpdateItemDto);
    expect(repo.hasNonZeroStock).not.toHaveBeenCalled();
    expect(repo.hasActiveVariants).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });
  it('re-sending false for flags that are already false', async () => {
    const { run, repo } = setup({
      ...heavy,
      has_inventory: false,
      has_variants: false,
    });
    await run({ has_inventory: false, has_variants: false } as UpdateItemDto);
    expect(repo.hasNonZeroStock).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });
  it('editing name, price or category without flags', async () => {
    const { run, repo } = setup(heavy);
    await run({ name: 'n', price: 3 } as UpdateItemDto);
    expect(repo.hasNonZeroStock).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });
  it('enabling inventory tracking repairs an existing state', async () => {
    const { run, repo } = setup({ ...heavy, has_inventory: false });
    await run({ has_inventory: true } as UpdateItemDto);
    expect(repo.hasNonZeroStock).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });
  it('enabling variants on an item with orphan variants is allowed without parent stock', async () => {
    const { run, repo } = setup({
      has_variants: false,
      variants: [true],
      stock: [V(2)],
    });
    await run({ has_variants: true } as UpdateItemDto);
    expect(repo.update).toHaveBeenCalled();
  });
});

describe('API-F2 both flags in one request', () => {
  it('checks each flag against its own current value', async () => {
    const { run, repo } = setup({
      has_inventory: true,
      has_variants: true,
      variants: [false],
      stock: [V(0)],
    });
    await run({ has_inventory: false, has_variants: false } as UpdateItemDto);
    expect(repo.update).toHaveBeenCalled();
  });
  it('rejects when either transition is blocked', async () => {
    const { run, repo } = setup({
      has_inventory: true,
      has_variants: true,
      stock: [V(1)],
    });
    await expect(
      run({ has_inventory: false, has_variants: false } as UpdateItemDto),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('turning variants on while turning inventory off is judged per flag', async () => {
    const { run, repo } = setup({ has_variants: false, stock: [P(2)] });
    await expect(
      run({ has_variants: true, has_inventory: false } as UpdateItemDto),
    ).rejects.toThrow(MSG_ENABLE_VARIANTS);
    expect(repo.update).not.toHaveBeenCalled();
  });
});

describe('API-F2 fail-closed', () => {
  it.each([
    ['hasNonZeroStock', { has_inventory: false }, { has_inventory: true }],
    ['hasActiveVariants', { has_variants: false }, { has_variants: true }],
  ])('a failing %s lookup blocks the write', async (fn, dto, cur) => {
    const { run, repo } = setup(cur);
    (repo as never as Record<string, jest.Mock>)[fn].mockRejectedValueOnce(
      new Error('db down'),
    );
    await expect(run(dto as UpdateItemDto)).rejects.toThrow('db down');
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('a failing stock lookup after an empty variant lookup still blocks', async () => {
    const { run, repo } = setup({ has_variants: true });
    repo.hasNonZeroStock.mockRejectedValueOnce(new Error('db down'));
    await expect(run({ has_variants: false } as UpdateItemDto)).rejects.toThrow(
      'db down',
    );
    expect(repo.update).not.toHaveBeenCalled();
  });
});

describe('API-F2 isolation from other items / tenants and API-N1', () => {
  it('queries are scoped to the tenant and the item being updated', async () => {
    const { run, repo } = setup({ has_variants: true });
    await run({ has_variants: false, has_inventory: false } as UpdateItemDto);
    expect(repo.hasActiveVariants).toHaveBeenCalledWith('i1', 't1');
    for (const call of repo.hasNonZeroStock.mock.calls) {
      expect(call[0]).toBe('t1');
      expect(call[1]).toBe('i1');
    }
  });
  it('a category-scope rejection still wins and nothing is written', async () => {
    const { run, repo } = setup({});
    repo.findById.mockResolvedValue({
      id: 'i1',
      category_id: 'c-other',
      has_inventory: true,
      has_variants: false,
    });
    repo.findCategoryScope.mockResolvedValue(null);
    await expect(
      run({ has_inventory: false } as UpdateItemDto),
    ).rejects.toThrow('Category not found');
    expect(repo.update).not.toHaveBeenCalled();
  });
});

describe('API-F2 repository query shape', () => {
  const calls = (b: unknown) => b as Array<[string, unknown[]]>;
  function proxyFor(result: unknown) {
    const log: Array<[string, unknown[]]> = [];
    const proxy: any = new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === 'then') return (r: (v: unknown) => unknown) => r(result);
          return (...a: unknown[]) => {
            log.push([prop, a]);
            return proxy;
          };
        },
      },
    );
    return { log, from: jest.fn(() => proxy) };
  }
  const has = (l: Array<[string, unknown[]]>, m: string, ...a: unknown[]) =>
    l.some(([n, args]) => n === m && a.every((v, i) => args[i] === v));

  it.each(['any', 'parent', 'variant'] as const)(
    '%s: existence query on <> 0, scoped by tenant and item, limit 1',
    async (level) => {
      const p = proxyFor({ data: [{ item_id: 'i1' }], error: null });
      const repo = new ItemsRepository({ from: p.from } as never);
      await expect(repo.hasNonZeroStock('t1', 'i1', level)).resolves.toBe(true);
      expect(p.from).toHaveBeenCalledWith('stock_levels');
      expect(has(calls(p.log), 'eq', 'tenant_id', 't1')).toBe(true);
      expect(has(calls(p.log), 'eq', 'item_id', 'i1')).toBe(true);
      expect(has(calls(p.log), 'neq', 'quantity_on_hand', 0)).toBe(true);
      expect(has(calls(p.log), 'limit', 1)).toBe(true);
      expect(has(calls(p.log), 'is', 'variant_id', null)).toBe(
        level === 'parent',
      );
      expect(has(calls(p.log), 'not', 'variant_id', 'is')).toBe(
        level === 'variant',
      );
    },
  );
  it('returns false for no rows and throws on a query error', async () => {
    const none = proxyFor({ data: [], error: null });
    await expect(
      new ItemsRepository({ from: none.from } as never).hasNonZeroStock(
        't',
        'i',
        'any',
      ),
    ).resolves.toBe(false);
    const bad = proxyFor({ data: null, error: new Error('boom') });
    await expect(
      new ItemsRepository({ from: bad.from } as never).hasNonZeroStock(
        't',
        'i',
        'any',
      ),
    ).rejects.toThrow('boom');
    await expect(
      new ItemsRepository({ from: bad.from } as never).hasActiveVariants(
        'i',
        't',
      ),
    ).rejects.toThrow('boom');
  });
  it('hasActiveVariants filters active variants of the tenant item', async () => {
    const p = proxyFor({ data: [{ id: 'v' }], error: null });
    await expect(
      new ItemsRepository({ from: p.from } as never).hasActiveVariants(
        'i1',
        't1',
      ),
    ).resolves.toBe(true);
    expect(p.from).toHaveBeenCalledWith('item_variants');
    expect(has(calls(p.log), 'eq', 'is_active', true)).toBe(true);
    expect(has(calls(p.log), 'eq', 'tenant_id', 't1')).toBe(true);
  });
});
