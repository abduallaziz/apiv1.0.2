import { Injectable } from '@nestjs/common';
import { RedisCacheService } from '../cache/redis-cache.service';

// Instant "this user is cut off" flag for JwtAuthGuard. Written by the API paths
// that disable / soft-delete a user, cleared when the user is re-enabled. The
// per-request check is ONE Redis GET (no database). The TTL must outlive any
// access token (JWT_EXPIRES_IN, 15m by default); after that the token is dead
// anyway. Redis unreachable => not flagged (best effort): routes that need a
// permission still run the exact database check in PermissionGuard.
export const REVOCATION_TTL_SECONDS = 3600;
const key = (userId: string) => `auth:revoked:${userId}`;

@Injectable()
export class SessionRevocationService {
  constructor(private readonly cache: RedisCacheService) {}

  async revoke(userId: string): Promise<void> {
    await this.cache.set(key(userId), '1', REVOCATION_TTL_SECONDS);
  }

  async clear(userId: string): Promise<void> {
    await this.cache.del(key(userId));
  }

  async isRevoked(userId: string): Promise<boolean> {
    return (await this.cache.get<string>(key(userId))) !== null;
  }
}
