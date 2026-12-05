import { hashTrackingToken, maskPlate, TrackingService } from './tracking.service';
import type { WashQueueRepository } from './wash-queue.repository';

describe('maskPlate', () => {
  it('keeps two letters and the last two digits', () => {
    expect(maskPlate('أ ب ج 1234')).toBe('أ ب * 34');
    expect(maskPlate('ABC 7788')).toBe('ABC * 88');
  });
  it('masks a plate without a separate number block', () => {
    expect(maskPlate('AB1234')).toBe('AB*');
  });
});

describe('TrackingService.read', () => {
  const token = 'A'.repeat(43);
  const baseJob = {
    id: 'j1', plate: 'أ ب ج 1234', status: 'washing', stage_key: 'dry', queue_number: 3, branch_id: 'b',
    created_at: '2026-11-17T10:00:00Z', washing_at: '2026-11-17T10:05:00Z', ready_at: null, delivered_at: null, cancelled_at: null,
  };
  function make(over: Partial<typeof baseJob> = {}, row: object | null = undefined as never, settings: object = {}) {
    const repo = {
      findTrackingByHash: jest.fn().mockResolvedValue(
        row === undefined ? { id: 't', tenant_id: 'x', job_id: 'j1', expires_at: new Date(Date.now() + 1e9).toISOString(), revoked_at: null } : row,
      ),
      trackingJob: jest.fn().mockResolvedValue({ ...baseJob, ...over }),
      getSettings: jest.fn().mockResolvedValue({ tracking_enabled: true, tracking_expiry_hours: 6, ...settings }),
      listStages: jest.fn().mockResolvedValue([
        { key: 'wash', label_ar: 'غسيل', label_en: 'Wash', sort_order: 1, is_active: true },
        { key: 'dry', label_ar: 'تنشيف', label_en: 'Dry', sort_order: 2, is_active: true },
      ]),
      trackingRuns: jest.fn().mockResolvedValue([{ stage_key: 'wash', started_at: '2026-11-17T10:05:00Z', finished_at: null }]),
      tenantName: jest.fn().mockResolvedValue('Riyadh Wash'),
    } as unknown as WashQueueRepository;
    return new TrackingService(repo);
  }

  it('hides everything but the whitelisted fields and marks the current stage', async () => {
    const view = await make().read(token);
    expect(view).not.toBeNull();
    expect(view!.plate).toBe('أ ب * 34');
    expect(view!.order_number).toBe('003');
    expect(view!.current_stage_key).toBe('dry');
    expect(view!.stages.map((s) => s.state)).toEqual(['done', 'done', 'current', 'upcoming']);
    expect(JSON.stringify(view)).not.toMatch(/worker|price|total|customer/i);
  });

  it('is ready when the job is ready or delivered', async () => {
    const view = await make({ status: 'ready', stage_key: null, ready_at: '2026-11-17T10:30:00Z' }).read(token);
    expect(view!.is_ready).toBe(true);
    expect(view!.stages.every((s) => s.state === 'done')).toBe(true);
  });

  it('answers null for a malformed, unknown, revoked or expired token', async () => {
    expect(await make().read('short')).toBeNull();
    expect(await make({}, null).read(token)).toBeNull();
    expect(await make({}, { id: 't', tenant_id: 'x', job_id: 'j1', expires_at: new Date(Date.now() + 1e9).toISOString(), revoked_at: '2026-11-17T00:00:00Z' }).read(token)).toBeNull();
    expect(await make({}, { id: 't', tenant_id: 'x', job_id: 'j1', expires_at: new Date(Date.now() - 1000).toISOString(), revoked_at: null }).read(token)).toBeNull();
  });

  it('expires the link tracking_expiry_hours after delivery', async () => {
    const old = new Date(Date.now() - 7 * 3600 * 1000).toISOString();
    expect(await make({ status: 'delivered', delivered_at: old }).read(token)).toBeNull();
    const recent = new Date(Date.now() - 3600 * 1000).toISOString();
    expect(await make({ status: 'delivered', delivered_at: recent, stage_key: null }).read(token)).not.toBeNull();
  });

  it('never stores the raw token: only its sha-256 hash', () => {
    expect(hashTrackingToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashTrackingToken(token)).not.toContain(token);
  });
});
