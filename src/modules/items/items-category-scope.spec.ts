import { BadRequestException } from '@nestjs/common';
import { ItemsService } from './items.service';
import { ItemType, OperationType } from './dto/create-item.dto';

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

const base = {
  name: 'x',
  type: ItemType.PRODUCT,
  operation_type: OperationType.SELL,
  price: 1,
};
const ok = (b: string | null, active = true): Cat => ({
  id: 'c',
  branch_id: b,
  is_active: active,
});

describe('ItemsService category isolation (API-N1)', () => {
  it('create: rejects a category of another tenant (non-isolated)', async () => {
    const { svc, repo } = setup({ cats: {} });
    await expect(
      svc.create('t1', { ...base, category_id: 'other' }),
    ).rejects.toThrow('Category not found');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('create: rejects another branch under isolation', async () => {
    const { svc } = setup({ cats: { c: ok('branch-b') } });
    await expect(
      svc.create('t1', { ...base, category_id: 'c' }, BR_A),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('create: accepts a category of any branch when not isolated', async () => {
    const { svc } = setup({ cats: { c: ok('branch-b') } });
    await expect(
      svc.create('t1', { ...base, category_id: 'c' }),
    ).resolves.toBeDefined();
  });

  it('create: rejects an inactive category', async () => {
    const { svc } = setup({ cats: { c: ok(BR_A, false) } });
    await expect(
      svc.create('t1', { ...base, category_id: 'c' }, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('create: no category_id needs no lookup', async () => {
    const { svc, repo } = setup({});
    await svc.create('t1', base);
    expect(repo.findCategoryScope).not.toHaveBeenCalled();
  });

  it('update: explicit null removes the category without a lookup', async () => {
    const { svc, repo } = setup({ current: 'c', cats: { c: ok('branch-b') } });
    await svc.update('i1', 't1', { category_id: null }, BR_A);
    expect(repo.findCategoryScope).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });

  it('update: a different category must be active and in scope', async () => {
    const { svc } = setup({
      current: 'old',
      cats: { n: ok(BR_A, false), old: ok(BR_A) },
    });
    await expect(
      svc.update('i1', 't1', { category_id: 'n' }, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('update: unchanged inactive category is accepted', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok(BR_A, false) } });
    await expect(
      svc.update('i1', 't1', { category_id: 'c' }, BR_A),
    ).resolves.toBeDefined();
  });

  it('update: unchanged category of another branch is still rejected', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok('branch-b', false) } });
    await expect(
      svc.update('i1', 't1', { category_id: 'c' }, BR_A),
    ).rejects.toThrow('Category not found');
  });

  it('update: omitted field checks the current category (other branch rejected)', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok('branch-b') } });
    await expect(svc.update('i1', 't1', { name: 'y' }, BR_A)).rejects.toThrow(
      'Category not found',
    );
  });

  it('update: omitted field with a missing current category is rejected', async () => {
    const { svc } = setup({ current: 'gone', cats: {} });
    await expect(svc.update('i1', 't1', { name: 'y' })).rejects.toThrow(
      'Category not found',
    );
  });

  it('update: omitted field tolerates an inactive current category', async () => {
    const { svc } = setup({ current: 'c', cats: { c: ok(BR_A, false) } });
    await expect(
      svc.update('i1', 't1', { name: 'y' }, BR_A),
    ).resolves.toBeDefined();
  });

  it('update: omitted field with no current category needs no lookup', async () => {
    const { svc, repo } = setup({ current: null });
    await svc.update('i1', 't1', { name: 'y' }, BR_A);
    expect(repo.findCategoryScope).not.toHaveBeenCalled();
  });

  it('create: a failing category lookup blocks the write', async () => {
    const { svc, repo } = setup({});
    repo.findCategoryScope.mockRejectedValueOnce(new Error('db down'));
    await expect(
      svc.create('t1', { ...base, category_id: 'c' }),
    ).rejects.toThrow('db down');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('update: a failing category lookup blocks the write', async () => {
    const { svc, repo } = setup({ current: 'c' });
    repo.findCategoryScope.mockRejectedValueOnce(new Error('db down'));
    await expect(svc.update('i1', 't1', { name: 'y' })).rejects.toThrow(
      'db down',
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('update: a rejected category never reaches the write', async () => {
    const { svc, repo } = setup({ current: 'c', cats: { c: ok('branch-b') } });
    await expect(svc.update('i1', 't1', { name: 'y' }, BR_A)).rejects.toThrow(
      'Category not found',
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('update: a bad legacy link can be fixed with a valid new category', async () => {
    const { svc, repo } = setup({
      current: 'bad',
      cats: { bad: ok('branch-b'), good: ok(BR_A) },
    });
    await svc.update('i1', 't1', { category_id: 'good' }, BR_A);
    expect(repo.update).toHaveBeenCalled();
  });

  it('update: a bad legacy link can be cleared with explicit null', async () => {
    const { svc, repo } = setup({
      current: 'bad',
      cats: { bad: ok('branch-b') },
    });
    await svc.update('i1', 't1', { category_id: null }, BR_A);
    expect(repo.update).toHaveBeenCalled();
  });
});
