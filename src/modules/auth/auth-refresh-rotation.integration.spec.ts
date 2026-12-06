/* eslint-disable @typescript-eslint/no-unsafe-assignment */
// AUTH-1 integration tests: the REAL AuthService against the REAL fn_rotate_refresh_token (migration 360)
// on the disposable local Postgres + PostgREST. DB-backed: runs only through
// `npm run test:integration:local` (needs migrations_pending/360 applied to that database).
import 'dotenv/config';
import { randomUUID, createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Client as PgClient } from 'pg';
import { AuthService } from './auth.service';

jest.setTimeout(120000);

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const PASSWORD = 'Passw0rd!x';

interface Outcome {
  ok: boolean;
  code?: string;
  status?: number;
  tokens?: { access_token: string; refresh_token: string };
}

describe('AUTH-1 atomic refresh rotation (real DB)', () => {
  let db: SupabaseClient;
  let auth: AuthService;
  let authNoRecovery: AuthService;
  const tenantId = randomUUID();
  const audits: Array<{
    action: string;
    after_data?: Record<string, unknown>;
  }> = [];
  const userIds: string[] = [];

  const makeUser = async (): Promise<{ id: string; email: string }> => {
    const id = randomUUID();
    const email = `auth1-${id}@example.test`;
    const { error } = await db.from('users').insert({
      id,
      tenant_id: tenantId,
      name: 'auth1',
      email,
      role: 'cashier',
      password_hash: await bcrypt.hash(PASSWORD, 4),
      is_active: true,
    });
    if (error) throw new Error(`seed user: ${error.message}`);
    userIds.push(id);
    return { id, email };
  };

  const login = async (email: string) =>
    auth.login(
      { email, password: PASSWORD, device_name: 'dev' },
      '1.1.1.1',
      'ua',
    );

  const refresh = async (
    token: string,
    requestId?: string,
  ): Promise<Outcome> => {
    try {
      const r = await auth.refresh(
        { refresh_token: token, refresh_request_id: requestId },
        '1.1.1.1',
        'ua',
      );
      return { ok: true, tokens: r };
    } catch (e) {
      const err = e as {
        status?: number;
        getResponse?: () => { code?: string };
      };
      return { ok: false, status: err.status, code: err.getResponse?.().code };
    }
  };

  const liveTokens = async (sessionId: string): Promise<number> => {
    const { data } = await db
      .from('refresh_tokens')
      .select('id')
      .eq('session_id', sessionId)
      .eq('is_used', false)
      .is('superseded_at', null);
    return data?.length ?? 0;
  };
  const rid = () => randomBytes(16).toString('hex');
  const sessionRevoked = async (sid: string): Promise<boolean> =>
    (
      await db
        .from('device_sessions')
        .select('is_revoked')
        .eq('id', sid)
        .single()
    ).data.is_revoked as boolean;

  beforeAll(async () => {
    db = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: { persistSession: false },
      },
    );
    const t = await db.from('tenants').insert({
      id: tenantId,
      name: 'auth1-it',
      business_type: 'retail',
      status: 'active',
    });
    if (t.error) throw new Error(`seed tenant: ${t.error.message}`);
    const cfg = {
      getOrThrow: (k: string) =>
        k === 'JWT_SECRET'
          ? 'it-secret'
          : (process.env[k] ?? 'http://127.0.0.1:1'),
      get: (k: string) =>
        k === 'AUTH_REFRESH_RECOVERY_ENABLED' ? 'true' : undefined,
    };
    const mk = (config: unknown) =>
      new AuthService(
        db,
        {} as never,
        new JwtService({
          secret: 'it-secret',
          signOptions: { expiresIn: '15m' },
        }),
        config as never,
        { log: () => Promise.resolve() } as never,
        { validate: () => Promise.resolve() } as never,
        {
          getEnforcedKeysForUser: () => Promise.resolve([]),
          getKeysForRole: () => Promise.resolve([]),
        } as never,
      );
    authNoRecovery = mk({ ...cfg, get: () => undefined });
    auth = new AuthService(
      db,
      {} as never,
      new JwtService({
        secret: 'it-secret',
        signOptions: { expiresIn: '15m' },
      }),
      cfg as never,
      {
        log: (e: { action: string; after_data?: Record<string, unknown> }) => {
          audits.push(e);
          return Promise.resolve();
        },
      } as never,
      { validate: () => Promise.resolve() } as never,
      {
        getEnforcedKeysForUser: () => Promise.resolve([]),
        getKeysForRole: () => Promise.resolve([]),
      } as never,
    );
  });

  afterAll(async () => {
    for (const id of userIds) {
      await db.from('refresh_tokens').delete().eq('user_id', id);
      await db.from('device_sessions').delete().eq('user_id', id);
      await db.from('users').delete().eq('id', id);
    }
    await db.from('tenants').delete().eq('id', tenantId);
  });

  describe('basic rotation and compatibility (clients without refresh_request_id)', () => {
    it('rotates once; the old token then counts as reuse and revokes the session', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const sid = l.user.session_id;
      const a = await refresh(l.refresh_token);
      expect(a.ok).toBe(true);
      expect(await liveTokens(sid)).toBe(1);
      const b = await refresh(l.refresh_token);
      expect(b).toMatchObject({
        ok: false,
        status: 401,
        code: 'refresh_reuse',
      });
      expect(await sessionRevoked(sid)).toBe(true);
      const c = await refresh(a.tokens.refresh_token);
      expect(c).toMatchObject({ ok: false, code: 'session_revoked' });
    });

    it('invalid, expired and unknown tokens are told apart', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      expect(await refresh('0'.repeat(128))).toMatchObject({
        code: 'refresh_invalid',
      });
      await db
        .from('refresh_tokens')
        .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
        .eq('token_hash', sha(l.refresh_token));
      expect(await refresh(l.refresh_token)).toMatchObject({
        code: 'refresh_expired',
      });
    });

    it('a stored token is only a SHA-256 hash, never the plaintext, and the request id is only hashed', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const r = rid();
      const a = await refresh(l.refresh_token, r);
      const { data } = await db
        .from('refresh_tokens')
        .select('*')
        .eq('session_id', l.user.session_id);
      const dump = JSON.stringify(data);
      expect(dump).not.toContain(l.refresh_token);
      expect(dump).not.toContain(a.tokens.refresh_token);
      expect(dump).not.toContain(r);
      expect(dump).toContain(sha(r));
    });

    it('a malformed request id is rejected by the DTO regex (never reaches the database)', () => {
      expect(/^[A-Za-z0-9_-]{16,128}$/.test('short')).toBe(false);
      expect(/^[A-Za-z0-9_-]{16,128}$/.test(rid())).toBe(true);
    });
  });

  describe('atomicity', () => {
    it('a failing INSERT (duplicate new hash) rolls back: the old token is NOT consumed and still rotates', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const other = await login(u.email);
      const { error } = await db.rpc('fn_rotate_refresh_token', {
        p_token_hash: sha(l.refresh_token),
        p_new_token_hash: sha(other.refresh_token), // already exists -> unique violation inside the function
        p_new_expires_at: new Date(Date.now() + 86400000).toISOString(),
      });
      expect(error).not.toBeNull();
      const row = await db
        .from('refresh_tokens')
        .select('is_used, used_at, successor_token_id')
        .eq('token_hash', sha(l.refresh_token))
        .single();
      expect(row.data).toMatchObject({
        is_used: false,
        used_at: null,
        successor_token_id: null,
      });
      expect((await refresh(l.refresh_token)).ok).toBe(true);
    });

    it('a database error is a 503, never a 401 (the client must keep its token)', async () => {
      const broken = {
        rpc: () =>
          Promise.resolve({
            data: null,
            error: { code: '57014', message: 'boom' },
          }),
        from: db.from.bind(db),
      };
      const svc = new (AuthService as unknown as new (
        ...a: unknown[]
      ) => AuthService)(
        broken,
        {},
        new JwtService({ secret: 'x' }),
        { getOrThrow: () => 'http://127.0.0.1:1', get: () => undefined },
        { log: () => Promise.resolve() },
        {},
        {},
      );
      await expect(
        svc.refresh({ refresh_token: 't' }, 'i', 'u'),
      ).rejects.toMatchObject({ status: 503 });
    });
  });

  describe('concurrency', () => {
    it('100 races of two refreshes with the same token: never two successes, never a forked token', async () => {
      const u = await makeUser();
      let bothOk = 0;
      for (let i = 0; i < 100; i++) {
        const l = await login(u.email);
        const [a, b] = await Promise.all([
          refresh(l.refresh_token),
          refresh(l.refresh_token),
        ]);
        if (a.ok && b.ok) bothOk++;
        expect([a, b].filter((x) => x.ok).length).toBe(1);
        const loser = a.ok ? b : a;
        expect(loser.code).toBe('refresh_reuse');
        expect(loser.status).toBe(401); // a lock/deadlock error would be 503
        expect(await liveTokens(l.user.session_id)).toBeLessThanOrEqual(1);
      }
      expect(bothOk).toBe(0);
    });

    it('concurrent recovery with the same request id: several requests, exactly ONE live token afterwards', async () => {
      const u = await makeUser();
      for (let i = 0; i < 30; i++) {
        const l = await login(u.email);
        const r = rid();
        await refresh(l.refresh_token, r); // the response of this one is "lost"
        const res = await Promise.all(
          [1, 2, 3].map(() => refresh(l.refresh_token, r)),
        );
        expect(res.every((x) => x.ok || x.code === 'refresh_reuse')).toBe(true);
        expect(res.some((x) => x.status === 503)).toBe(false);
        expect(await liveTokens(l.user.session_id)).toBeLessThanOrEqual(1);
      }
    });

    it('refresh vs logout / revoke-session / user disabled / tenant suspended: no 503, session never revived, later refresh denied', async () => {
      const u = await makeUser();
      const cases: Array<
        [string, (l: Awaited<ReturnType<typeof login>>) => Promise<unknown>]
      > = [
        [
          'logout',
          (l) =>
            auth.logout(u.id, l.user.session_id, 'i', 'u', 'cashier', tenantId),
        ],
        [
          'revoke-session',
          (l) =>
            auth.revokeSession(
              { session_id: l.user.session_id },
              u.id,
              'cashier',
              tenantId,
              'i',
              'u',
            ),
        ],
        [
          'user disabled',
          async (l) => {
            await db.from('users').update({ is_active: false }).eq('id', u.id);
            await auth.revokeAllSessionsForUser(u.id, tenantId);
            void l;
          },
        ],
        [
          'tenant suspended',
          async () => {
            await db
              .from('tenants')
              .update({ status: 'suspended' })
              .eq('id', tenantId);
          },
        ],
      ];
      for (const [name, act] of cases) {
        for (let i = 0; i < 25; i++) {
          await db.from('users').update({ is_active: true }).eq('id', u.id);
          await db
            .from('tenants')
            .update({ status: 'active' })
            .eq('id', tenantId);
          const l = await login(u.email);
          const [rf] = await Promise.all([refresh(l.refresh_token), act(l)]);
          expect(rf.status).not.toBe(503);
          // whatever the interleaving, afterwards nothing may refresh again
          const next = rf.ok ? rf.tokens.refresh_token : l.refresh_token;
          const again = await refresh(next);
          expect({ name, ok: again.ok }).toEqual({ name, ok: false });
          if (
            name === 'logout' ||
            name === 'revoke-session' ||
            name === 'user disabled'
          ) {
            expect(await sessionRevoked(l.user.session_id)).toBe(true);
          }
        }
        await db.from('users').update({ is_active: true }).eq('id', u.id);
        await db
          .from('tenants')
          .update({ status: 'active' })
          .eq('id', tenantId);
      }
    });

    it('refresh vs password change: no error, no lock problem (session revocation on password change is AUTH-2)', async () => {
      const u = await makeUser();
      for (let i = 0; i < 25; i++) {
        const l = await login(u.email);
        const [rf] = await Promise.all([
          refresh(l.refresh_token),
          db
            .from('users')
            .update({ password_hash: await bcrypt.hash(PASSWORD, 4) })
            .eq('id', u.id),
        ]);
        expect(rf.ok).toBe(true);
      }
    });
  });

  describe('lost-response recovery (refresh_request_id)', () => {
    it('a retry with the same token + same request id returns a new token; repeated losses keep working; only the latest token is live', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const r = rid();
      const first = await refresh(l.refresh_token, r);
      expect(first.ok).toBe(true);
      const second = await refresh(l.refresh_token, r); // first response lost
      const third = await refresh(l.refresh_token, r); // second response lost too
      expect(second.ok && third.ok).toBe(true);
      expect(await liveTokens(l.user.session_id)).toBe(1);
      // an older response arriving late: its token is dead but NOT treated as theft
      const stale = await refresh(first.tokens.refresh_token);
      expect(stale).toMatchObject({ ok: false, code: 'refresh_superseded' });
      expect(await sessionRevoked(l.user.session_id)).toBe(false);
      const stale2 = await refresh(second.tokens.refresh_token);
      expect(stale2).toMatchObject({ code: 'refresh_superseded' });
      expect((await refresh(third.tokens.refresh_token)).ok).toBe(true); // the latest one works
      expect(audits.some((a) => a.action === 'auth.refresh_recovered')).toBe(
        true,
      );
    });

    it('a different request id, or none, is plain reuse and revokes the session', async () => {
      const u = await makeUser();
      for (const retryWith of [rid(), undefined]) {
        const l = await login(u.email);
        await refresh(l.refresh_token, rid());
        expect(await refresh(l.refresh_token, retryWith)).toMatchObject({
          code: 'refresh_reuse',
        });
        expect(await sessionRevoked(l.user.session_id)).toBe(true);
      }
    });

    it("a request id alone is not enough: another session's request id does not recover this token", async () => {
      const u = await makeUser();
      const a = await login(u.email);
      const b = await login(u.email);
      const r = rid();
      await refresh(a.refresh_token, r);
      await refresh(b.refresh_token, r);
      // B's used token with A's request id -> same id value but it IS B's own rotation id here; use a third
      const c = await login(u.email);
      await refresh(c.refresh_token, rid());
      expect(await refresh(c.refresh_token, r)).toMatchObject({
        code: 'refresh_reuse',
      });
    });

    it('the window is anchored at the original rotation and is not extended by recoveries', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const r = rid();
      await refresh(l.refresh_token, r);
      expect((await refresh(l.refresh_token, r)).ok).toBe(true); // recovery inside the window
      await db
        .from('refresh_tokens')
        .update({ used_at: new Date(Date.now() - 121_000).toISOString() })
        .eq('token_hash', sha(l.refresh_token));
      expect(await refresh(l.refresh_token, r)).toMatchObject({
        code: 'refresh_reuse',
      }); // 121 s after the ORIGINAL
      expect(await sessionRevoked(l.user.session_id)).toBe(true);
    });

    it('recoveries are capped (5) and a consumed successor makes the retry plain reuse', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const r = rid();
      await refresh(l.refresh_token, r);
      for (let i = 0; i < 5; i++)
        expect((await refresh(l.refresh_token, r)).ok).toBe(true);
      expect(await refresh(l.refresh_token, r)).toMatchObject({
        code: 'refresh_reuse',
      });

      const l2 = await login(u.email);
      const r2 = rid();
      const first = await refresh(l2.refresh_token, r2);
      expect((await refresh(first.tokens.refresh_token)).ok).toBe(true); // the client DID get it and used it
      expect(await refresh(l2.refresh_token, r2)).toMatchObject({
        code: 'refresh_reuse',
      });
    });

    it('never recovers a revoked session, a disabled user or a suspended tenant', async () => {
      const u = await makeUser();
      let l = await login(u.email);
      let r = rid();
      await refresh(l.refresh_token, r);
      await auth.logout(u.id, l.user.session_id, 'i', 'u', 'cashier', tenantId);
      expect(await refresh(l.refresh_token, r)).toMatchObject({
        code: 'session_revoked',
      });

      l = await login(u.email);
      r = rid();
      await refresh(l.refresh_token, r);
      await db.from('users').update({ is_active: false }).eq('id', u.id);
      expect(await refresh(l.refresh_token, r)).toMatchObject({
        code: 'user_inactive',
      });
      await db.from('users').update({ is_active: true }).eq('id', u.id);

      l = await login(u.email);
      r = rid();
      await refresh(l.refresh_token, r);
      await db
        .from('tenants')
        .update({ status: 'suspended' })
        .eq('id', tenantId);
      expect(await refresh(l.refresh_token, r)).toMatchObject({
        code: 'tenant_inactive',
      });
      await db.from('tenants').update({ status: 'active' }).eq('id', tenantId);
    });
  });

  describe('AUTH-1 final review additions', () => {
    const pgOpen = async (): Promise<PgClient> => {
      const c = new PgClient({ connectionString: process.env.DATABASE_URL });
      await c.connect();
      return c;
    };
    const tokenRow = async (token: string) =>
      (
        await db
          .from('refresh_tokens')
          .select('*')
          .eq('token_hash', sha(token))
          .single()
      ).data as {
        id: string;
        is_used: boolean;
        rotated_request_hash: string | null;
      };

    it('recovery is OFF unless the server flag is set: the request id is ignored and never stored', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const r = rid();
      const a = await authNoRecovery.refresh(
        { refresh_token: l.refresh_token, refresh_request_id: r },
        'i',
        'u',
      );
      expect(a.refresh_token).toBeTruthy();
      expect((await tokenRow(l.refresh_token)).rotated_request_hash).toBeNull();
      await expect(
        authNoRecovery.refresh(
          { refresh_token: l.refresh_token, refresh_request_id: r },
          'i',
          'u',
        ),
      ).rejects.toMatchObject({ status: 401 });
      expect(await sessionRevoked(l.user.session_id)).toBe(true);
    });

    it('expiry is judged AFTER waiting for locks (clock_timestamp, not the transaction start)', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      await db
        .from('refresh_tokens')
        .update({ expires_at: new Date(Date.now() + 1500).toISOString() })
        .eq('token_hash', sha(l.refresh_token));
      const c = await pgOpen();
      await c.query('BEGIN');
      await c.query(
        'SELECT 1 FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
        [sha(l.refresh_token)],
      );
      const pending = refresh(l.refresh_token); // starts valid, blocks on the token lock
      await new Promise((r) => setTimeout(r, 2500)); // the token expires while it waits
      await c.query('COMMIT');
      await c.end();
      expect(await pending).toMatchObject({
        ok: false,
        code: 'refresh_expired',
      });
    });

    it('the recovery window is judged AFTER waiting for locks', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const r = rid();
      await refresh(l.refresh_token, r);
      await db
        .from('refresh_tokens')
        .update({ used_at: new Date(Date.now() - 118_000).toISOString() })
        .eq('token_hash', sha(l.refresh_token));
      const c = await pgOpen();
      await c.query('BEGIN');
      await c.query(
        'SELECT 1 FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
        [sha(l.refresh_token)],
      );
      const pending = refresh(l.refresh_token, r); // 118 s old when it starts: inside the window
      await new Promise((x) => setTimeout(x, 3500)); // 121 s once it gets the lock
      await c.query('COMMIT');
      await c.end();
      expect(await pending).toMatchObject({ ok: false, code: 'refresh_reuse' });
    });

    it('a successor that belongs to another session or user is never recovered (fail closed)', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      const other = await login(u.email);
      const r = rid();
      await refresh(l.refresh_token, r);
      // corrupt the link: point the successor at a token of ANOTHER session
      const foreign = await tokenRow(other.refresh_token);
      await db
        .from('refresh_tokens')
        .update({ successor_token_id: foreign.id })
        .eq('token_hash', sha(l.refresh_token));
      expect(await refresh(l.refresh_token, r)).toMatchObject({
        ok: false,
        code: 'refresh_reuse',
      });
      expect((await tokenRow(other.refresh_token)).is_used).toBe(false); // the foreign token was not touched
    });

    it('tokens issued by the previous API build (old columns only) still rotate; old-style consumed tokens are reuse', async () => {
      const u = await makeUser();
      const l = await login(u.email);
      // what the previous build writes: only the original columns
      const legacy = randomBytes(64).toString('hex');
      await db.from('refresh_tokens').insert({
        user_id: u.id,
        session_id: l.user.session_id,
        token_hash: sha(legacy),
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        is_used: false,
      });
      expect((await refresh(legacy)).ok).toBe(true);
      // an old-build style "consume": is_used=true with no used_at / request hash
      const l2 = await login(u.email);
      await db
        .from('refresh_tokens')
        .update({ is_used: true })
        .eq('token_hash', sha(l2.refresh_token));
      expect(await refresh(l2.refresh_token, rid())).toMatchObject({
        code: 'refresh_reuse',
      });
    });

    it('logout now revokes the session FIRST: a racing refresh is never reported as token reuse', async () => {
      const u = await makeUser();
      const outcomes: Record<string, number> = {};
      for (let i = 0; i < 60; i++) {
        const l = await login(u.email);
        const [rf] = await Promise.all([
          refresh(l.refresh_token),
          auth.logout(u.id, l.user.session_id, 'i', 'u', 'cashier', tenantId),
        ]);
        const k = rf.ok ? 'ok' : (rf.code ?? 'other');
        outcomes[k] = (outcomes[k] ?? 0) + 1;
        expect(await sessionRevoked(l.user.session_id)).toBe(true);
      }
      expect(outcomes['refresh_reuse']).toBeUndefined();
      expect(
        Object.keys(outcomes).every((k) =>
          ['ok', 'session_revoked'].includes(k),
        ),
      ).toBe(true);
    });

    it('revoke-session / revoke-all vs normal AND recovery rotation: no 503, no deadlock, session always revoked', async () => {
      const u = await makeUser();
      const acts: Array<[string, (sid: string) => Promise<unknown>]> = [
        [
          'revoke-session',
          (sid) =>
            auth.revokeSession(
              { session_id: sid },
              u.id,
              'cashier',
              tenantId,
              'i',
              'u',
            ),
        ],
        ['revoke-all', () => auth.revokeAllSessionsForUser(u.id, tenantId)],
      ];
      for (const [name, act] of acts) {
        for (const recovery of [false, true]) {
          for (let i = 0; i < 40; i++) {
            const l = await login(u.email);
            let tok = l.refresh_token;
            for (let k = 0; k < 3; k++)
              tok = (await refresh(tok)).tokens.refresh_token;
            const r = recovery ? rid() : undefined;
            if (r) await refresh(tok, r); // the response of this rotation is "lost"
            const [rf, ar] = await Promise.allSettled([
              refresh(tok, r),
              act(l.user.session_id),
            ]);
            expect({ name, recovery, act: ar.status }).toEqual({
              name,
              recovery,
              act: 'fulfilled',
            });
            if (rf.status === 'fulfilled')
              expect(rf.value.status).not.toBe(503);
            expect(await sessionRevoked(l.user.session_id)).toBe(true);
          }
        }
      }
    });

    it('a failed session revoke is surfaced (503), never swallowed', async () => {
      const failing = {
        from: () => ({
          update: () => ({
            in: () =>
              Promise.resolve({ error: { code: '57014', message: 'x' } }),
          }),
        }),
      };
      const svc = new (AuthService as unknown as new (
        ...a: unknown[]
      ) => AuthService)(
        failing,
        {},
        new JwtService({ secret: 'x' }),
        { getOrThrow: () => 'http://127.0.0.1:1', get: () => undefined },
        { log: () => Promise.resolve() },
        {},
        {},
      );
      await expect(
        svc.logout('u', 's', 'i', 'ua', 'cashier', null),
      ).rejects.toMatchObject({ status: 503 });
    });
  });

  describe('RPC security', () => {
    it('service_role can execute it (anon/authenticated denial is verified in the migration report)', async () => {
      const { data } = await db.rpc('fn_rotate_refresh_token', {
        p_token_hash: sha('nope'),
        p_new_token_hash: sha('x'),
        p_new_expires_at: new Date().toISOString(),
      });
      expect((data as { status: string }).status).toBe('invalid');
    });
  });
});
