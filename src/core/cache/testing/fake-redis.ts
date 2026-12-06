import type Redis from 'ioredis';

/**
 * In-memory stand-in for the few ioredis commands the cache layer uses (strings, hashes, sets,
 * SCAN, MULTI/EXEC, TTL with a virtual clock). TEST ONLY.
 *
 * Several RedisCacheService "instances" can share ONE FakeRedis to model several app instances
 * on the same Redis; `down`, `failCommands` and `lose()` model outages, a failing single command
 * and a lost / evicted key. Atomicity: a MULTI runs as one synchronous step, like real Redis.
 */
type Entry = {
  value: string | Map<string, string> | Set<string>;
  expiresAt: number | null;
};

export class FakeRedis {
  private data = new Map<string, Entry>();
  private clock = 0;
  /** every command rejects (connection lost) */
  down = false;
  /** command names (lower-case, e.g. 'hincrby') that reject while listed */
  failCommands = new Set<string>();
  /** every command that reached Redis, in order (for call-count assertions) */
  calls: string[] = [];

  advance(ms: number) {
    this.clock += ms;
  }

  /** key lost / evicted / expired by an operator */
  lose(predicate: (key: string) => boolean) {
    for (const k of [...this.data.keys()])
      if (predicate(k)) this.data.delete(k);
  }

  keys(): string[] {
    this.sweep();
    return [...this.data.keys()];
  }

  private sweep() {
    for (const [k, e] of this.data)
      if (e.expiresAt !== null && e.expiresAt <= this.clock)
        this.data.delete(k);
  }

  private check(name: string) {
    this.calls.push(name);
    if (this.down || this.failCommands.has(name))
      throw new Error(`fake redis: ${name} failed`);
  }

  private hash(key: string, create: boolean): Map<string, string> | null {
    this.sweep();
    const e = this.data.get(key);
    if (e) return e.value as Map<string, string>;
    if (!create) return null;
    const h = new Map<string, string>();
    this.data.set(key, { value: h, expiresAt: null });
    return h;
  }

  private set_(key: string, create: boolean): Set<string> | null {
    this.sweep();
    const e = this.data.get(key);
    if (e) return e.value as Set<string>;
    if (!create) return null;
    const s = new Set<string>();
    this.data.set(key, { value: s, expiresAt: null });
    return s;
  }

  // ---- commands (synchronous core; the public async wrappers add the failure checks) ----
  private run(name: string, a: unknown[]): unknown {
    switch (name) {
      case 'get': {
        this.sweep();
        const e = this.data.get(a[0] as string);
        return e ? e.value : null;
      }
      case 'set': {
        const ttl = a[2] === 'EX' ? Number(a[3]) * 1000 : null;
        this.data.set(a[0] as string, {
          value: a[1] as string,
          expiresAt: ttl === null ? null : this.clock + ttl,
        });
        return 'OK';
      }
      case 'del': {
        let n = 0;
        for (const k of a as string[]) if (this.data.delete(k)) n++;
        return n;
      }
      case 'scan': {
        this.sweep();
        const pattern = a[2] as string;
        const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
        return ['0', [...this.data.keys()].filter((k) => k.startsWith(prefix))];
      }
      case 'hmget': {
        const h = this.hash(a[0] as string, false);
        return (a.slice(1) as string[]).map((f) => h?.get(f) ?? null);
      }
      case 'hsetnx': {
        const h = this.hash(a[0] as string, true);
        if (h.has(a[1] as string)) return 0;
        h.set(a[1] as string, `${a[2] as string}`);
        return 1;
      }
      case 'hincrby': {
        const h = this.hash(a[0] as string, true);
        const n = Number(h.get(a[1] as string) ?? '0') + Number(a[2]);
        h.set(a[1] as string, String(n));
        return n;
      }
      case 'scard':
        return this.set_(a[0] as string, false)?.size ?? 0;
      case 'sadd': {
        const s = this.set_(a[0] as string, true);
        const before = s.size;
        s.add(a[1] as string);
        return s.size - before;
      }
      case 'srem': {
        const s = this.set_(a[0] as string, false);
        const had = s?.delete(a[1] as string) ?? false;
        if (s && s.size === 0) this.data.delete(a[0] as string);
        return had ? 1 : 0;
      }
      case 'expire': {
        const e = this.data.get(a[0] as string);
        if (!e) return 0;
        e.expiresAt = this.clock + Number(a[1]) * 1000;
        return 1;
      }
      default:
        throw new Error(`fake redis: unsupported command ${name}`);
    }
  }

  private cmd(name: string, args: unknown[]): Promise<unknown> {
    try {
      this.check(name);
      return Promise.resolve(this.run(name, args));
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }

  get = (...a: unknown[]) => this.cmd('get', a);
  set = (...a: unknown[]) => this.cmd('set', a);
  del = (...a: unknown[]) => this.cmd('del', a);
  scan = (...a: unknown[]) => this.cmd('scan', a);
  hmget = (...a: unknown[]) => this.cmd('hmget', a);
  hsetnx = (...a: unknown[]) => this.cmd('hsetnx', a);

  multi() {
    const ops: [string, unknown[]][] = [];
    const chain = {
      exec: (): Promise<[Error | null, unknown][] | null> => {
        try {
          // a failing/unavailable server rejects the whole transaction, like a dropped connection
          for (const [n] of ops) this.check(n);
          this.calls.push('exec');
          return Promise.resolve(
            ops.map(([n, a]) => [null, this.run(n, a)] as [null, unknown]),
          );
        } catch (e) {
          return Promise.reject(e instanceof Error ? e : new Error(String(e)));
        }
      },
    } as Record<string, unknown>;
    for (const n of [
      'hmget',
      'scard',
      'hsetnx',
      'hincrby',
      'sadd',
      'srem',
      'expire',
    ]) {
      chain[n] = (...a: unknown[]) => {
        ops.push([n, a]);
        return chain;
      };
    }
    return chain as unknown as ReturnType<Redis['multi']>;
  }

  asRedis(): Redis {
    return this as unknown as Redis;
  }
}
