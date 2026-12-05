import {
  Body,
  Controller,
  Delete,
  Get,
  Put,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { WashQueueService, Actor } from './wash-queue.service';
import { CreateWashJobDto } from './dto/create-wash-job.dto';
import { ChangeWashStatusDto } from './dto/change-status.dto';
import { AssignWashWorkerDto } from './dto/assign-worker.dto';
import { WashBoardQueryDto } from './dto/board-query.dto';
import { TrackingService } from './tracking.service';
import {
  AutoAssignDto,
  CreateStationDto,
  FinishStageDto,
  ReplaceStagesDto,
  StationActionDto,
  UpdateQueueSettingsDto,
  UpdateStationDto,
} from './dto/queue-v2.dto';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { TenantGuard } from '../../core/tenant/tenant.guard';
import { PermissionGuard } from '../../core/permissions/permission.guard';
import { RequirePermission } from '../../core/permissions/require-permission.decorator';
import { GetTenant } from '../../core/tenant/get-tenant.decorator';
import { TenantContext } from '../../core/tenant/tenant-context';

function actorOf(req: Request): Actor {
  const user = req.user as { sub: string; role: string };
  return {
    id: user.sub,
    role: user.role,
    ip: (req.headers['x-forwarded-for'] as string) ?? req.ip ?? '',
    device: req.headers['user-agent'] ?? '',
  };
}

// No queue.* permission exists: the queue reuses the invoice permissions
// (whoever may view / create invoices may see / operate the wash board).
// Re-wash (ready -> washing) additionally requires owner/manager - checked in
// the service by role.
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
@Controller('wash-queue')
export class WashQueueController {
  constructor(
    private readonly service: WashQueueService,
    private readonly tracking: TrackingService,
  ) {}

  @Get('board')
  @RequirePermission('invoice.view')
  board(@Query() q: WashBoardQueryDto, @GetTenant() tenant: TenantContext) {
    return this.service.board(tenant, q.branch_id, q.date);
  }

  // ---- v2: settings, stages, stations, claim / finish, auto-assign, tracking link ----
  // (static routes first: they must not be swallowed by ':id')

  @Get('settings')
  @RequirePermission('invoice.view')
  settings(@GetTenant() tenant: TenantContext) {
    return this.service.getSettings(tenant);
  }

  @Patch('settings')
  @RequirePermission('invoice.create')
  updateSettings(@Body() dto: UpdateQueueSettingsDto, @GetTenant() tenant: TenantContext, @Req() req: Request) {
    return this.service.updateSettings(tenant, dto, actorOf(req));
  }

  @Put('stages')
  @RequirePermission('invoice.create')
  replaceStages(@Body() dto: ReplaceStagesDto, @GetTenant() tenant: TenantContext, @Req() req: Request) {
    return this.service.replaceStages(tenant, dto, actorOf(req));
  }

  @Get('stations')
  @RequirePermission('invoice.view')
  stations(@Query('branch_id') branchId: string | undefined, @GetTenant() tenant: TenantContext) {
    return this.service.listStations(tenant, branchId);
  }

  @Post('stations')
  @RequirePermission('invoice.create')
  createStation(@Body() dto: CreateStationDto, @GetTenant() tenant: TenantContext, @Req() req: Request) {
    return this.service.createStation(tenant, dto, actorOf(req));
  }

  @Patch('stations/:stationId')
  @RequirePermission('invoice.create')
  updateStation(
    @Param('stationId', ParseUUIDPipe) stationId: string,
    @Body() dto: UpdateStationDto,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.updateStation(tenant, stationId, dto, actorOf(req));
  }

  @Delete('stations/:stationId')
  @RequirePermission('invoice.create')
  deleteStation(@Param('stationId', ParseUUIDPipe) stationId: string, @GetTenant() tenant: TenantContext, @Req() req: Request) {
    return this.service.deleteStation(tenant, stationId, actorOf(req));
  }

  @Get('station/:stationId')
  @RequirePermission('invoice.view')
  stationBoard(@Param('stationId', ParseUUIDPipe) stationId: string, @GetTenant() tenant: TenantContext) {
    return this.service.stationBoard(tenant, stationId);
  }

  @Post('auto-assign')
  @RequirePermission('invoice.create')
  autoAssign(@Body() dto: AutoAssignDto, @GetTenant() tenant: TenantContext, @Req() req: Request) {
    return this.service.autoAssignBranch(tenant, dto.branch_id, actorOf(req));
  }

  @Post(':id/claim')
  @RequirePermission('invoice.create')
  claim(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StationActionDto,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.claim(tenant, id, dto.worker_id, actorOf(req));
  }

  @Post(':id/finish-stage')
  @RequirePermission('invoice.create')
  finishStage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinishStageDto,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.finishStage(tenant, id, dto.worker_id, actorOf(req));
  }

  @Post(':id/tracking')
  @RequirePermission('invoice.create')
  issueTracking(@Param('id', ParseUUIDPipe) id: string, @GetTenant() tenant: TenantContext) {
    return this.tracking.issue(tenant, id);
  }

  @Get(':id')
  @RequirePermission('invoice.view')
  getOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetTenant() tenant: TenantContext,
  ) {
    return this.service.getOne(tenant, id);
  }

  @Post()
  @RequirePermission('invoice.create')
  create(
    @Body() dto: CreateWashJobDto,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.create(tenant, dto, actorOf(req));
  }

  @Patch(':id/status')
  @RequirePermission('invoice.create')
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeWashStatusDto,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.changeStatus(tenant, id, dto, actorOf(req));
  }

  @Patch(':id/order')
  @RequirePermission('invoice.create')
  linkOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('order_id', ParseUUIDPipe) orderId: string,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.linkOrder(tenant, id, orderId, actorOf(req));
  }

  @Patch(':id/worker')
  @RequirePermission('invoice.create')
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignWashWorkerDto,
    @GetTenant() tenant: TenantContext,
    @Req() req: Request,
  ) {
    return this.service.assign(tenant, id, dto.worker_id ?? null, actorOf(req));
  }
}
