import { NotFoundException } from '@nestjs/common';
import { ItemsService } from './items.service';

function setup(slots: { id: string; sort_order: number }[]) {
  const repo = {
    findSortSlots: jest.fn().mockResolvedValue(slots),
    setSortOrder: jest.fn().mockResolvedValue(undefined),
  };
  const cache = { delByPrefix: jest.fn().mockResolvedValue(undefined) };
  const svc = new ItemsService(repo as never, cache as never, {} as never);
  return { svc, repo, cache };
}

describe('ItemsService.reorder', () => {
  it('re-lays the items over the slots they already occupy, in the requested order', async () => {
    const { svc, repo, cache } = setup([
      { id: 'a', sort_order: 10 },
      { id: 'b', sort_order: 11 },
      { id: 'c', sort_order: 30 },
    ]);
    await svc.reorder('t1', { ids: ['c', 'a', 'b'] }, null);
    expect(repo.setSortOrder.mock.calls).toEqual([
      ['t1', 'c', 10],
      ['t1', 'a', 11],
      ['t1', 'b', 30],
    ]);
    expect(cache.delByPrefix).toHaveBeenCalled();
  });

  it('keeps slots strictly increasing when existing values tie', async () => {
    const { svc, repo } = setup([
      { id: 'a', sort_order: 0 },
      { id: 'b', sort_order: 0 },
    ]);
    await svc.reorder('t1', { ids: ['b', 'a'] }, null);
    expect(repo.setSortOrder.mock.calls).toEqual([
      ['t1', 'b', 0],
      ['t1', 'a', 1],
    ]);
  });

  it('rejects ids outside the tenant/branch scope and writes nothing', async () => {
    const { svc, repo } = setup([{ id: 'a', sort_order: 1 }]);
    await expect(
      svc.reorder('t1', { ids: ['a', 'zzz'] }, null),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.setSortOrder).not.toHaveBeenCalled();
  });
});
