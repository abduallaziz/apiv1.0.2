import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ItemsRepository } from './repositories/items.repository';
import { PaginationDto } from '../../shared/dto/pagination.dto';
import { RedisCacheService } from '../../core/cache/redis-cache.service';
import { CreateItemDto, CostingMethod } from './dto/create-item.dto';
import { UpdateItemDto } from './dto/update-item.dto';
import { CreateVariantDto } from './dto/create-variant.dto';
import { UpdateVariantDto } from './dto/update-variant.dto';
import { ItemBarcodesService } from './item-barcodes.service';
import { formatProductSku, formatVariantSku } from './utils/sku.util';
import { QueryItemsDto } from './dto/query-items.dto';
import { isUniqueViolation } from '../../shared/supabase/postgrest-error.util';

const MAX_SKU_GENERATE_ATTEMPTS = 5;

/** Turns a unique-violation on a manually-entered SKU into a clean 409. */
function skuConflict(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new ConflictException('This SKU is already used by another item');
  }
  throw error;
}

const ITEMS_LIST_TTL = 300; // 5 minutes
/** Redis prefix of every cached items list of a tenant (all branches). */
export const itemsListCachePrefix = (tenantId: string) =>
  `items:list:tenant:${tenantId}:`;
// Branch is part of the key (isolated tenants list one branch's catalog); 'all' = legacy tenant-wide.
// The tenant prefix is unchanged so invalidateList() still clears every branch's entries.
const itemsListCacheKey = (
  tenantId: string,
  query: QueryItemsDto,
  branchId?: string | null,
) =>
  `items:list:tenant:${tenantId}:branch:${branchId ?? 'all'}:page:${query.page}:perPage:${query.per_page}:search:${query.search ?? ''}:type:${query.type ?? ''}:category:${query.category_id ?? ''}:active:${query.is_active}:sort:${query.sort}:dir:${query.dir}`;

@Injectable()
export class ItemsService {
  private readonly logger = new Logger(ItemsService.name);

  constructor(
    private readonly itemsRepo: ItemsRepository,
    private readonly cache: RedisCacheService,
    private readonly barcodesService: ItemBarcodesService,
  ) {}

  async findAll(
    tenantId: string,
    query: QueryItemsDto,
    branchId?: string | null,
  ) {
    const pagination = new PaginationDto(query.page, query.per_page);
    const cacheKey = itemsListCacheKey(tenantId, query, branchId);

    const cached = await this.cache.get<{
      data: unknown[];
      total: number;
      page: number;
      perPage: number;
    }>(cacheKey);
    if (cached) return this.withLiveStock(tenantId, cached);

    const { data, total } = await this.itemsRepo.findAll(
      tenantId,
      pagination,
      query,
      branchId,
    );
    const envelope = {
      data,
      total,
      page: pagination.page,
      perPage: pagination.perPage,
    };
    await this.cache.set(cacheKey, envelope, ITEMS_LIST_TTL);
    return this.withLiveStock(tenantId, envelope);
  }

  // Stock changes with every sale, so it is attached AFTER the 5-minute list
  // cache (never cached with it). Only items that track inventory and have no
  // variants get a stock_quantity — same rule as findById; the POS uses it to
  // flag out-of-stock items.
  private async withLiveStock<T extends { data: unknown[] }>(
    tenantId: string,
    envelope: T,
  ): Promise<T> {
    type Row = {
      id: string;
      has_inventory?: boolean;
      has_variants?: boolean;
      stock_quantity?: number;
    };
    const rows = envelope.data as Row[];
    const tracked = rows.filter((r) => r.has_inventory && !r.has_variants);
    if (tracked.length === 0) return envelope;
    const totals = await this.itemsRepo.sumStockForItems(
      tenantId,
      tracked.map((r) => r.id),
    );
    return {
      ...envelope,
      data: rows.map((r) =>
        r.has_inventory && !r.has_variants
          ? { ...r, stock_quantity: totals.get(r.id) ?? 0 }
          : r,
      ),
    };
  }

