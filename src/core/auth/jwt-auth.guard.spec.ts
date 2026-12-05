import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { JwtAuthGuard } from './jwt-auth.guard';
import { SessionRevocationService } from './session-revocation.service';

const SECRET = 'unit-test-secret';
const payload = {
  sub: 'u1',
  email: 'a@b.c',
  role: 'cashier',
  tenant_id: 't1',
  session_id: 's1',
  business_type: null,
  activity: null,
};

function ctx(headers: Record<string, string>, isPublic = false) {
  const request: any = { headers };
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(isPublic),
  } as unknown as Reflector;
  return { request, context, reflector };
}

const bearer = () => ({ authorization: `Bearer ${jwt.sign(payload, SECRET)}` });

// in-memory stand-in for Redis: same get/set/del contract as RedisCacheService
function fakeCache() {
  const store = new Map<string, string>();
  return {
    store,
    get: jest.fn(async (k: string) =>
      store.has(k) ? JSON.parse(store.get(k)!) : null,
    ),
    set: jest.fn(async (k: string, v: unknown) => {
      store.set(k, JSON.stringify(v));
    }),
    del: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
}

describe('JwtAuthGuard + SessionRevocationService (instant cut-off, one Redis GET)', () => {
  let cache: ReturnType<typeof fakeCache>;
  let revocation: SessionRevocationService;
  const build = (reflector: Reflector) =>
    new JwtAuthGuard(
      reflector,
      { getOrThrow: () => SECRET } as any,
      revocation,
    );

  beforeEach(() => {
    cache = fakeCache();
    revocation = new SessionRevocationService(cache as any);
  });

  it('normal user: allowed with exactly ONE cache read and no database', async () => {
    const { context, reflector, request } = ctx(bearer());
    await expect(build(reflector).canActivate(context)).resolves.toBe(true);
    expect(cache.get).toHaveBeenCalledTimes(1);
    expect(request.user.sub).toBe('u1');
  });

  it('public routes skip the check entirely', async () => {
    const { context, reflector } = ctx({}, true);
    await expect(build(reflector).canActivate(context)).resolves.toBe(true);
    expect(cache.get).not.toHaveBeenCalled();
  });

  it('disabled / deleted user (flag set): 401 on the very next request, no user attached', async () => {
    await revocation.revoke('u1');
    const { context, reflector, request } = ctx(bearer());
    await expect(build(reflector).canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });

  it('re-enabled user (flag cleared): allowed again', async () => {
    await revocation.revoke('u1');
    await revocation.clear('u1');
    const { context, reflector } = ctx(bearer());
    await expect(build(reflector).canActivate(context)).resolves.toBe(true);
  });

  it('the flag outlives the access token (TTL >= 1h > JWT_EXPIRES_IN 15m)', async () => {
    await revocation.revoke('u1');
    expect(cache.set).toHaveBeenCalledWith('auth:revoked:u1', '1', 3600);
  });

  it('only that user is cut off', async () => {
    await revocation.revoke('someone-else');
    const { context, reflector } = ctx(bearer());
    await expect(build(reflector).canActivate(context)).resolves.toBe(true);
  });

  it('bad / missing token: 401 before any Redis read', async () => {
    for (const h of [{}, { authorization: 'Bearer nope' }]) {
      const { context, reflector } = ctx(h);
      await expect(
        build(reflector).canActivate(context),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
    expect(cache.get).not.toHaveBeenCalled();
  });
});
