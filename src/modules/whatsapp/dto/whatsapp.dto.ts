import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const KEY = /^[A-Za-z0-9:_-]{8,120}$/;

export class CreatePurchaseDto {
  @IsUUID() package_id: string;
  @IsOptional() @IsUUID() branch_id?: string;
  @Matches(KEY) idempotency_key: string;
}

export class MockPayDto {
  @IsBoolean() success: boolean;
}

export class RefundRequestDto {
  @IsInt() @Min(1) amount_mr: number;
  @Matches(KEY) idempotency_key: string;
}

export class ThresholdDto {
  @IsOptional() @IsInt() @Min(0) low_balance_threshold_mr?: number | null;
}

export class UsageQueryDto {
  @IsISO8601() from: string;
  @IsISO8601() to: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

// ── admin ────────────────────────────────────────────────────────────────
export class PlatformPatchDto {
  @IsObject() patch: Record<string, unknown>;
  @IsString() @MinLength(3) @MaxLength(500) reason: string;
  @IsOptional() @IsString() @MaxLength(200) reference?: string;
}

export class RateCreateDto {
  @Matches(/^[A-Z]{2}$/) country_code: string;
  @IsIn(['UTILITY', 'AUTHENTICATION', 'MARKETING', 'SERVICE'])
  meta_category: string;
  @IsNumber({ maxDecimalPlaces: 6 }) @Min(0) meta_cost: number;
  @Matches(/^[A-Z]{3}$/) cost_currency: string;
  @IsNumber({ maxDecimalPlaces: 8 }) @Min(0.00000001) fx_rate: number;
  /** integer milli-riyal: fractions are refused (no rounding on customer money) */
  @IsInt() @Min(1) sell_price_mr: number;
  @IsOptional() @IsISO8601() effective_from?: string;
  @IsString() @MinLength(3) reason: string;
  @IsOptional() @IsString() override_reason?: string;
}

export class PackageUpsertDto {
  @IsOptional() @IsString() @MaxLength(40) code?: string;
  @IsOptional() @IsString() @MaxLength(80) name_ar?: string;
  @IsOptional() @IsString() @MaxLength(80) name_en?: string;
  @IsOptional() @IsInt() @Min(1) price_mr?: number;
  @IsOptional() @IsInt() @Min(1) credit_mr?: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsInt() sort_order?: number;
  @IsString() @MinLength(3) reason: string;
}

export class TaxPolicyDto {
  @IsBoolean() vat_registered: boolean;
  @IsOptional() @IsString() vat_number?: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) vat_rate: number;
  @IsIn(['none', 'simplified', 'standard']) invoice_mode: string;
  @IsString() @MinLength(3) reason: string;
}

export class AdjustDto {
  @IsIn(['credit', 'debit']) direction: 'credit' | 'debit';
  @IsInt() @Min(1) amount_mr: number;
  @IsString() @MinLength(3) reason: string;
  @IsString() @MinLength(1) reference: string;
  @Matches(KEY) idempotency_key: string;
}

export class ReviewNoteDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class AllocationResultDto {
  @IsBoolean() success: boolean;
  @IsOptional() @IsInt() @Min(0) confirmed_gateway_mr?: number;
  @IsOptional() @IsString() gateway_ref?: string;
  @IsOptional() @IsInt() @Min(0) fee_mr?: number;
  @IsOptional() @IsString() error?: string;
}

export class IncidentResolveDto {
  @IsString() @MinLength(10) root_cause: string;
  @IsString() @MinLength(1) reference: string;
  @IsObject() target: {
    available_mr: number;
    reserved_mr: number;
    refund_pending_mr: number;
    consumed_mr: number;
  };
}
