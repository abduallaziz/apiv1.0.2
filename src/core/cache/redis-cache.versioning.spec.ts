import { RedisCacheService } from './redis-cache.service';
import { FakeRedis } from './testing/fake-redis';

// Version semantics of RedisCacheService (the fence behind the invoice list cache).
describe('RedisCacheService versioned namespaces', () => {
  const NS = 'invoices:list:t1';
  const make = () => {
    const fake = new FakeRedis();
    return { fake, cache: new RedisCacheService(fake.asRedis()) };
  };

  it('is stable until bumped, and every bump yields a new version', async () => {
    const { cache } = make();
    const v0 = await cache.readVersion(NS);
    expect(v0).not.toBeNull();
    expect(await cache.readVersion(NS)).toBe(v0);
    expect(await cache.bumpVersion(NS)).toBe(true);
    const v1 = await cache.readVersion(NS);
    expect(v1).not.toBe(v0);
  });

  it('concurrent bumps are atomic increments: none is lost', async () => {
    const { cache } = make();
    const first = await cache.readVersion(NS);
    await Promise.all(Array.from({ length: 50 }, () => cache.bumpVersion(NS)));
    const last = await cache.readVersion(NS);
    expect(first.split('.')[0]).toBe(last.split('.')[0]); // same epoch
    expect(Number(last.split('.')[1])).toBe(50);
  });

  it('a change in flight makes the namespace unprovable; finishing it gives a new version', async () => {
    const { cache } = make();
    const before = await cache.readVersion(NS);
    const token = await cache.beginInvalidation(NS);
    expect(token).toEqual(expect.any(String));
    expect(await cache.readVersion(NS)).toBeNull();
    expect(await cache.endInvalidation(NS, token)).toBe(true);
    const after = await cache.readVersion(NS);
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
  });

  it('two overlapping changes: the namespace stays unprovable until BOTH finish', async () => {
    const { cache } = make();
    const t1 = await cache.beginInvalidation(NS);
    const t2 = await cache.beginInvalidation(NS);
    await cache.endInvalidation(NS, t1);
    expect(await cache.readVersion(NS)).toBeNull();
    await cache.endInvalidation(NS, t2);
    expect(await cache.readVersion(NS)).not.toBeNull();
  });

  it('a change whose end never arrives stops blocking after the marker TTL, under a new version', async () => {
    const { cache, fake } = make();
    const before = await cache.readVersion(NS);
    await cache.beginInvalidation(NS);
    fake.advance(RedisCacheService.PENDING_TTL_SECONDS * 1000 - 1);
    expect(await cache.readVersion(NS)).toBeNull();
    fake.advance(2);
    const after = await cache.readVersion(NS);
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
  });

  it('a lost version key never brings an old version back, even at the same counter', async () => {
    const { cache, fake } = make();
    const seen = new Set<string>();
    for (let round = 0; round < 20; round++) {
      seen.add(await cache.readVersion(NS));
      await cache.bumpVersion(NS);
      seen.add(await cache.readVersion(NS));
      fake.lose((k) => k.startsWith('cachever:'));
    }
    expect(seen.size).toBe(40); // 40 reads, 40 distinct versions
  });

  it('namespaces of different tenants are independent', async () => {
    const { cache } = make();
    const a = await cache.readVersion('invoices:list:t1');
    const b = await cache.readVersion('invoices:list:t2');
    await cache.bumpVersion('invoices:list:t2');
    expect(await cache.readVersion('invoices:list:t1')).toBe(a);
    expect(await cache.readVersion('invoices:list:t2')).not.toBe(b);
  });

  it('a failing or unavailable Redis never yields a version or a token', async () => {
    const { cache, fake } = make();
    fake.down = true;
    expect(await cache.readVersion(NS)).toBeNull();
    expect(await cache.bumpVersion(NS)).toBe(false);
    expect(await cache.beginInvalidation(NS)).toBeNull();
    expect(await cache.endInvalidation(NS, 'x')).toBe(false);
    fake.down = false;
    for (const cmd of ['hmget', 'hincrby', 'sadd', 'scard']) {
      fake.failCommands = new Set([cmd]);
      const ok = (await cache.beginInvalidation(NS)) !== null;
      const read = await cache.readVersion(NS);
      if (cmd === 'hincrby' || cmd === 'sadd') expect(ok).toBe(false);
      if (cmd === 'hmget' || cmd === 'scard') expect(read).toBeNull();
    }
  });

  it('a Redis that recovers keeps the pending marker of a change whose end was lost', async () => {
    const { cache, fake } = make();
    const token = await cache.beginInvalidation(NS);
    fake.down = true;
    expect(await cache.endInvalidation(NS, token)).toBe(false);
    fake.down = false;
    expect(await cache.readVersion(NS)).toBeNull(); // still fenced after recovery
  });
});
