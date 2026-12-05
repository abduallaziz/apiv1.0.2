import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export const MANUAL_ASSIGN_ROLE_VALUES = ['cashier', 'manager', 'owner', 'supervisor'] as const;

/** PATCH /wash-queue/settings: every field optional. */
export class UpdateQueueSettingsDto {
  @IsOptional() @IsBoolean() queue_enabled?: boolean;
  @IsOptional() @IsBoolean() manual_assign_enabled?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(8) @IsIn(MANUAL_ASSIGN_ROLE_VALUES, { each: true })
  manual_assign_roles?: string[];
  @IsOptional() @IsBoolean() auto_assign_enabled?: boolean;
  @IsOptional() @IsBoolean() auto_assign_present_only?: boolean;
  @IsOptional() @IsBoolean() auto_assign_least_load?: boolean;
  @IsOptional() @IsBoolean() work_screen_enabled?: boolean;
  @IsOptional() @IsBoolean() worker_required_before_start?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(20) max_open_per_worker?: number;
  @IsOptional() @IsBoolean() tracking_enabled?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(72) tracking_expiry_hours?: number;
}

export class StageDto {
  @Matches(/^[a-z][a-z0-9_]{1,30}$/) key: string;
  @IsString() @Length(1, 60) label_ar: string;
  @IsString() @Length(1, 60) label_en: string;
  @IsInt() @Min(0) @Max(1000) sort_order: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

/** PUT /wash-queue/stages: the whole ordered list of work stages. */
export class ReplaceStagesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => StageDto)
  stages: StageDto[];
}

export class CreateStationDto {
  @IsUUID() branch_id: string;
  @IsString() @Length(1, 60) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @Matches(/^[a-z][a-z0-9_]{1,30}$/, { each: true }) stage_keys: string[];
}

export class UpdateStationDto {
  @IsOptional() @IsString() @Length(1, 60) name?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @Matches(/^[a-z][a-z0-9_]{1,30}$/, { each: true }) stage_keys?: string[];
  @IsOptional() @IsBoolean() is_active?: boolean;
}

/** The worker who claims / finishes on a station device (the device account may be shared). */
export class StationActionDto {
  @IsUUID() worker_id: string;
}

export class FinishStageDto {
  @IsOptional() @IsUUID() worker_id?: string;
}

export class AutoAssignDto {
  @IsUUID() branch_id: string;
}

export class PushSubscriptionDto {
  @IsString() @Length(10, 1000) endpoint: string;
  @IsString() @Length(10, 200) p256dh: string;
  @IsString() @Length(10, 100) auth: string;
}
