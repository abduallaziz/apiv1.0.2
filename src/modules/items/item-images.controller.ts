import {
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { TenantGuard } from '../../core/tenant/tenant.guard';
import { PermissionGuard } from '../../core/permissions/permission.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { GetTenant } from '../../core/tenant/get-tenant.decorator';
import { TenantContext } from '../../core/tenant/tenant.context';
import { ItemImagesService, ITEM_IMAGE_MAX_BYTES } from './item-images.service';

// Uploads the file and returns its public URL; the web form then sends that URL as the item's
// image_url (create or update). Same permission as editing an item.
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
@Controller('items/images')
export class ItemImagesController {
  constructor(private readonly images: ItemImagesService) {}

  @Post()
  @RequirePermission('items.manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: ITEM_IMAGE_MAX_BYTES } }),
  )
  upload(
    @GetTenant() tenant: TenantContext,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.images.upload(tenant.tenantId, file);
  }
}
