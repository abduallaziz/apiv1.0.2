import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { EmailLoginThrottleGuard } from '../../core/security/email-login-throttle.guard';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RevokeSessionDto } from './dto/revoke-session.dto';
import { RefreshDto } from './dto/refresh.dto';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { JwtPayload } from '../../shared/types/jwt-payload.type';

const REFRESH_COOKIE = 'sefay_refresh';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const COOKIE_OPTIONS: {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'none' | 'lax';
  maxAge: number;
  path: string;
} = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  // SameSite=None requires Secure, which browsers reject over plain HTTP.
  // Cross-site (Vercel <-> Railway) needs 'none' in prod; same-origin localhost uses 'lax'.
  sameSite: IS_PRODUCTION ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: '/',
};

// G1 (owner approved 2026-11-09): the native Android app cannot use the
// httpOnly cookie, so a client that announces itself with the header
// "X-Sefay-Client: android" gets the refresh token in the response BODY (to be
// kept in the Android Keystore) and sends it back in the refresh body. Web
// clients are untouched: cookie only, never a token in the body.
const NATIVE_CLIENT_HEADER = 'x-sefay-client';
const isNativeClient = (req: Request): boolean =>
  String(req.headers[NATIVE_CLIENT_HEADER] ?? '').toLowerCase() === 'android';

@Controller('auth')
// IP-scoped ceiling: generous enough for several real cashiers logging in
// from the same shop network within the same minute (see
// EmailLoginThrottleGuard for the actual brute-force protection, which is
// scoped per-email, not per-IP).
@Throttle({ auth: { limit: 30, ttl: 60000 } })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(EmailLoginThrottleGuard)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = (req.headers['x-forwarded-for'] as string) || req.ip || '';
    const userAgent = req.headers['user-agent'] || '';
    const result = await this.authService.login(dto, ip, userAgent);

    const native = isNativeClient(req);
    if (!native)
      res.cookie(REFRESH_COOKIE, result.refresh_token, COOKIE_OPTIONS);

    return {
      access_token: result.access_token,
      realtime_token: result.realtime_token,
      user: result.user,
      ...(native ? { refresh_token: result.refresh_token } : {}),
    };
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(EmailLoginThrottleGuard)
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = (req.headers['x-forwarded-for'] as string) || req.ip || '';
    const userAgent = req.headers['user-agent'] || '';
    const result = await this.authService.register(dto, ip, userAgent);

    res.cookie(REFRESH_COOKIE, result.refresh_token, COOKIE_OPTIONS);

    return {
      access_token: result.access_token,
      realtime_token: result.realtime_token,
      user: result.user,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle({ auth: true })
  @Throttle({ session: { limit: 60, ttl: 60000 } })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body?: Partial<RefreshDto>,
  ) {
    const ip = (req.headers['x-forwarded-for'] as string) || req.ip || '';
    const userAgent = req.headers['user-agent'] || '';
    const native = isNativeClient(req);
    // native clients send the token in the body; browsers only via the cookie
    const refreshToken = native
      ? body?.refresh_token
      : (req.cookies?.[REFRESH_COOKIE] as string | undefined);

    if (!refreshToken) {
      res.status(401).json({ message: 'No refresh token' });
      return;
    }

    // optional: lets the server recover a refresh response that was lost on the way (AUTH-1)
    const requestId = body?.refresh_request_id;
    if (
      requestId !== undefined &&
      !/^[A-Za-z0-9_-]{16,128}$/.test(String(requestId))
    ) {
      res.status(400).json({ message: 'Invalid refresh_request_id' });
      return;
    }

    const result = await this.authService.refresh(
      { refresh_token: refreshToken, refresh_request_id: requestId },
      ip,
      userAgent,
    );

    if (!native)
      res.cookie(REFRESH_COOKIE, result.refresh_token, COOKIE_OPTIONS);

    return {
      access_token: result.access_token,
      realtime_token: result.realtime_token,
      ...(native ? { refresh_token: result.refresh_token } : {}),
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle({ auth: true })
  @Throttle({ session: { limit: 60, ttl: 60000 } })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = req.user as JwtPayload;
    const ip = (req.headers['x-forwarded-for'] as string) || req.ip || '';
    const ua = req.headers['user-agent'] || '';

    res.clearCookie(REFRESH_COOKIE, { path: '/' });

    return this.authService.logout(
      user.sub,
      user.session_id,
      ip,
      ua,
      user.role,
      user.tenant_id,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: Request) {
    const user = req.user as JwtPayload;
    return this.authService.me(user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  getSessions(@Req() req: Request) {
    const user = req.user as JwtPayload;
    return this.authService.getSessions(user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Post('revoke-session')
  @HttpCode(HttpStatus.OK)
  revokeSession(@Body() dto: RevokeSessionDto, @Req() req: Request) {
    const user = req.user as JwtPayload;
    const ip = (req.headers['x-forwarded-for'] as string) || req.ip || '';
    const ua = req.headers['user-agent'] || '';
    return this.authService.revokeSession(
      dto,
      user.sub,
      user.role,
      user.tenant_id,
      ip,
      ua,
    );
  }
}
