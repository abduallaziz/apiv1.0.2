import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC_KEY } from '../../shared/decorators/public.decorator';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { SessionRevocationService } from './session-revocation.service';
import * as jwt from 'jsonwebtoken';

@Injectable()
export class JwtAuthGuard {
  private readonly jwtSecret: string;

  constructor(
    private reflector: Reflector,
    private configService: ConfigService,
    private revocation: SessionRevocationService,
  ) {
    this.jwtSecret = this.configService.getOrThrow<string>('JWT_SECRET');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Invalid or missing token');
    }

    const token = authHeader.split(' ')[1];

    let payload: JwtPayload;
    try {
      payload = jwt.verify(token, this.jwtSecret) as JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid or missing token');
    }

    // Closes the JWT window for EVERY authenticated route at ~zero cost: when the
    // API disables / deletes a user it flags the id in Redis, and this is one
    // Redis GET per request (no database). Routes with @RequirePermission also
    // get the exact database check in PermissionGuard.
    if (await this.revocation.isRevoked(payload.sub)) {
      throw new UnauthorizedException('Invalid or missing token');
    }

    request.user = payload;
    return true;
  }
}
