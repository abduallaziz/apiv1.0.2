import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { TenantGuard } from '../../core/tenant/tenant.guard';
import { PermissionGuard } from '../../core/permissions/permission.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { GetTenant } from '../../core/tenant/get-tenant.decorator';
import { TenantContext } from '../../core/tenant/tenant-context';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { WhatsAppBillingService } from './whatsapp-billing.service';
import {
  CreatePurchaseDto,
  MockPayDto,
  RefundRequestDto,
  ThresholdDto,
  UsageQueryDto,
} from './dto/whatsapp.dto';

const userOf = (req: Request) => req.user as JwtPayload;

/** Tenant-facing WhatsApp billing API (phase B: wallet, packages, mock purchases, refunds, usage). */
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
@Controller('whatsapp')
export class WhatsAppController {
  constructor(private readonly service: WhatsAppBillingService) {}

  @Get('wallet')
  @RequirePermission('whatsapp.view')
  wallet(@GetTenant() t: TenantContext) {
    return this.service.wallet(t);
  }

  @Patch('wallet/threshold')
  @RequirePermission('whatsapp.manage')
  threshold(@GetTenant() t: TenantContext, @Body() dto: ThresholdDto) {
    return this.service.setThreshold(t, dto.low_balance_threshold_mr);
  }

  @Get('packages')
  @RequirePermission('whatsapp.view')
  packages() {
    return this.service.packages();
  }

  @Get('purchases')
  @RequirePermission('whatsapp.view')
  purchases(@GetTenant() t: TenantContext) {
    return this.service.purchases(t);
  }

  @Post('purchases')
  @RequirePermission('whatsapp.purchase')
  createPurchase(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: CreatePurchaseDto,
  ) {
    return this.service.createPurchase(t, userOf(r), dto);
  }

  /** dev/test only: simulates the payment gateway webhook for a mock purchase */
  @Post('purchases/:id/mock-pay')
  @RequirePermission('whatsapp.purchase')
  mockPay(
    @GetTenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MockPayDto,
  ) {
    return this.service.mockPay(t, id, dto.success);
  }

  @Get('refunds')
  @RequirePermission('whatsapp.view')
  refunds(@GetTenant() t: TenantContext) {
    return this.service.refunds(t);
  }

  @Post('refunds')
  @RequirePermission('whatsapp.purchase')
  requestRefund(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: RefundRequestDto,
  ) {
    return this.service.requestRefund(t, userOf(r), dto);
  }

  /** usage per branch; a branch-bound user only ever gets its own branch */
  @Get('usage')
  @RequirePermission('whatsapp.view.branch')
  usage(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Query() q: UsageQueryDto,
  ) {
    return this.service.usage(t, userOf(r), q);
  }
}
