import { BadRequestException } from '@nestjs/common';
import { ItemsService } from './items.service';

const BR_A = 'branch-a';

type Cat = { id: string; branch_id: string | null; is_active: boolean | null };

function setup(opts: { cats?: Record<string, Cat>; current?: string | null }) {
  const repo = {
    findCategoryScope: jest.fn((id: string, tenant: string) =>
      Promise.resolve(tenant === 't1' ? (opts.cats?.[id] ?? null) : null),
    ),
    findById: jest.fn().mockResolvedValue({
      id: 'i1',
      category_id: opts.current ?? null,
      costing_method: 'average',
    }),
    create: jest.fn((_t: string, p: object) =>
      Promise.resolve({ id: 'i1', ...p }),
    ),
    update: jest.fn((_i: string, _t: string, p: object) => Promise.resolve(p)),
    nextSkuSequence: jest.fn().mockResolvedValue(1),
    sumStockForItems: jest.fn().mockResolvedValue(new Map()),
    sumStockAcrossWarehouses: jest.fn().mockResolvedValue(0),
  };
  const cache = { get: jest.fn(), set: jest.fn(), delByPrefix: jest.fn() };
  const barcodes = { generateForItem: jest.fn().mockResolvedValue(undefined) };
  const svc = new ItemsService(
    repo as never,
    cache as never,
    barcodes as never,
  );
  return { svc, repo };
}

const base = { name: 'x', type: 'product', operation_type: 'sell', price: 1 };
const ok = (b: string | null, active = true): Cat => ({
  id: 'c',
  branch_id: b,
  is_active: active,
});

describe('ItemsService category isolation (API-N1)', () => {
  it('create: rejects a category of another tenant (non-isolated)', async () => {
    const { svc, repo } = setup({ cats: {} });
    await expect(
      svc.create('t1', { ...base, category_id: 'other' } as never),
    ).rejects.toThrow('Category not found');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('create: rejects another branch under isolation', async () => {
    const { svc } = setup({ cats: { c: ok('branch-b') } });
    await expect(
      svc.create('t1', { ...base, category_id: 'c' } as never, BR_A),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('create: accepts a category of any branch when not isolated', async () => {
    const { svc } = setup({ cats: { c: ok('branch-b') } });
    await expect(
      svc.create('t1', { ...base, category_id: 'c' } as never),
    ).resolves.toBeDefined();
  });

  it('create: rejects an inactive category', async () => {
    const { svc } = setup({ cats: { c: ok(BR_A, false) } });
    await expect(
      svc.create('t1', { ...base, category_id: 'c' } as never, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('create: no category_id needs no lookup', async () => {
    const { svc, repo } = setup({});
    await svc.create('t1', base as never);
    expect(repo.findCategoryScope).not.toHaveBeenCalled();
  });

  it('update: explicit null removes the category without a lookup', async () => {
    const { svc, repo } = setup({ current: 'c', cats: { c: ok('branch-b') } });
    await svc.update('i1', 't1', { category_id: null } as never, BR_A);
    expect(repo.findCategoryScope).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });

  it('update: a different category must be active and in scope', async () => {
    const { svc } = setup({
      current: 'old',
      cats: { n: ok(BR_A, false), old: ok(BR_A) },
    });
    await expect(
      svc.update('i1', 't1', { category_id: 'n' } as never, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('update: unchanged inactive category is accepted', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok(BR_A, false) } });
    await expect(
      svc.update('i1', 't1', { category_id: 'c' } as never, BR_A),
    ).resolves.toBeDefined();
  });

  it('update: unchanged category of another branch is still rejected', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok('branch-b', false) } });
    await expect(
      svc.update('i1', 't1', { category_id: 'c' } as never, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('update: omitted field checks the current category (other branch rejected)', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok('branch-b') } });
    await expect(
      svc.update('i1', 't1', { name: 'y' } as never, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('update: omitted field with a missing current category is rejected', async () => {
    const { svc } = setup({ current: 'gone', cats: {} });
    await expect(
      svc.update('i1', 't1', { name: 'y' } as never),
    ).rejects.toThrow('Category not found');
  });

  it('update: omitted field tolerates an inactive current category', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok(BR_A, false) } });
    await expect(
      svc.update('i1', 't1', { name: 'y' } as never, BR_A),
    ).resolves.toBeDefined();
  });

  it('update: omitted field with no current category needs no lookup', async () => {
    const { svc, repo } = setup({ current: null });
    await svc.update('i1', 't1', { name: 'y' } as never, BR_A);
    expect(repo.findCategoryScope).not.toHaveBeenCalled();
  });
});
