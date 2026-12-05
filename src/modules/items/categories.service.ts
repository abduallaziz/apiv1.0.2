import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CategoriesRepository } from './repositories/categories.repository';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { ReorderCategoriesDto } from './dto/reorder-categories.dto';
import { RedisCacheService } from '../../core/cache/redis-cache.service';
import { itemsListCachePrefix } from './items.service';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categoriesRepo: CategoriesRepository,
    private readonly cache: RedisCacheService,
  ) {}

  /**
   * The cached items list embeds each item's category name, so any change to a
   * category must drop it — otherwise a rename shows the old name for the whole
   * list TTL (cashier cart chips, items table).
   */
  private async invalidateItemsList(tenantId: string): Promise<void> {
    await this.cache.delByPrefix(itemsListCachePrefix(tenantId));
  }

  private async assertNameAvailable(
    tenantId: string,
    name: string,
    branchId?: string | null,
    excludeId?: string,
  ): Promise<void> {
    const clash = await this.categoriesRepo.findActiveByName(
      tenantId,
      name,
      branchId,
      excludeId,
    );
    if (clash) {
      throw new ConflictException('A category with this name already exists');
    }
  }

  async findAll(tenantId: string, type?: string, branchId?: string | null) {
    return this.categoriesRepo.findAll(tenantId, type, branchId);
  }

  async reorder(
    tenantId: string,
    dto: ReorderCategoriesDto,
    branchId?: string | null,
  ) {
    const valid = await this.categoriesRepo.findActiveIdsIn(
      tenantId,
      dto.ids,
      branchId,
    );
    if (valid.length !== dto.ids.length) {
      throw new NotFoundException('Category not found');
    }
    for (let i = 0; i < dto.ids.length; i++) {
      await this.categoriesRepo.setSortOrder(tenantId, dto.ids[i], i + 1);
    }
    await this.invalidateItemsList(tenantId);
    return { ok: true };
  }

  async findById(id: string, tenantId: string, branchId?: string | null) {
    const category = await this.categoriesRepo.findById(id, tenantId, branchId);
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async create(
    tenantId: string,
    dto: CreateCategoryDto,
    branchId?: string | null,
  ) {
    const name = dto.name.trim();
    await this.assertNameAvailable(tenantId, name, branchId);
    const created = await this.categoriesRepo.create(
      tenantId,
      { ...dto, name },
      branchId,
    );
    await this.invalidateItemsList(tenantId);
    return created;
  }

  async update(
    id: string,
    tenantId: string,
    dto: UpdateCategoryDto,
    branchId?: string | null,
  ) {
    const existing = await this.findById(id, tenantId, branchId);
    // A removed (inactive) category cannot be edited — except to reactivate it.
    if (existing.is_active === false && dto.is_active !== true) {
      throw new NotFoundException('Category not found');
    }
    const payload: Record<string, unknown> = { ...dto };
    const nextName =
      dto.name !== undefined ? dto.name.trim() : (existing.name as string);
    if (dto.name !== undefined) payload.name = nextName;
    // Renaming, or bringing an inactive category back, must not collide.
    if (dto.name !== undefined || dto.is_active === true) {
      await this.assertNameAvailable(tenantId, nextName, branchId, id);
    }
    const updated = await this.categoriesRepo.update(id, tenantId, payload);
    await this.invalidateItemsList(tenantId);
    return updated;
  }

  async remove(id: string, tenantId: string, branchId?: string | null) {
    const existing = await this.findById(id, tenantId, branchId);
    if (existing.is_active === false) {
      throw new NotFoundException('Category not found');
    }
    const hasLinkedItems = await this.categoriesRepo.hasLinkedItems(
      id,
      tenantId,
    );
    if (hasLinkedItems) {
      throw new ConflictException(
        'Cannot delete a category with linked items — deactivate it instead',
      );
    }
    await this.categoriesRepo.softDelete(id, tenantId);
    await this.invalidateItemsList(tenantId);
  }
}