  async getStats(tenantId: string, branchId?: string | null) {
    return this.itemsRepo.getStats(tenantId, branchId);
  }

  async findById(id: string, tenantId: string, branchId?: string | null) {
    const item = await this.itemsRepo.findById(id, tenantId, branchId);
    if (!item) throw new NotFoundException('Item not found');
    // Only meaningful for a sellable-on-its-own item — one with variants is
    // never sold at the parent level, so its own stock_levels rows (if any
    // exist) would be misleading here; each variant carries its own figure
    // instead (see item_variants.stock_quantity in findById's select).
    if (!item.has_variants) {
      (item as { stock_quantity?: number }).stock_quantity =
        await this.itemsRepo.sumStockAcrossWarehouses(tenantId, id);
    }
    return item;
  }

  // Migration 13.15-fix — the costing engine itself (fn_add_cost_layer /
  // fn_consume_cost_layers) is untouched; this only prevents an item from
  // being saved in a state those functions would later reject at
  // consumption time (standard costing requires standard_cost to be set —
  // confirmed by reading fn_consume_cost_layers, migration 111).
  private assertStandardCostPresent(
    costingMethod: CostingMethod | string | undefined,
    standardCost: number | null | undefined,
  ): void {
    if (
      costingMethod === CostingMethod.STANDARD &&
      (standardCost === null || standardCost === undefined)
    ) {
      throw new BadRequestException(
        'standard_cost is required when costing_method is "standard"',
      );
    }
  }

  // A referenced category must belong to the tenant and, under isolation, to the
  // branch. `requireActive` is only about is_active: it never relaxes tenant or
  // branch checks. One message for every failure so ids cannot be probed.
  private async assertCategoryUsable(
    categoryId: string,
    tenantId: string,
    branchId: string | null | undefined,
    requireActive: boolean,
  ) {
    const cat = await this.itemsRepo.findCategoryScope(categoryId, tenantId);
    if (
      !cat ||
      (branchId && cat.branch_id !== branchId) ||
      (requireActive && cat.is_active === false)
    ) {
      throw new BadRequestException('Category not found');
    }
  }

  async create(tenantId: string, dto: CreateItemDto, branchId?: string | null) {
    this.assertStandardCostPresent(dto.costing_method, dto.standard_cost);
    if (dto.category_id) {
      await this.assertCategoryUsable(
        dto.category_id,
        tenantId,
        branchId,
        true,
      );
    }
    const { sku: manualSku, ...rest } = dto;

    if (manualSku) {
      const item = await this.itemsRepo
        .create(
          tenantId,
          {
            ...rest,
            sku: manualSku,
            sku_source: 'manual',
          },
          branchId,
        )
        .catch(skuConflict);
      await this.invalidateList(tenantId);
      return this.attachAutoBarcode(tenantId, item, branchId);
    }

    // Auto path: the underlying sequence (fn_next_sku_seq) is atomic and
    // strictly increasing per tenant, so a collision on the generated value
    // itself is not expected — this retry only guards the theoretical case
    // where a manually-entered SKU elsewhere already happens to match a
    // not-yet-issued auto value, same defensive pattern as barcode
    // generation (item-barcodes.service.ts#generateForItem).
    for (let attempt = 0; attempt < MAX_SKU_GENERATE_ATTEMPTS; attempt++) {
      const seq = await this.itemsRepo.nextSkuSequence(tenantId, branchId);
      const sku = formatProductSku(seq);
      try {
        const item = await this.itemsRepo.create(
          tenantId,
          {
            ...rest,
            sku,
            sku_source: 'auto',
          },
          branchId,
        );
        await this.invalidateList(tenantId);
        return this.attachAutoBarcode(tenantId, item, branchId);
      } catch (error) {
        if (isUniqueViolation(error)) continue;
        throw error;
      }
    }
    throw new Error(
      `Failed to generate a unique SKU for a new item (tenant ${tenantId}) after ${MAX_SKU_GENERATE_ATTEMPTS} attempts`,
    );
  }

