import Redis from 'ioredis';
import { RedisCacheService } from './redis-cache.service';

// Runs against a REAL Redis only when REDIS_TEST_URL is set (an isolated, throw-away instance, e.g.
// redis://127.0.0.1:6390). Without it the suite is skipped, which is reported as skipped - never as run.
const url = process.env.REDIS_TEST_URL;
(url ? describe : describe.skip)(
  'RedisCacheService versions on a real Redis',
  () => {
    let redis: Redis;
    let cache: RedisCacheService;
    const NS = `invoices:list:realtest:${Date.now()}`;
    beforeAll(() => {
      redis = new Redis(url);
      cache = new RedisCacheService(redis);
    });
    afterAll(async () => {
      await redis.del(`cachever:${NS}`, `cachepend:${NS}`);
      await redis.quit();
    });

    it('versions, fence and key loss behave as specified', async () => {
      const v0 = await cache.readVersion(NS);
      expect(v0).not.toBeNull();
      await Promise.all(
        Array.from({ length: 25 }, () => cache.bumpVersion(NS)),
      );
      const v1 = await cache.readVersion(NS);
      expect(Number(v1.split('.')[1])).toBe(25);
      const token = await cache.beginInvalidation(NS);
      expect(await cache.readVersion(NS)).toBeNull();
      await cache.endInvalidation(NS, token);
      const v2 = await cache.readVersion(NS);
      expect(v2).not.toBeNull();
      await redis.del(`cachever:${NS}`);
      expect(await cache.readVersion(NS)).not.toBe(v2);
    });

    it('a stopped connection yields no version and no token', async () => {
      const dead = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 0,
      });
      const c = new RedisCacheService(dead);
      dead.disconnect();
      expect(await c.readVersion(NS)).toBeNull();
      expect(await c.beginInvalidation(NS)).toBeNull();
    });
  },
);
