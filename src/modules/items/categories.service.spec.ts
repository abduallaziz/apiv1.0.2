import { ConflictException, NotFoundException } from '@nestjs/common';
import { CategoriesService } from './categories.service';

const TENANT = 'tenant-1';
const PREFIX = `items:list:tenant:${TENANT}:`;

function setup(existing?: Record<string, unknown> | null) {
  const repo = {
    findAll: jest.fn(),
    findById: jest.fn().mockResolvedValue(existing ?? null),
    findActiveByName: jest.fn().mockResolvedValue(null),
    create: jest
      .fn()
      .mockImplementation((_t, payload) => ({ id: 'new', ...payload })),
    update: jest
      .fn()
      .mockImplementation((id, _t, payload) => ({ id, ...payload })),
    hasLinkedItems: jest.fn().mockResolvedValue(false),
    softDelete: jest.fn().mockResolvedValue(undefined),
    findActiveIdsIn: jest.fn().mockImplementation((_t, ids) => ids),
    setSortOrder: jest.fn().mockResolvedValue(undefined),
  };
  const cache = { delByPrefix: jest.fn().mockResolvedValue(undefined) };
  const service = new CategoriesService(repo as never, cache as never);
  return { service, repo, cache };
}

const active = { id: 'c1', name: 'Washing', type: null, is_active: true };
const inactive = { ...active, is_active: false };

describe('CategoriesService', () => {
  describe('reorder', () => {
    it('writes 1..n in the given order and drops the items-list cache', async () => {
      const { service, repo, cache } = setup();
      await service.reorder(TENANT, { ids: ['b', 'a', 'c'] }, null);
      expect(repo.setSortOrder.mock.calls).toEqual([
        [TENANT, 'b', 1],
        [TENANT, 'a', 2],
        [TENANT, 'c', 3],
      ]);
      expect(cache.delByPrefix).toHaveBeenCalledWith(PREFIX);
    });

    it('rejects ids that are not active categories in scope, writing nothing', async () => {
      const { service, repo } = setup();
      repo.findActiveIdsIn.mockResolvedValue(['a']);
      await expect(
        service.reorder(TENANT, { ids: ['a', 'zzz'] }, null),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.setSortOrder).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('stores a category without a type and drops the items-list cache', async () => {
      const { service, repo, cache } = setup();
      const res = await service.create(TENANT, { name: '  Washing  ' }, null);
      expect(repo.create).toHaveBeenCalledWith(
        TENANT,
        { name: 'Washing' },
        null,
      );
      expect(res).toMatchObject({ name: 'Washing' });
      expect(res).not.toHaveProperty('type');
      expect(cache.delByPrefix).toHaveBeenCalledWith(PREFIX);
    });

    it('keeps a legacy type when one is sent', async () => {
      const { service, repo } = setup();
      await service.create(
        TENANT,
        { name: 'A', type: 'service' as never },
        null,
      );
      expect(repo.create).toHaveBeenCalledWith(
        TENANT,
        { name: 'A', type: 'service' },
        null,
      );
    });

    it('refuses a duplicate active name and does not touch the cache', async () => {
      const { service, repo, cache } = setup();
      repo.findActiveByName.mockResolvedValue({ id: 'other' });
      await expect(
        service.create(TENANT, { name: 'Washing' }, null),
      ).rejects.toThrow(ConflictException);
      expect(repo.create).not.toHaveBeenCalled();
      expect(cache.delByPrefix).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('renames, excludes itself from the duplicate check and drops the cache', async () => {
      const { service, repo, cache } = setup(active);
      await service.update('c1', TENANT, { name: ' Polish ' }, null);
      expect(repo.findActiveByName).toHaveBeenCalledWith(
        TENANT,
        'Polish',
        null,
        'c1',
      );
      expect(repo.update).toHaveBeenCalledWith('c1', TENANT, {
        name: 'Polish',
      });
      expect(cache.delByPrefix).toHaveBeenCalledWith(PREFIX);
    });

    it('refuses a rename onto an existing active name', async () => {
      const { service, repo, cache } = setup(active);
      repo.findActiveByName.mockResolvedValue({ id: 'other' });
      await expect(
        service.update('c1', TENANT, { name: 'Polish' }, null),
      ).rejects.toThrow(ConflictException);
      expect(repo.update).not.toHaveBeenCalled();
      expect(cache.delByPrefix).not.toHaveBeenCalled();
    });

    it('deactivating does not run the duplicate check', async () => {
      const { service, repo } = setup(active);
      await service.update('c1', TENANT, { is_active: false }, null);
      expect(repo.findActiveByName).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalled();
    });

    it('refuses to edit an inactive category', async () => {
      const { service, repo } = setup(inactive);
      await expect(
        service.update('c1', TENANT, { name: 'x' }, null),
      ).rejects.toThrow(NotFoundException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('allows reactivating an inactive category, checking its name first', async () => {
      const { service, repo } = setup(inactive);
      await service.update('c1', TENANT, { is_active: true }, null);
      expect(repo.findActiveByName).toHaveBeenCalledWith(
        TENANT,
        'Washing',
        null,
        'c1',
      );
      expect(repo.update).toHaveBeenCalledWith('c1', TENANT, {
        is_active: true,
      });
    });

    it('refuses reactivation when an active category has the same name', async () => {
      const { service, repo } = setup(inactive);
      repo.findActiveByName.mockResolvedValue({ id: 'other' });
      await expect(
        service.update('c1', TENANT, { is_active: true }, null),
      ).rejects.toThrow(ConflictException);
    });

    it('404 when the category does not exist', async () => {
      const { service } = setup(null);
      await expect(
        service.update('nope', TENANT, { name: 'x' }, null),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft-deletes an unused category and drops the cache', async () => {
      const { service, repo, cache } = setup(active);
      await service.remove('c1', TENANT, null);
      expect(repo.softDelete).toHaveBeenCalledWith('c1', TENANT);
      expect(cache.delByPrefix).toHaveBeenCalledWith(PREFIX);
    });

    it('refuses to delete a category that still has items', async () => {
      const { service, repo, cache } = setup(active);
      repo.hasLinkedItems.mockResolvedValue(true);
      await expect(service.remove('c1', TENANT, null)).rejects.toThrow(
        ConflictException,
      );
      expect(repo.softDelete).not.toHaveBeenCalled();
      expect(cache.delByPrefix).not.toHaveBeenCalled();
    });

    it('404 when deleting an already removed category', async () => {
      const { service, repo } = setup(inactive);
      await expect(service.remove('c1', TENANT, null)).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.softDelete).not.toHaveBeenCalled();
    });
  });
});
