import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const ACTIVITIES = [
  'restaurant',
  'cafe',
  'car_wash',
  'workshop',
  'services',
] as const;

export class StartSessionDto {
  @IsUUID() branch_id: string;
  @IsIn(ACTIVITIES) activity_code: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  resource_ids: string[];
  @IsOptional() @IsInt() @Min(1) @Max(500) party_size?: number;
  @IsOptional() @IsBoolean() open_order?: boolean;
  @IsOptional() @IsString() @MaxLength(100) request_key?: string;
}

export class EndSessionDto {
  @IsOptional() @IsBoolean() force?: boolean;
}

export class CreateBookingReservationDto {
  @IsUUID() branch_id: string;
  @IsIn(ACTIVITIES) activity_code: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  resource_ids: string[];
  @IsString() @MaxLength(120) customer_name: string;
  @IsOptional() @IsString() @MaxLength(30) customer_phone?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) party_size?: number;
  @IsISO8601() start_at: string;
  @IsOptional() @IsISO8601() end_at?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsString() @MaxLength(100) request_key?: string;
}

export class EditBookingReservationDto {
  @IsOptional() @IsInt() version?: number;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  resource_ids?: string[];
  @IsOptional() @IsString() @MaxLength(120) customer_name?: string;
  @IsOptional() @IsString() @MaxLength(30) customer_phone?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) party_size?: number;
  @IsOptional() @IsISO8601() start_at?: string;
  @IsOptional() @IsISO8601() end_at?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class CheckInDto {
  @IsOptional() @IsBoolean() accept_late?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  resource_ids?: string[];
  @IsOptional() @IsBoolean() open_order?: boolean;
}

export class AddWaitlistDto {
  @IsUUID() branch_id: string;
  @IsIn(ACTIVITIES) activity_code: string;
  @IsString() @MaxLength(120) customer_name: string;
  @IsOptional() @IsString() @MaxLength(30) customer_phone?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) party_size?: number;
  @IsOptional() @IsString() @MaxLength(40) preferred_kind?: string;
  @IsOptional() @IsInt() @Min(0) @Max(600) quoted_wait_minutes?: number;
  @IsOptional() @IsString() @MaxLength(100) request_key?: string;
}

export class AssignWaitlistDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  resource_ids: string[];
  @IsOptional() @IsBoolean() accept_late?: boolean;
  @IsOptional() @IsBoolean() open_order?: boolean;
}

export class ReorderWaitlistDto {
  @IsOptional() @IsUUID() before_id?: string;
}

export class BookingSettingsDto {
  @IsOptional() @IsUUID() branch_id?: string;
  @IsOptional() @IsInt() @Min(1) @Max(240) no_show_minutes?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(120) call_response_minutes?:
    | number
    | null;
  @IsOptional() @IsInt() @Min(0) @Max(120) cleaning_minutes?: number | null;
  @IsOptional() @IsInt() @Min(5) @Max(720) reservation_minutes?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(60) hold_minutes?: number | null;
}
