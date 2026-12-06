import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  ConflictException,
  ServiceUnavailableException,
  Inject,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { SUPABASE_CLIENT } from '../../shared/supabase/supabase.module';
import { AccountingBootstrapService } from './accounting-bootstrap.service';
import { ensureBranchWarehouse } from '../branches/branch-warehouse.util';
import { AuditService } from '../../core/audit/audit.service';
import { BranchValidatorService } from '../../core/security/branch-validator.service';
import { PermissionsService } from '../../core/permissions/permissions.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RevokeSessionDto } from './dto/revoke-session.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

// Narrow row shapes for the two `users` selects below — passed as the
// postgrest-js select() generic so `data`/`error` come back properly typed
// instead of `any`, without introducing a cast or touching any other query
// in this file.
interface LoginUserRow {
  id: string;
  email: string;
  password_hash: string | null;
  role: string;
  tenant_id: string | null;
  is_active: boolean;
  name: string;
  branch_id: string | null;
}

interface MeUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  tenant_id: string | null;
  is_active: boolean;
  created_at: string;
  branch_id: string | null;
}

// Remaining narrow row shapes for every other `.select()` in this file whose
// result flows into a typed sink (a typed object literal, a typed function
// parameter, `new Date(...)`, etc.) — same reasoning as LoginUserRow/
// MeUserRow above, kept minimal and query-local rather than one shared "User"
// type, since each query selects different columns.
interface RoleNameRow {
  role: { name: string } | null;
}

interface TenantBusinessTypeRow {
  business_type: string | null;
  activity: string | null;
}

interface IdRow {
  id: string;
}

interface PlanRow {
  id: string;
  trial_days: number;
}

interface RegisterUserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  tenant_id: string | null;
}

/** Recovery window for a lost refresh response, counted from the ORIGINAL rotation (never extended). */
export const REFRESH_RECOVERY_WINDOW_SECONDS = 120;
const REFRESH_TOKEN_TTL_DAYS = 7;

interface RotateResult {
  status:
    | 'rotated'
    | 'recovered'
    | 'invalid'
    | 'expired'
    | 'session_revoked'
    | 'superseded'
    | 'user_inactive'
    | 'tenant_inactive'
    | 'reuse';
  user_id?: string;
  session_id: string;
  tenant_id?: string | null;
  recovery_count?: number;
  user: {
    id: string;
    email: string;
    role: string;
    tenant_id: string | null;
    branch_id: string | null;
  };
}

interface DeviceSessionWithJoinsRow {
  id: string;
  device_name: string;
  device_type: string;
  ip_address: string | null;
  last_active_at: string;
  is_revoked: boolean;
  created_at: string;
  user_id: string;
  tenant_id: string | null;
  user: { name: string; email: string } | null;
  tenant: { name: string } | null;
}

const ACTIVITY_SECTION_TO_BUSINESS_TYPE: Record<string, string> = {
  restaurant: 'restaurant',
  cafe: 'cafe',
  fastFood: 'restaurant',
  bakery: 'restaurant',
  juice: 'cafe',
  foodTruck: 'restaurant',
  grocery: 'retail',
  supermarket: 'retail',
  perfume: 'retail',
  stationery: 'retail',
  gifts: 'retail',
  menClothing: 'retail',
  womenClothing: 'retail',
  shoes: 'retail',
  accessories: 'retail',
  tailoring: 'services',
  pharmacy: 'retail',
  medical: 'services',
  clinic: 'services',
  optics: 'retail',
  supplements: 'retail',
  barber: 'services',
  womenSalon: 'services',
  spa: 'services',
  cosmetics: 'retail',
  carWash: 'services',
  laundry: 'services',
  phoneFix: 'workshop',
  carWorkshop: 'workshop',
  homeServices: 'services',
  phones: 'retail',
  gadgets: 'retail',
  gaming: 'retail',
  furniture: 'retail',
  homeware: 'retail',
  flowers: 'retail',
  pets: 'retail',
};

