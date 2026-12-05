import {
  Body,
  Controller,
  Get,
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
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { TenantGuard } from '../../core/tenant/tenant.guard';
import { PermissionGuard } from '../../core/permissions/permission.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { GetTenant } from '../../core/tenant/get-tenant.decorator';
import { TenantContext } from '../../core/tenant/tenant-context';
import { JwtPayload } from '../../shared/types/jwt-payload.type';
import { BookingService } from './booking.service';
import {
  AddWaitlistDto,
  AssignWaitlistDto,
  BookingSettingsDto,
  CheckInDto,
  CreateBookingReservationDto,
  EditBookingReservationDto,
  EndSessionDto,
  ReorderWaitlistDto,
  StartSessionDto,
} from './dto/booking.dto';

const userOf = (req: Request) => req.user as JwtPayload;

@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
@Controller('booking')
export class BookingController {
  constructor(private readonly service: BookingService) {}

  @Get('board')
  @RequirePermission('booking.view')
  board(
    @GetTenant() t: TenantContext,
    @Query('branch_id') branchId?: string,
    @Query('updated_since') since?: string,
  ) {
    return this.service.board(t, branchId, since);
  }

  // sessions
  @Post('sessions')
  @RequirePermission('booking.operate')
  startSession(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: StartSessionDto,
  ) {
    return this.service.startSession(t, userOf(r), dto);
  }

  @Post('sessions/:id/end')
  @RequirePermission('booking.operate')
  endSession(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EndSessionDto,
  ) {
    return this.service.endSession(t, userOf(r), id, !!dto?.force);
  }

  @Post('resources/:id/finish-cleaning')
  @RequirePermission('booking.operate')
  finishCleaning(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.finishCleaning(t, userOf(r), id);
  }

  // reservations
  @Post('reservations')
  @RequirePermission('booking.operate')
  createReservation(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: CreateBookingReservationDto,
  ) {
    return this.service.createReservation(t, userOf(r), dto);
  }

  @Patch('reservations/:id')
  @RequirePermission('booking.operate')
  editReservation(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditBookingReservationDto,
  ) {
    return this.service.editReservation(t, userOf(r), id, dto);
  }

  @Post('reservations/:id/cancel')
  @RequirePermission('booking.cancel')
  cancelReservation(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.cancelReservation(t, userOf(r), id);
  }

  @Post('reservations/:id/no-show')
  @RequirePermission('booking.operate')
  noShow(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.markNoShow(t, userOf(r), id);
  }

  @Post('reservations/:id/check-in')
  @RequirePermission('booking.operate')
  checkIn(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInDto,
  ) {
    return this.service.checkIn(t, userOf(r), id, dto);
  }

  // waitlist
  @Post('waitlist')
  @RequirePermission('booking.operate')
  addWaitlist(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: AddWaitlistDto,
  ) {
    return this.service.addWaitlist(t, userOf(r), dto);
  }

  @Post('waitlist/:id/call')
  @RequirePermission('booking.operate')
  callWaitlist(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.callWaitlist(t, userOf(r), id);
  }

  @Post('waitlist/:id/assign')
  @RequirePermission('booking.operate')
  assignWaitlist(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignWaitlistDto,
  ) {
    return this.service.assignWaitlist(t, userOf(r), id, dto);
  }

  @Post('waitlist/:id/cancel')
  @RequirePermission('booking.cancel')
  cancelWaitlist(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.cancelWaitlist(t, userOf(r), id);
  }

  @Post('waitlist/:id/reorder')
  @RequirePermission('booking.reorder')
  reorderWaitlist(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderWaitlistDto,
  ) {
    return this.service.reorderWaitlist(t, userOf(r), id, dto?.before_id);
  }

  // settings
  @Get('settings')
  @RequirePermission('booking.view')
  getSettings(
    @GetTenant() t: TenantContext,
    @Query('branch_id') branchId?: string,
  ) {
    return this.service.getSettings(t, branchId);
  }

  @Put('settings')
  @RequirePermission('booking.view') // tenant vs branch rights are decided in the service
  putSettings(
    @GetTenant() t: TenantContext,
    @Req() r: Request,
    @Body() dto: BookingSettingsDto,
  ) {
    return this.service.putSettings(t, userOf(r), dto);
  }

  // rollout (superadmin)
  @Post('admin/:tenantId/:op')
  @RequirePermission('booking.view')
  admin(
    @Req() r: Request,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('op') op: string,
  ) {
    if (!['activate', 'rollback', 'reconcile', 'health'].includes(op))
      return { error: 'unknown op' };
    return this.service.adminOp(
      userOf(r),
      op as 'activate' | 'rollback' | 'reconcile' | 'health',
      tenantId,
    );
  }
}
