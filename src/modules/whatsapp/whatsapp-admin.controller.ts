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
import { PermissionGuard } from '../../core/permissions/permission.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { WhatsAppBillingService } from './whatsapp-billing.service';
import {
  AdjustDto,
  AllocationResultDto,
  IncidentResolveDto,
  PackageUpsertDto,
  PlatformPatchDto,
  RateCreateDto,
  ReviewNoteDto,
  TaxPolicyDto,
} from './dto/whatsapp.dto';

const userOf = (req: Request) => req.user as JwtPayload;

/** Sefay platform administration of WhatsApp money. Superadmin only (checked again in the service). */
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission('platform.whatsapp.manage')
@Controller('whatsapp/admin')
export class WhatsAppAdminController {
  constructor(private readonly service: WhatsAppBillingService) {}

  @Get('platform')
  platform(@Req() r: Request) {
    return this.service.platform(userOf(r));
  }

  @Patch('platform')
  updatePlatform(@Req() r: Request, @Body() dto: PlatformPatchDto) {
    return this.service.updatePlatform(userOf(r), dto);
  }

  @Get('rates')
  rates(@Req() r: Request) {
    return this.service.rates(userOf(r));
  }

  @Post('rates')
  createRate(@Req() r: Request, @Body() dto: RateCreateDto) {
    return this.service.createRate(userOf(r), dto);
  }

  @Post('packages')
  createPackage(@Req() r: Request, @Body() dto: PackageUpsertDto) {
    return this.service.upsertPackage(userOf(r), null, dto);
  }

  @Patch('packages/:id')
  updatePackage(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PackageUpsertDto,
  ) {
    return this.service.upsertPackage(userOf(r), id, dto);
  }

  @Post('tax-policies/test')
  taxPolicy(@Req() r: Request, @Body() dto: TaxPolicyDto) {
    return this.service.createTestTaxPolicy(userOf(r), dto);
  }

  @Post('wallets/:tenantId/adjust')
  adjust(
    @Req() r: Request,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: AdjustDto,
  ) {
    return this.service.adjust(userOf(r), tenantId, dto);
  }

  @Get('wallets/:tenantId/rebuild')
  rebuild(
    @Req() r: Request,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
  ) {
    return this.service.rebuild(userOf(r), tenantId);
  }

  @Post('verify')
  verify(@Req() r: Request) {
    return this.service.verifyAll(userOf(r));
  }

  @Get('incidents')
  incidents(@Req() r: Request, @Query('status') status?: string) {
    return this.service.incidents(userOf(r), status);
  }

  @Post('incidents/:id/resolve')
  resolve(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IncidentResolveDto,
  ) {
    return this.service.resolveIncident(userOf(r), id, dto);
  }

  @Get('reconciliation')
  reconciliation(@Req() r: Request, @Query('status') status?: string) {
    return this.service.reconciliation(userOf(r), status);
  }

  @Get('refunds')
  refunds(@Req() r: Request) {
    return this.service.refundsForReview(userOf(r));
  }

  @Post('refunds/:id/approve')
  approve(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewNoteDto,
  ) {
    return this.service.approveRefund(userOf(r), id, dto.note);
  }

  @Post('refunds/:id/reject')
  reject(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewNoteDto,
  ) {
    return this.service.rejectRefund(userOf(r), id, dto.note);
  }

  @Post('refund-allocations/:id/submit')
  submit(@Req() r: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.submitAllocation(userOf(r), id);
  }

  @Post('refund-allocations/:id/manual')
  manual(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewNoteDto,
  ) {
    return this.service.markAllocationManual(userOf(r), id, dto.note);
  }

  /** dev/test: mock gateway result; for manual_required it records the external transfer reference */
  @Post('refund-allocations/:id/result')
  result(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AllocationResultDto,
  ) {
    return this.service.allocationResult(userOf(r), id, dto);
  }
}