  private attachAutoBarcode(
    tenantId: string,
    item: { id: string; has_variants: boolean },
    branchId?: string | null,
  ) {
    // Best-effort: a new item gets an auto-generated primary barcode
    // (create-item DTO has no barcode field, so this always applies) —
    // UNLESS it has_variants, in which case the parent item is never
    // sellable on its own (POS always routes has_variants items through
    // the variant picker, never adds the bare item to cart) and a
    // parent-level barcode would be dead weight with no real use. Each
    // variant gets its own barcode from createVariant() below instead.
    // A generation failure must never block item creation itself.
    if (!item.has_variants) {
      this.barcodesService
        .generateForItem(tenantId, item.id, null, branchId)
        .catch((err) => {
          this.logger.warn(
            `Auto barcode generation failed for item ${item.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }
    return item;
  }

  async update(
    id: string,
    tenantId: string,
    dto: UpdateItemDto,
    branchId?: string | null,
  ) {
    const existing: any = await this.findById(id, tenantId, branchId);
    const incoming = dto.category_id;
    const currentCategoryId =
      (existing as { category_id?: string | null }).category_id ?? null;
    if (incoming !== undefined && incoming !== null) {
      // New or unchanged value: always checked for tenant/branch; is_active only
      // when the category actually changes.
      await this.assertCategoryUsable(
        incoming,
        tenantId,
        branchId,
        incoming !== currentCategoryId,
      );
    } else if (incoming === undefined && currentCategoryId) {
      // Field omitted: the item keeps its current category, which must still be
      // in scope (an inactive current category is tolerated).
      await this.assertCategoryUsable(
        currentCategoryId,
        tenantId,
        branchId,
        false,
      );
    }
    await this.assertInventoryVariantTransition(
      id,
      tenantId,
      existing as {
        has_inventory?: boolean | null;
        has_variants?: boolean | null;
      },
      dto,
    );
    const effectiveCostingMethod =
      dto.costing_method ?? existing.costing_method;
    const effectiveStandardCost =
      dto.standard_cost !== undefined
        ? dto.standard_cost
        : existing.standard_cost;
    this.assertStandardCostPresent(
      effectiveCostingMethod,
      effectiveStandardCost,
    );
    // Presence of `sku` in the request body — not its value — is what marks
    // it manual: ItemFormModal only includes the field when the user
    // actually changed it, so a resubmit of the same value never silently
    // flips an 'auto' item back to 'manual'.
    const payload: Record<string, unknown> = { ...dto };
    if (dto.sku !== undefined) payload.sku_source = 'manual';
    const item = await this.itemsRepo
      .update(id, tenantId, payload)
      .catch(skuConflict);
    await this.invalidateList(tenantId);
    return item;
  }

  // API-F2: block flag transitions that would hide or orphan stock. Compared
  // against the item's CURRENT values, so re-sending a value or editing other
  // fields never trips it, and enabling a flag to repair a bad state is only
  // blocked where it would itself create one (variants on parent-level stock).
  // The checks are existence queries (any row <> 0), never net sums. A failing
  // lookup throws, so no write happens. Nothing is zeroed or deleted here.
  private async assertInventoryVariantTransition(
    id: string,
    tenantId: string,
    existing: { has_inventory?: boolean | null; has_variants?: boolean | null },
    dto: UpdateItemDto,
  ) {
    const wasVariants = existing.has_variants === true;
    const wasInventory = existing.has_inventory !== false;

    if (dto.has_variants === false && wasVariants) {
      const blocked =
        (await this.itemsRepo.hasActiveVariants(id, tenantId)) ||
        (await this.itemsRepo.hasNonZeroStock(tenantId, id, 'variant'));
      if (blocked) {
        throw new ConflictException(
          'Cannot disable variants while the item has active variants or variant stock — remove the variants and adjust their stock to zero first',
        );
      }
    }
    if (dto.has_variants === true && !wasVariants) {
      if (await this.itemsRepo.hasNonZeroStock(tenantId, id, 'parent')) {
        throw new ConflictException(
          'Cannot enable variants while the item has parent-level stock — adjust it to zero first',
        );
      }
    }
    if (dto.has_inventory === false && wasInventory) {
      if (await this.itemsRepo.hasNonZeroStock(tenantId, id, 'any')) {
        throw new ConflictException(
          'Cannot disable inventory tracking while stock is on hand — adjust the stock to zero first',
        );
      }
    }
  }

  async remove(id: string, tenantId: string, branchId?: string | null) {
    await this.findById(id, tenantId, branchId);
    await this.itemsRepo.softDelete(id, tenantId);
    await this.invalidateList(tenantId);
  }

  private async invalidateList(tenantId: string): Promise<void> {
    await this.cache.delByPrefix(itemsListCachePrefix(tenantId));
  }

  // Variants
  async findVariants(
    itemId: string,
    tenantId: string,
    branchId?: string | null,
  ) {
    await this.findById(itemId, tenantId, branchId); // verify item belongs to tenant (and branch)
    return this.itemsRepo.findVariants(itemId, tenantId);
  }

  async createVariant(
    itemId: string,
    tenantId: string,
    dto: CreateVariantDto,
    branchId?: string | null,
  ) {
    const parent = await this.findById(itemId, tenantId, branchId);
    const { sku: manualSku, ...rest } = dto;

    let variant: { id: string; [key: string]: unknown };
    if (manualSku) {
      variant = await this.itemsRepo
        .createVariant(
          itemId,
          tenantId,
          {
            ...rest,
            sku: manualSku,
            sku_source: 'manual',
          },
          branchId,
        )
        .catch(skuConflict);
    } else if (!(parent as { sku?: string }).sku) {
      // Defensive only — every item now gets a SKU at creation time (auto or
      // manual), so this should not happen in practice. Falling back to no
      // SKU rather than throwing keeps variant creation from being blocked
      // by an inconsistency in unrelated, pre-existing data.
      variant = await this.itemsRepo.createVariant(
        itemId,
        tenantId,
        { ...rest },
        branchId,
      );
    } else {
      let created: { id: string; [key: string]: unknown } | null = null;
      for (let attempt = 0; attempt < MAX_SKU_GENERATE_ATTEMPTS; attempt++) {
        const seq = await this.itemsRepo.nextVariantSkuSequence(
          tenantId,
          itemId,
        );
        const sku = formatVariantSku((parent as { sku: string }).sku, seq);
        try {
          created = await this.itemsRepo.createVariant(
            itemId,
            tenantId,
            {
              ...rest,
              sku,
              sku_source: 'auto',
            },
            branchId,
          );
          break;
        } catch (error) {
          if (isUniqueViolation(error)) continue;
          throw error;
        }
      }
      if (!created) {
        throw new Error(
          `Failed to generate a unique SKU for a new variant of item ${itemId} after ${MAX_SKU_GENERATE_ATTEMPTS} attempts`,
        );
      }
      variant = created;
    }

    this.barcodesService
      .generateForItem(tenantId, itemId, variant.id, branchId)
      .catch((err) => {
        this.logger.warn(
          `Auto barcode generation failed for variant ${variant.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    // The list embeds variants_count and is cached — drop it so the badge is right.
    await this.invalidateList(tenantId);
    return variant;
  }

  async updateVariant(
    variantId: string,
    itemId: string,
    tenantId: string,
    dto: UpdateVariantDto,
    branchId?: string | null,
  ) {
    await this.findById(itemId, tenantId, branchId);
    const payload: Record<string, unknown> = { ...dto };
    if (dto.sku !== undefined) payload.sku_source = 'manual';
    const updated = await this.itemsRepo
      .updateVariant(variantId, itemId, tenantId, payload)
      .catch(skuConflict);
    await this.invalidateList(tenantId);
    return updated;
  }

  async removeVariant(
    variantId: string,
    itemId: string,
    tenantId: string,
    branchId?: string | null,
  ) {
    await this.findById(itemId, tenantId, branchId);
    await this.itemsRepo.softDeleteVariant(variantId, itemId, tenantId);
    await this.invalidateList(tenantId);
  }
}
