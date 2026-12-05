import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';

export const ITEM_IMAGES_BUCKET = 'item-images';
export const ITEM_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

// Real type from the file's own bytes: the client-sent mimetype / extension are never trusted.
export function sniffImageMime(b: Buffer): string | null {
  if (
    b.length >= 8 &&
    b
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return 'image/jpeg';
  if (
    b.length >= 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

// Menu / product photos are shown on every cashier card for a long time, so they live in a PUBLIC
// bucket (a 1-hour signed URL would break the cards). Paths are <tenant>/<random uuid>.<ext>:
// not guessable, and nothing sensitive is stored here (never use this bucket for documents).
@Injectable()
export class ItemImagesService {
  private readonly logger = new Logger(ItemImagesService.name);
  private bucketReady = false;

  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
  ) {}

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    const { error } = await this.supabase.storage.createBucket(
      ITEM_IMAGES_BUCKET,
      {
        public: true,
        fileSizeLimit: ITEM_IMAGE_MAX_BYTES,
        allowedMimeTypes: Object.keys(EXT),
      },
    );
    // already exists = fine (idempotent); anything else is a real failure
    if (error && !/already exists|duplicate/i.test(error.message)) {
      this.logger.error(`item-images bucket unavailable: ${error.message}`);
      throw new BadRequestException('Image storage is not available');
    }
    this.bucketReady = true;
  }

  async upload(
    tenantId: string,
    file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    if (!file?.buffer?.length)
      throw new BadRequestException('file is required');
    if (file.size > ITEM_IMAGE_MAX_BYTES)
      throw new BadRequestException('Image is larger than 5MB');
    const mime = sniffImageMime(file.buffer);
    if (!mime)
      throw new BadRequestException(
        'Only PNG, JPEG or WEBP images are allowed',
      );

    await this.ensureBucket();
    const path = `${tenantId}/${randomUUID()}.${EXT[mime]}`;
    const { error } = await this.supabase.storage
      .from(ITEM_IMAGES_BUCKET)
      .upload(path, file.buffer, {
        contentType: mime,
        upsert: false,
        cacheControl: '31536000',
      });
    if (error) {
      this.logger.error(`item image upload failed: ${error.message}`);
      throw new BadRequestException('Image upload failed');
    }
    const { data } = this.supabase.storage
      .from(ITEM_IMAGES_BUCKET)
      .getPublicUrl(path);
    return { url: data.publicUrl };
  }
}
