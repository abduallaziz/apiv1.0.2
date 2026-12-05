import { RedisCacheService } from '../cache/redis-cache.service';
import {
  REVOCATION_TTL_SECONDS,
  SessionRevocationService,
} from './session-revocation.service';

// Fake ioredis client: same get / set(..., 'EX', ttl) / del contract, with real TTL bookkeeping.
function fakeRedis() {
  const data = new Map<string, { v: string; exp: number }>();
  let now = 0;
  return {
    advance: (s: number) => (now += s),
    down: false,
    async get(k: string) {
      if (this.down) throw new Error('ECONNREFUSED');
      const e = data.get(k);
      return e && e.exp > now ? e.v : null;
    },
    async set(k: string, v: string, _ex: string, ttl: number) {
      if (this.down) throw new Error('ECONNREFUSED');
      data.set(k, { v, exp: now + ttl });
      return 'OK';
    },
    async del(k: string) {
      if (this.down) throw new Error('ECONNREFUSED');
      data.delete(k);
      return 1;
    },
  };
}

describe('SessionRevocationService on top of the real RedisCacheService', () => {
  it('revoke -> isRevoked true; clear -> false', async () => {
    const redis = fakeRedis();
    const svc = new SessionRevocationService(
      new RedisCacheService(redis as any),
    );
    expect(await svc.isRevoked('u1')).toBe(false);
    await svc.revoke('u1');
    expect(await svc.isRevoked('u1')).toBe(true);
    expect(await svc.isRevoked('u2')).toBe(false);
    await svc.clear('u1');
    expect(await svc.isRevoked('u1')).toBe(false);
  });

  it('the flag expires on its own after the TTL (a dead token needs no flag)', async () => {
    const redis = fakeRedis();
    const svc = new SessionRevocationService(
      new RedisCacheService(redis as any),
    );
    await svc.revoke('u1');
    redis.advance(REVOCATION_TTL_SECONDS - 1);
    expect(await svc.isRevoked('u1')).toBe(true);
    redis.advance(2);
    expect(await svc.isRevoked('u1')).toBe(false);
  });

  it('Redis down: nothing throws, request is not blocked (permission routes still get the exact DB check)', async () => {
    const redis = fakeRedis();
    const svc = new SessionRevocationService(
      new RedisCacheService(redis as any),
    );
    redis.down = true;
    await expect(svc.revoke('u1')).resolves.toBeUndefined();
    await expect(svc.isRevoked('u1')).resolves.toBe(false);
    await expect(svc.clear('u1')).resolves.toBeUndefined();
  });
});
