import { BadRequestException } from '@nestjs/common';
import { ItemImagesService, sniffImageMime } from './item-images.service';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(32),
]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBP'),
  Buffer.alloc(16),
]);

const file = (buf: Buffer, size = buf.length) =>
  ({
    buffer: buf,
    size,
    originalname: 'x.png',
    mimetype: 'image/png',
  }) as Express.Multer.File;

function build(opts: { bucketError?: string; uploadError?: string } = {}) {
  const calls = { create: 0, upload: [] as any[] };
  const storage = {
    createBucket: jest.fn(async () => {
      calls.create++;
      return { error: opts.bucketError ? { message: opts.bucketError } : null };
    }),
    from: jest.fn(() => ({
      upload: jest.fn(async (path: string, _b: Buffer, o: any) => {
        calls.upload.push({ path, o });
        return {
          error: opts.uploadError ? { message: opts.uploadError } : null,
        };
      }),
      getPublicUrl: (path: string) => ({
        data: {
          publicUrl: `https://x.supabase.co/storage/v1/object/public/item-images/${path}`,
        },
      }),
    })),
  };
  return { svc: new ItemImagesService({ storage } as any), calls, storage };
}

describe('ItemImagesService', () => {
  it('sniffs the real type from the bytes', () => {
    expect(sniffImageMime(PNG)).toBe('image/png');
    expect(sniffImageMime(JPG)).toBe('image/jpeg');
    expect(sniffImageMime(WEBP)).toBe('image/webp');
    expect(sniffImageMime(Buffer.from('<html>'))).toBeNull();
    expect(sniffImageMime(Buffer.alloc(0))).toBeNull();
  });

  it('uploads under the tenant folder with a random name and returns the public URL', async () => {
    const { svc, calls } = build();
    const r = await svc.upload('tenant-1', file(JPG));
    expect(calls.upload).toHaveLength(1);
    expect(calls.upload[0].path).toMatch(/^tenant-1\/[0-9a-f-]{36}\.jpg$/);
    expect(calls.upload[0].o).toMatchObject({
      contentType: 'image/jpeg',
      upsert: false,
    });
    expect(r.url).toContain('/object/public/item-images/tenant-1/');
  });

  it('the stored type follows the bytes, not the client-claimed mimetype / name', async () => {
    const { svc, calls } = build();
    await svc.upload('t', file(WEBP)); // claims png, is webp
    expect(calls.upload[0].path).toMatch(/\.webp$/);
    expect(calls.upload[0].o.contentType).toBe('image/webp');
  });

  it('refuses a non-image (e.g. HTML renamed .png), an empty file and an oversized one', async () => {
    const { svc, calls } = build();
    await expect(
      svc.upload('t', file(Buffer.from('<script>x</script>'))),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.upload('t', undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      svc.upload('t', file(PNG, 6 * 1024 * 1024)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(calls.upload).toHaveLength(0);
  });

  it('creates the bucket once, tolerates "already exists", fails on a real storage error', async () => {
    const a = build({ bucketError: 'The resource already exists' });
    await a.svc.upload('t', file(PNG));
    await a.svc.upload('t', file(PNG));
    expect(a.calls.create).toBe(1);

    const b = build({ bucketError: 'permission denied' });
    await expect(b.svc.upload('t', file(PNG))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(b.calls.upload).toHaveLength(0);
  });

  it('an upload failure is a clean 400 without leaking the storage message', async () => {
    const { svc } = build({ uploadError: 'secret internal detail' });
    await expect(svc.upload('t', file(PNG))).rejects.toThrow(
      'Image upload failed',
    );
  });
});
