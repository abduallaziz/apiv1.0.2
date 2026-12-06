import { Injectable, Inject } from '@nestjs/common';
import { randomBytes } from 'crypto';
import Redis from 'ioredis';
import { REDIS_CLIENT } from './redis-client.token';

@Injectable()
export class RedisCacheService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.redis.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // cache failure must not break the request
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch {
      // best-effort
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.redis.scan(
          cursor,
          'MATCH',
          `${prefix}*`,
          'COUNT',
          100,
        );
        cursor = nextCursor;
        if (keys.length) await this.redis.del(...keys);
      } while (cursor !== '0');
    } catch {
      // best-effort
    }
  }

  // ---------------------------------------------------------------------------
  // Versioned namespaces (privacy-sensitive lists).
  //
  // A namespace has ONE version made of `<epoch>.<counter>`: the counter is bumped with an
  // atomic HINCRBY, the epoch is a random token created together with the version hash, so a
  // lost / expired / evicted version key can NEVER make an old counter value valid again (a
  // fresh hash gets a fresh epoch). Pages are stored under keys that contain the version, so
  // a reader that started under an old version can only write a key nobody reads any more.
  //
  // Every state lives in Redis (never in process memory), so any number of app instances and
  // restarts see the same truth. Anything that cannot be proven yields `null`/`false`; callers
  // then skip the cache entirely (read the database, write nothing).
  // ---------------------------------------------------------------------------

  /** Seconds a begun-but-not-finished invalidation keeps the namespace uncacheable (crash safety net). */
  static readonly PENDING_TTL_SECONDS = 120;

  private verKey(ns: string): string {
    return `cachever:${ns}`;
  }

  private pendKey(ns: string): string {
    return `cachepend:${ns}`;
  }

  /**
   * The proven current version of the namespace, or `null` when it cannot be proven (Redis error,
   * malformed reply) or while a privacy change is in flight. `null` means: do not read or write
   * the cache for this request.
   */
  async readVersion(ns: string): Promise<string | null> {
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await this.redis
          .multi()
          .hmget(this.verKey(ns), 'e', 'n')
          .scard(this.pendKey(ns))
          .exec();
        if (!res || res.length !== 2 || res[0][0] || res[1][0]) return null;
        const [epoch, counter] = res[0][1] as [string | null, string | null];
        const pending = Number(res[1][1]);
        if (!Number.isFinite(pending) || pending > 0) return null;
        if (epoch) return `${epoch}.${counter ?? '0'}`;
        // no version yet (first use, or the key was lost): start a brand-new, random epoch
        await this.redis.hsetnx(
          this.verKey(ns),
          'e',
          randomBytes(12).toString('hex'),
        );
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Atomically advance the version (creating a fresh random epoch if the key is missing). */
  async bumpVersion(ns: string): Promise<boolean> {
    try {
      const res = await this.redis
        .multi()
        .hsetnx(this.verKey(ns), 'e', randomBytes(12).toString('hex'))
        .hincrby(this.verKey(ns), 'n', 1)
        .exec();
      return !!res && res.length === 2 && !res[0][0] && !res[1][0];
    } catch {
      return false;
    }
  }

  /**
   * Start a privacy-tightening change: in ONE atomic step advance the version and register a
   * pending marker, so while the change is in flight no reader can cache anything for the
   * namespace. Returns the marker token, or `null` when it could not be done (the caller must
   * then NOT apply the change).
   */
  async beginInvalidation(ns: string): Promise<string | null> {
    const token = randomBytes(12).toString('hex');
    try {
      const res = await this.redis
        .multi()
        .hsetnx(this.verKey(ns), 'e', randomBytes(12).toString('hex'))
        .hincrby(this.verKey(ns), 'n', 1)
        .sadd(this.pendKey(ns), token)
        .expire(this.pendKey(ns), RedisCacheService.PENDING_TTL_SECONDS)
        .exec();
      if (!res || res.length !== 4 || res.some((r) => r[0])) return null;
      return token;
    } catch {
      return null;
    }
  }

  /** Finish the change: advance the version again and remove this change's pending marker. */
  async endInvalidation(ns: string, token: string): Promise<boolean> {
    try {
      const res = await this.redis
        .multi()
        .hsetnx(this.verKey(ns), 'e', randomBytes(12).toString('hex'))
        .hincrby(this.verKey(ns), 'n', 1)
        .srem(this.pendKey(ns), token)
        .exec();
      return !!res && res.length === 3 && !res.some((r) => r[0]);
    } catch {
      return false;
    }
  }
}