@Injectable()
export class AuthService {
  // Anon-key client used only to exchange a magiclink token_hash for a real Supabase
  // session (verifyOtp) — a separate, lightweight instance rather than adding a second
  // DI-provided client for one narrow purpose. Never used for any data access.
  // `ReturnType<typeof createClient>` rather than the bare `SupabaseClient`
  // import — createClient()'s inferred generic instantiation doesn't
  // structurally match the bare-imported type's default generics on this
  // supabase-js version, which otherwise flags every assignment below as
  // unsafe even though both sides are the same real client type.
  private readonly realtimeAnonClient: ReturnType<typeof createClient>;
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: SupabaseClient,
    private readonly accountingBootstrapService: AccountingBootstrapService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly auditService: AuditService,
    private readonly branchValidator: BranchValidatorService,
    private readonly permissionsService: PermissionsService,
  ) {
    this.realtimeAnonClient = createClient(
      this.config.getOrThrow<string>('SUPABASE_URL'),
      this.config.getOrThrow<string>('SUPABASE_ANON_KEY'),
    );
  }

  private realtimeEmailForTenant(tenantId: string): string {
    return `realtime-${tenantId}@internal.sefay.local`;
  }

  /**
   * Mints a genuine Supabase Auth session tagged with app_metadata.tenant_id, used
   * purely so the browser's Supabase Realtime subscription can be authenticated —
   * RLS policies on tables/orders/order_items read this claim to scope Postgres
   * Changes events to the right tenant. Deliberately does NOT touch the project's
   * JWT signing key (stays on the already-active ES256 key) — this bridges our own
   * auth into Supabase's native Auth system instead, via one persistent synthetic
   * user per tenant (deterministic email, lazily created, reused across logins
   * rather than growing auth.users by one row per login).
   *
   * Best-effort: if Supabase Auth is ever unreachable or misconfigured, login/refresh
   * must still succeed for the app's own auth — this just returns null and the
   * frontend falls back to polling for that session.
   */
  private async mintRealtimeToken(
    tenantId: string | null,
  ): Promise<string | null> {
    if (!tenantId) return null;
    const email = this.realtimeEmailForTenant(tenantId);

    try {
      const { error: createErr } = await this.supabase.auth.admin.createUser({
        email,
        email_confirm: true,
        app_metadata: { tenant_id: tenantId },
      });
      // Idempotent: ignore "already exists" so this works both on first mint and
      // every subsequent one for the same tenant.
      if (
        createErr &&
        !/already been registered|already exists/i.test(createErr.message ?? '')
      ) {
        throw createErr;
      }

      const { data: linkData, error: linkErr } =
        await this.supabase.auth.admin.generateLink({
          type: 'magiclink',
          email,
        });
      if (linkErr || !linkData?.properties?.hashed_token) return null;

      const { data: verifyData, error: verifyErr } =
        await this.realtimeAnonClient.auth.verifyOtp({
          token_hash: linkData.properties.hashed_token,
          type: 'magiclink',
        });
      if (verifyErr || !verifyData.session) return null;

      return verifyData.session.access_token;
    } catch {
      return null;
    }
  }

  // Phase 2 of the multi-role migration — reads the full role set from
  // user_roles (joined to roles.name, not the FK's UUID, since every Guard
  // matches against string literals like 'superadmin'/'owner'). Falls back
  // to [] on any error so a lookup failure degrades to "no extra roles"
  // rather than breaking login; callers always OR this with the existing
  // primary `role` before trusting the result.
  private async getUserRoleNames(userId: string): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('user_roles')
      .select<string, RoleNameRow>('role:roles!user_roles_role_id_fkey(name)')
      .eq('user_id', userId);

    if (error || !data) return [];
    return data
      .map((row) => row.role?.name)
      .filter((name): name is string => !!name);
  }

  private async getUserPermissions(role: string): Promise<string[]> {
    const { data } = await this.supabase
      .from('role_permissions')
      .select('permission_key')
      .eq('role', role)
      .eq('is_granted', true);

    return (data ?? []).map(
      (r: { permission_key: string }) => r.permission_key,
    );
  }

  private async getTenantFeatures(tenantId: string | null): Promise<string[]> {
    if (!tenantId) return [];

    const { data: subscription } = await this.supabase
      .from('subscriptions')
      .select<string, { plan_id: string }>('plan_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .maybeSingle();

    const planId = subscription?.plan_id ?? null;

    const planFeatures: string[] = [];
    if (planId) {
      const { data: pf } = await this.supabase
        .from('plan_features')
        .select('feature_key')
        .eq('plan_id', planId)
        .eq('is_enabled', true);
      (pf ?? []).forEach((r: { feature_key: string }) =>
        planFeatures.push(r.feature_key),
      );
    }

    const { data: overrides } = await this.supabase
      .from('tenant_feature_overrides')
      .select('feature_key, is_enabled')
      .eq('tenant_id', tenantId);

    const featureMap = new Map<string, boolean>();
    planFeatures.forEach((key) => featureMap.set(key, true));
    (overrides ?? []).forEach(
      (o: { feature_key: string; is_enabled: boolean | null }) => {
        if (o.is_enabled !== null) featureMap.set(o.feature_key, o.is_enabled);
      },
    );

    return Array.from(featureMap.entries())
      .filter(([, enabled]) => enabled)
      .map(([key]) => key);
  }

  private async getTenantBusinessType(
    tenantId: string | null,
  ): Promise<{ business_type: string | null; activity: string | null }> {
    if (!tenantId) return { business_type: null, activity: null };

    const { data } = await this.supabase
      .from('tenants')
      .select<string, TenantBusinessTypeRow>('business_type, activity')
      .eq('id', tenantId)
      .is('deleted_at', null)
      .single();

    return {
      business_type: data?.business_type ?? null,
      activity: data?.activity ?? null,
    };
  }

  async login(dto: LoginDto, ip: string, userAgent: string) {
    const { data: user, error } = await this.supabase
      .from('users')
      .select<
        string,
        LoginUserRow
      >('id, email, password_hash, role, tenant_id, is_active, name, branch_id')
      .eq('email', dto.email)
      .is('deleted_at', null)
      .single();

    if (error || !user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.is_active) {
      throw new ForbiddenException('Account is inactive');
    }

    // Branch Domain Batch 2, B5 (Owner-approved) — a restricted user
    // (branch_id set) whose assigned branch has since gone inactive or
    // been soft-deleted must not receive a working session at all; without
    // this, they got a valid JWT and then hit a confusing wall of
    // cascading 403/404s on every branch-scoped endpoint (the exact
    // symptom found in the earlier real-user E2E audit). Reuses
    // BranchValidatorService.validate() — the same is_active=true AND
    // deleted_at IS NULL check every other branch-scoped path already
    // relies on — rather than a second, parallel check. Central users
    // (branch_id null) are entirely unaffected.
    if (user.branch_id) {
      await this.branchValidator.validate(user.branch_id, user.tenant_id);
    }

    const valid = await bcrypt.compare(dto.password, user.password_hash);
    if (!valid) {
      await this.auditService.log({
        tenant_id: user.tenant_id,
        actor_id: user.id,
        actor_role: user.role,
        action: 'auth.login_failed',
        resource_type: 'auth',
        resource_id: user.id,
        ip_address: ip,
        device: userAgent,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const { data: session } = await this.supabase
      .from('device_sessions')
      .insert({
        user_id: user.id,
        tenant_id: user.tenant_id,
        device_name: dto.device_name,
        device_type: 'web',
        ip_address: ip,
        user_agent: userAgent,
        last_active_at: new Date().toISOString(),
        is_revoked: false,
      })
      .select<string, IdRow>('id')
      .single();

    if (!session) {
      throw new ServiceUnavailableException('Failed to create session');
    }

    const { business_type, activity } = await this.getTenantBusinessType(
      user.tenant_id,
    );
    const roleNames = await this.getUserRoleNames(user.id);

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      roles: roleNames.length > 0 ? roleNames : [user.role],
      tenant_id: user.tenant_id,
      session_id: session.id,
      business_type,
      activity,
      branch_id: user.branch_id,
    };

    const access_token = this.jwtService.sign(payload);
    const refresh_token = crypto.randomBytes(64).toString('hex');
    const token_hash = crypto
      .createHash('sha256')
      .update(refresh_token)
      .digest('hex');

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.supabase.from('refresh_tokens').insert({
      user_id: user.id,
      session_id: session.id,
      token_hash,
      expires_at: expiresAt.toISOString(),
      is_used: false,
    });

    await this.auditService.log({
      tenant_id: user.tenant_id,
      actor_id: user.id,
      actor_role: user.role,
      action: 'auth.login',
      resource_type: 'auth',
      resource_id: user.id,
      ip_address: ip,
      device: userAgent,
    });

    const [permissions, features, realtime_token] = await Promise.all([
      this.getUserPermissions(user.role),
      this.getTenantFeatures(user.tenant_id),
      this.mintRealtimeToken(user.tenant_id),
    ]);

    return {
      access_token,
      refresh_token,
      realtime_token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenant_id: user.tenant_id,
        branch_id: user.branch_id,
        session_id: session.id,
        business_type,
        activity,
        permissions,
        features,
      },
    };
  }

  async register(dto: RegisterDto, ip: string, userAgent: string) {
    const { data: existing } = await this.supabase
      .from('users')
      .select('id')
      .eq('email', dto.email)
      .is('deleted_at', null)
      .maybeSingle();

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const { data: plan, error: planError } = await this.supabase
      .from('plans')
      .select<string, PlanRow>('id, trial_days')
      .eq('is_active', true)
      .order('price_monthly', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (planError || !plan) {
      throw new ServiceUnavailableException(
        'No active subscription plan is configured',
      );
    }

    const businessType =
      ACTIVITY_SECTION_TO_BUSINESS_TYPE[dto.activity] ?? 'other';
    const language = dto.language ?? 'ar';
    const currency = dto.currency ?? 'SAR';

    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + plan.trial_days);

    const { data: tenant, error: tenantError } = await this.supabase
      .from('tenants')
      .insert({
        name: dto.businessName,
        business_type: businessType,
        activity: dto.activity,
        status: 'trial',
        trial_ends_at: trialEndsAt.toISOString(),
        default_language: language,
        phone: dto.phone,
        email: dto.email,
        address: dto.city ?? null,
        currency,
      })
      .select<string, IdRow>('id')
      .single();

    if (tenantError || !tenant) {
      throw new ServiceUnavailableException('Failed to create tenant');
    }

    try {
      const password_hash = await bcrypt.hash(dto.password, 12);

      // Fetched once, used to both backfill users.role_id (kept in sync with
      // role, matching migration 060's original intent) and seed this user's
      // primary user_roles row below — closes the gap flagged during Phase 2
      // review where newly registered owners got no user_roles row at all.
      const { data: ownerRole, error: ownerRoleError } = await this.supabase
        .from('roles')
        .select('id')
        .eq('name', 'owner')
        .is('tenant_id', null)
        .single();

      if (ownerRoleError || !ownerRole) {
        throw new ServiceUnavailableException('Owner role is not configured');
      }

      const { data: user, error: userError } = await this.supabase
        .from('users')
        .insert({
          tenant_id: tenant.id,
          email: dto.email,
          password_hash,
          name: dto.ownerName,
          role: 'owner',
          role_id: ownerRole.id,
          language,
          is_active: true,
        })
        .select<string, RegisterUserRow>('id, email, name, role, tenant_id')
        .single();

      if (userError || !user) {
        throw new ServiceUnavailableException('Failed to create owner account');
      }

      // Supabase-js has no real cross-table BEGIN/COMMIT, so atomicity here
      // uses the same compensating pattern the rest of this block already
      // relies on for branches/subscriptions: on any failure below, the
      // catch deletes `tenant`, which cascades onto `users` (ON DELETE
      // CASCADE) and from there onto `user_roles` (ON DELETE CASCADE via
      // user_id) — this row can never survive a rolled-back registration.
      const { error: userRoleError } = await this.supabase
        .from('user_roles')
        .insert({
          user_id: user.id,
          role_id: ownerRole.id,
          is_primary: true,
        });

      if (userRoleError) {
        throw new ServiceUnavailableException('Failed to assign owner role');
      }

      const branchName =
        dto.branchName?.trim() || `${dto.businessName} - الفرع الرئيسي`;
      const { data: branch, error: branchError } = await this.supabase
        .from('branches')
        .insert({
          tenant_id: tenant.id,
          name: branchName,
          address: dto.city ?? null,
          is_active: true,
        })
        .select<string, IdRow>('id')
        .single();

      if (branchError || !branch) {
        throw new ServiceUnavailableException('Failed to create branch');
      }

      // Every branch needs a usable default warehouse, or sales skip stock
      // deduction and COGS. Best-effort: never blocks registration.
      await ensureBranchWarehouse(
        this.supabase,
        tenant.id,
        branch.id,
        branchName,
        this.logger,
      );

      // Accounting Bootstrap: every new tenant gets a fully operational
      // accounting configuration (owner, branch assignment, fiscal
      // calendar/year/12 periods, default book, system chart of accounts,
      // 8 role assignments) so M184's sales posting integration can resolve
      // from day one — see accounting-bootstrap.service.ts. Failure here
      // unwinds through the same compensating catch below as every other
      // step in this block.
      await this.accountingBootstrapService.bootstrap(
        tenant.id,
        branch.id,
        branchName,
      );

      const { error: subError } = await this.supabase
        .from('subscriptions')
        .insert({
          tenant_id: tenant.id,
          plan_id: plan.id,
          status: 'trial',
          billing_cycle: 'monthly',
          started_at: new Date().toISOString(),
          trial_ends_at: trialEndsAt.toISOString(),
        });

      if (subError) {
        throw new ServiceUnavailableException('Failed to create subscription');
      }

      const { data: session } = await this.supabase
        .from('device_sessions')
        .insert({
          user_id: user.id,
          tenant_id: tenant.id,
          device_name: dto.device_name ?? 'Signup',
          device_type: 'web',
          ip_address: ip,
          user_agent: userAgent,
          last_active_at: new Date().toISOString(),
          is_revoked: false,
        })
        .select<string, IdRow>('id')
        .single();

      if (!session) {
        throw new ServiceUnavailableException('Failed to create session');
      }

      const roleNames = await this.getUserRoleNames(user.id);

      const payload: JwtPayload = {
        sub: user.id,
        email: user.email,
        role: user.role,
        roles: roleNames.length > 0 ? roleNames : [user.role],
        tenant_id: user.tenant_id,
        session_id: session.id,
        business_type: businessType,
        activity: dto.activity,
        // The owner row created above never sets branch_id on insert, so it
        // is null (Central) by definition — no extra fetch needed here.
        branch_id: null,
      };

      const access_token = this.jwtService.sign(payload);
      const refresh_token = crypto.randomBytes(64).toString('hex');
      const token_hash = crypto
        .createHash('sha256')
        .update(refresh_token)
        .digest('hex');

      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      await this.supabase.from('refresh_tokens').insert({
        user_id: user.id,
        session_id: session.id,
        token_hash,
        expires_at: expiresAt.toISOString(),
        is_used: false,
      });

      await this.auditService.log({
        tenant_id: tenant.id,
        actor_id: user.id,
        actor_role: user.role,
        action: 'auth.register',
        resource_type: 'tenant',
        resource_id: tenant.id,
        ip_address: ip,
        device: userAgent,
      });

      const [permissions, features, realtime_token] = await Promise.all([
        this.getUserPermissions(user.role),
        this.getTenantFeatures(tenant.id),
        this.mintRealtimeToken(tenant.id),
      ]);

      return {
        access_token,
        refresh_token,
        realtime_token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          tenant_id: user.tenant_id,
          branch_id: null,
          session_id: session.id,
          business_type: businessType,
          activity: dto.activity,
          permissions,
          features,
        },
      };
    } catch (err) {
      await this.supabase.from('tenants').delete().eq('id', tenant.id);
      throw err;
    }
  }

  // AUTH-1: the whole rotation (validate session/user/tenant, consume the old token, store the new one)
  // runs inside fn_rotate_refresh_token, one transaction. A database error is a 503, never a 401: the
  // client must keep its stored token instead of signing the user out.
  private recoveryEnabled(): boolean {
    return this.config.get<string>('AUTH_REFRESH_RECOVERY_ENABLED') === 'true';
  }

  async refresh(dto: RefreshDto, ip: string, userAgent: string) {
    const sha = (v: string) =>
      crypto.createHash('sha256').update(v).digest('hex');
    const new_refresh_token = crypto.randomBytes(64).toString('hex');
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_TTL_DAYS);

    const rpc = await this.supabase.rpc('fn_rotate_refresh_token', {
      p_token_hash: sha(dto.refresh_token),
      p_new_token_hash: sha(new_refresh_token),
      p_new_expires_at: expiresAt.toISOString(),
      // Lost-response recovery stays OFF until AUTH-3 ships a client that can use it safely: with the flag
      // unset the request id is ignored (never stored), so the database can never recover a response.
      p_request_hash:
        dto.refresh_request_id && this.recoveryEnabled()
          ? sha(dto.refresh_request_id)
          : null,
      p_recovery_window_seconds: REFRESH_RECOVERY_WINDOW_SECONDS,
    });
    const data = rpc.data as RotateResult | null;
    const error = rpc.error;
    if (error || !data) {
      // never log tokens or request ids: code/message of the database error only
      this.logger.error(
        `refresh rotation failed: ${error?.code ?? 'no-data'} ${error?.message ?? ''}`,
      );
      throw new ServiceUnavailableException(
        'Authentication service temporarily unavailable',
      );
    }
    const r = data;

    const deny = async (
      message: string,
      code: string,
      action: string | null,
      note?: string,
    ): Promise<never> => {
      if (action && r.user_id) {
        await this.auditService.log({
          tenant_id: r.tenant_id ?? null,
          actor_id: r.user_id,
          actor_role: 'unknown',
          action,
          resource_type: 'auth',
          resource_id: r.session_id,
          after_data: { reason: code, session_id: r.session_id, note },
          ip_address: ip,
          device: userAgent,
        });
      }
      throw new UnauthorizedException({ message, code });
    };

    switch (r.status) {
      case 'rotated':
      case 'recovered':
        break;
      case 'invalid':
        return deny('Invalid refresh token', 'refresh_invalid', null);
      case 'expired':
        return deny('Refresh token expired', 'refresh_expired', null);
      case 'session_revoked':
        return deny(
          'Session revoked',
          'session_revoked',
          'auth.refresh_denied',
        );
      case 'superseded':
        return deny(
          'Refresh token superseded',
          'refresh_superseded',
          'auth.refresh_denied',
        );
      case 'user_inactive':
        return deny('User not found', 'user_inactive', 'auth.refresh_denied');
      case 'tenant_inactive':
        return deny(
          'Organization is inactive',
          'tenant_inactive',
          'auth.refresh_denied',
        );
      case 'reuse':
        return deny(
          'Token reuse detected. Session revoked.',
          'refresh_reuse',
          'auth.refresh_reuse',
          'A consumed refresh token was presented again; the session was revoked. Possible theft or a client that lost a response.',
        );
      default:
        throw new ServiceUnavailableException(
          'Authentication service temporarily unavailable',
        );
    }

    const user = r.user;
    let business_type: string | null;
    let activity: string | null;
    let roleNames: string[];
    try {
      ({ business_type, activity } = await this.getTenantBusinessType(
        user.tenant_id,
      ));
      roleNames = await this.getUserRoleNames(user.id);
    } catch (e) {
      // The rotation is already committed. A client that sent refresh_request_id can recover the
      // response by retrying; one that did not must sign in again.
      this.logger.error(
        `refresh post-rotation read failed: ${e instanceof Error ? e.message : 'unknown'}`,
      );
      throw new ServiceUnavailableException(
        'Authentication service temporarily unavailable',
      );
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      roles: roleNames.length > 0 ? roleNames : [user.role],
      tenant_id: user.tenant_id,
      session_id: r.session_id,
      business_type,
      activity,
      branch_id: user.branch_id,
    };
    const access_token = this.jwtService.sign(payload);

    if (r.status === 'recovered') {
      await this.auditService.log({
        tenant_id: r.tenant_id ?? null,
        actor_id: user.id,
        actor_role: user.role,
        action: 'auth.refresh_recovered',
        resource_type: 'auth',
        resource_id: r.session_id,
        after_data: {
          session_id: r.session_id,
          recovery_count: r.recovery_count ?? null,
        },
        ip_address: ip,
        device: userAgent,
      });
    }

    const realtime_token = await this.mintRealtimeToken(user.tenant_id);
    return { access_token, refresh_token: new_refresh_token, realtime_token };
  }

  async logout(
    userId: string,
    sessionId: string,
    ip: string,
    userAgent: string,
    role: string,
    tenantId: string | null,
  ) {
    await this.revokeSessionRows([sessionId]);

    await this.auditService.log({
      tenant_id: tenantId,
      actor_id: userId,
      actor_role: role,
      action: 'auth.logout',
      resource_type: 'auth',
      resource_id: userId,
      ip_address: ip,
      device: userAgent,
    });

    return { message: 'Logged out successfully' };
  }

  async me(userId: string) {
    const { data: user, error } = await this.supabase
      .from('users')
      .select<
        string,
        MeUserRow
      >('id, name, email, role, tenant_id, is_active, created_at, branch_id')
      .eq('id', userId)
      .is('deleted_at', null)
      .single();

    if (error || !user) {
      throw new UnauthorizedException('User not found');
    }

    const [basePermissions, features, { business_type, activity }] =
      await Promise.all([
        this.getUserPermissions(user.role),
        this.getTenantFeatures(user.tenant_id),
        this.getTenantBusinessType(user.tenant_id),
      ]);
    const permissions = await this.resolveMePermissions(user, basePermissions);

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenant_id: user.tenant_id,
      branch_id: user.branch_id,
      is_active: user.is_active,
      created_at: user.created_at,
      business_type,
      activity,
      permissions,
      features,
    };
  }

  // The set the guard enforces right now (getEnforcedKeysForUser: legacy primary
  // role by default, hybrid when ENFORCE_HYBRID_PERMISSIONS=true, DENY applied)
  // is the single source of truth. It is NOT unioned
  // with the base-role keys: that would re-add a key removed by a DENY. Only if
  // the lookup fails does /auth/me answer with the plain base-role keys rather
  // than failing the whole call.
  private async resolveMePermissions(
    user: { id: string; role: string; tenant_id: string | null },
    base: string[],
  ): Promise<string[]> {
    try {
      return await this.permissionsService.getEnforcedKeysForUser(
        user.id,
        user.tenant_id,
        user.role,
      );
    } catch {
      return base;
    }
  }

  async revokeSession(
    dto: RevokeSessionDto,
    actorId: string,
    actorRole: string,
    tenantId: string | null,
    ip: string,
    userAgent: string,
  ) {
    let sessionQuery = this.supabase
      .from('device_sessions')
      .select('id, user_id')
      .eq('id', dto.session_id);

    // Superadmin can revoke any session cross-tenant; regular users are scoped to their tenant
    if (actorRole !== 'superadmin' && tenantId) {
      sessionQuery = sessionQuery.eq('tenant_id', tenantId);
    }

    const { data: session } = await sessionQuery.single();

    if (!session) {
      throw new UnauthorizedException('Session not found');
    }

    if (actorRole !== 'superadmin' && session.user_id !== actorId) {
      throw new ForbiddenException('Cannot revoke another user session');
    }

    await this.revokeSessionRows([dto.session_id]);

    await this.auditService.log({
      tenant_id: tenantId,
      actor_id: actorId,
      actor_role: actorRole,
      action: 'auth.revoke',
      resource_type: 'device_session',
      resource_id: dto.session_id,
      ip_address: ip,
      device: userAgent,
    });

    return { message: 'Session revoked' };
  }

  // Used when an employee is disabled/deleted (see UsersService) — revokes every
  // active session for that user in one go, tenant-scoped, same mechanics as
  // revokeSession above (mark device_sessions revoked + refresh_tokens used) so a
  // disabled employee's existing tokens stop working on their next refresh.
  async revokeAllSessionsForUser(userId: string, tenantId: string) {
    const { data: sessions, error } = await this.supabase
      .from('device_sessions')
      .select<string, IdRow>('id')
      .eq('user_id', userId)
      .eq('tenant_id', tenantId)
      .eq('is_revoked', false);
    if (error) {
      this.logger.error(
        `revokeAllSessionsForUser lookup failed: ${error.code}`,
      );
      throw new ServiceUnavailableException('Could not revoke the sessions');
    }

    await this.revokeSessionRows((sessions ?? []).map((x) => x.id));
  }

  // AUTH-1: device_sessions.is_revoked is THE security authority (fn_rotate_refresh_token checks it under
  // a row lock and never clears it). It is written FIRST and its failure is surfaced, never swallowed.
  // Marking the session's still-unused refresh tokens afterwards is hygiene only: it touches unused rows
  // only (never the rows a rotation is working on) and its failure is logged, not fatal.
  private async revokeSessionRows(sessionIds: string[]): Promise<void> {
    if (sessionIds.length === 0) return;

    const { error } = await this.supabase
      .from('device_sessions')
      .update({ is_revoked: true })
      .in('id', sessionIds);
    if (error) {
      this.logger.error(
        `session revoke failed: ${error.code ?? ''} ${error.message}`,
      );
      throw new ServiceUnavailableException('Could not revoke the session');
    }

    const { error: tokenError } = await this.supabase
      .from('refresh_tokens')
      .update({ is_used: true })
      .in('session_id', sessionIds)
      .eq('is_used', false);
    if (tokenError) {
      this.logger.warn(
        `refresh token cleanup after revoke failed: ${tokenError.code ?? ''}`,
      );
    }
  }

  async getSessions(userId: string) {
    const { data: sessions, error } = await this.supabase
      .from('device_sessions')
      .select<
        string,
        DeviceSessionWithJoinsRow
      >('id, device_name, device_type, ip_address, last_active_at, is_revoked, created_at, user_id, tenant_id, user:users!device_sessions_user_id_fkey(name, email), tenant:tenants!device_sessions_tenant_id_fkey(name)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (sessions ?? []).map((s) => ({
      id: s.id,
      device_name: s.device_name,
      device_type: s.device_type,
      ip_address: s.ip_address,
      last_active_at: s.last_active_at,
      is_revoked: s.is_revoked,
      created_at: s.created_at,
      user_id: s.user_id,
      tenant_id: s.tenant_id,
      user_name: s.user?.name ?? null,
      user_email: s.user?.email ?? null,
      tenant_name: s.tenant?.name ?? null,
    }));
  }
}
