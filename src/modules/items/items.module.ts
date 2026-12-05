import { Module } from '@nestjs/common';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';
import { ItemImagesController } from './item-images.controller';
import { ItemImagesService } from './item-images.service';
import { ItemsRepository } from './repositories/items.repository';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { CategoriesRepository } from './repositories/categories.repository';
import { UnitsController } from './units.controller';
import { UnitsService } from './units.service';
import { UnitsRepository } from './repositories/units.repository';
import { BrandsController } from './brands.controller';
import { BrandsService } from './brands.service';
import { BrandsRepository } from './repositories/brands.repository';
import { ItemBarcodesController } from './item-barcodes.controller';
import { ItemBarcodesService } from './item-barcodes.service';
import { ItemBarcodesRepository } from './repositories/item-barcodes.repository';
import { SupplierCatalogController } from './supplier-catalog.controller';
import { SupplierCatalogService } from './supplier-catalog.service';
import { SupplierCatalogRepository } from './repositories/supplier-catalog.repository';
import { ItemAttributesController } from './item-attributes.controller';
import { ItemAttributesService } from './item-attributes.service';
import { ItemAttributesRepository } from './repositories/item-attributes.repository';
import { ItemPackagingLevelsController } from './item-packaging-levels.controller';
import { ItemPackagingLevelsService } from './item-packaging-levels.service';
import { ItemPackagingLevelsRepository } from './repositories/item-packaging-levels.repository';
import {
  SupabaseModule,
  SUPABASE_CLIENT,
} from '../../shared/supabase/supabase.module';
import { PermissionsModule } from '../../core/permissions/permissions.module';
import { SupabaseClient } from '@supabase/supabase-js';

@Module({
  imports: [SupabaseModule, PermissionsModule],
  controllers: [
    ItemImagesController,
    ItemsController,
    CategoriesController,
    UnitsController,
    BrandsController,
    ItemBarcodesController,
    SupplierCatalogController,
    ItemAttributesController,
    ItemPackagingLevelsController,
  ],
  providers: [
    ItemImagesService,
    ItemsService,
    CategoriesService,
    UnitsService,
    BrandsService,
    ItemBarcodesService,
    SupplierCatalogService,
    ItemAttributesService,
    ItemPackagingLevelsService,
    {
      provide: ItemsRepository,
      useFactory: (supabase: SupabaseClient) => new ItemsRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: CategoriesRepository,
      useFactory: (supabase: SupabaseClient) =>
        new CategoriesRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: UnitsRepository,
      useFactory: (supabase: SupabaseClient) => new UnitsRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: BrandsRepository,
      useFactory: (supabase: SupabaseClient) => new BrandsRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: ItemBarcodesRepository,
      useFactory: (supabase: SupabaseClient) =>
        new ItemBarcodesRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: SupplierCatalogRepository,
      useFactory: (supabase: SupabaseClient) =>
        new SupplierCatalogRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: ItemAttributesRepository,
      useFactory: (supabase: SupabaseClient) =>
        new ItemAttributesRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
    {
      provide: ItemPackagingLevelsRepository,
      useFactory: (supabase: SupabaseClient) =>
        new ItemPackagingLevelsRepository(supabase),
      inject: [SUPABASE_CLIENT],
    },
  ],
  exports: [
    ItemsService,
    ItemBarcodesRepository,
    ItemPackagingLevelsRepository,
  ],
})
export class ItemsModule {}
