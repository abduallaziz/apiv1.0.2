import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../../../core/auth/jwt-auth.guard';
import { TenantGuard } from '../../../core/tenant/tenant.guard';
import { PermissionGuard } from '../../../core/permissions/permission.guard';
import { RequirePermission } from '../../../core/permissions/require-permission.decorator';
import { GetTenant } from '../../../core/tenant/get-tenant.decorator';
import { TenantContext } from '../../../core/tenant/tenant-context';
import { JwtPayload } from '../../../shared/types/jwt-payload.type';
import { MessagingService } from './messaging.service';

const userOf = (req: Request) => req.user as JwtPayload;

export class ConsentDto {
  @IsString() @MaxLength(30) phone: string;
  @IsBoolean() granted: boolean;
  @IsIn(['booking_form', 'waitlist_form', 'wash_checkin', 'pos', 'staff_entry'])
  source: string;
}
export class EnabledDto {
  @IsBoolean() enabled: boolean;
}
export class FakeConnectDto {
  @IsString() @MaxLength(30) display_phone: string;
  @IsString() @MinLength(2) @MaxLength(120) name: string;
}
export class MessagesQueryDto {
  @IsOptional() @IsUUID() branch_id?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) limit?: number;
}
export class AdminAccountDto {
  @IsObject() patch: Record<string, unknown>;
  @IsString() @MinLength(3) reason: string;
}
export class FakeWebhookDto {
  @Matches(/^[A-Za-z0-9:._-]{4,200}$/) event_key: string;
  @IsObject() payload: Record<string, unknown>;
}

/** Tenant WhatsApp messaging API (phase C contracts for the phase D screens). */
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
@Controller('whatsapp')
export class MessagingController {
  constructor(private readonly service: MessagingService) {}

  @Get('account')
  @RequirePermission('whatsapp.view')
  account(@GetTenant() t: TenantContext) {
    return this.service.account(t);
  }

  @Patch('account/enabled')
  @RequirePermission('whatsapp.manage')
  setEnabled(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: EnabledDto,
  ) {
    return this.service.setEnabled(t, userOf(r), dto.enabled);
  }

  /** dev/test only — links a FAKE account; the real Meta Embedded Signup is phase E */
  @Post('account/fake-connect')
  @RequirePermission('whatsapp.manage')
  fakeConnect(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: FakeConnectDto,
  ) {
    return this.service.connectFake(t, userOf(r), dto.display_phone, dto.name);
  }

  @Get('events')
  @RequirePermission('whatsapp.view')
  events(@GetTenant() t: TenantContext) {
    return this.service.events(t);
  }

  @Put('events/:key')
  @RequirePermission('whatsapp.manage')
  setEvent(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('key') key: string,
    @Body() dto: EnabledDto,
  ) {
    return this.service.setEvent(t, userOf(r), key, dto.enabled);
  }

  @Post('consents')
  @RequirePermission('whatsapp.consent.capture')
  setConsent(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: ConsentDto,
  ) {
    return this.service.setConsent(
      t,
      userOf(r),
      dto.phone,
      dto.granted,
      dto.source,
    );
  }

  @Get('consents/:phone')
  @RequirePermission('whatsapp.consent.capture')
  consent(@GetTenant() t: TenantContext, @Param('phone') phone: string) {
    return this.service.consent(t, phone);
  }

  @Get('messages')
  @RequirePermission('whatsapp.view.branch')
  messages(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Query() q: MessagesQueryDto,
  ) {
    return this.service.messages(t, userOf(r), q);
  }
}

@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission('platform.whatsapp.manage')
@Controller('whatsapp/admin/messaging')
export class MessagingAdminController {
  constructor(private readonly service: MessagingService) {}

  @Patch('accounts/:tenantId')
  account(
    @Req() r: Request,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: AdminAccountDto,
  ) {
    return this.service.adminAccountUpdate(
      userOf(r),
      tenantId,
      dto.patch,
      dto.reason,
    );
  }

  @Post('reconcile')
  reconcile(@Req() r: Request) {
    return this.service.adminReconcile(userOf(r));
  }
}

/** Fake provider callbacks (dev/test only; shared secret). The real Meta webhook (signature) is phase E. */
@Controller('whatsapp/webhooks')
export class WaWebhookController {
  constructor(private readonly service: MessagingService) {}

  @Post('fake')
  fake(
    @Headers('x-fake-webhook-secret') secret: string | undefined,
    @Body() dto: FakeWebhookDto,
  ) {
    return this.service.fakeWebhook(secret, dto.event_key, dto.payload);
  }
}
