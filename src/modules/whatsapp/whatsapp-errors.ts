import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

/** The SQL functions (349) raise 'WA_CODE: message'. Map the code to an HTTP status. */
const CONFLICT = [
  'WA_INVALID_TRANSITION',
  'WA_REFUND_OPEN_EXISTS',
  'WA_INTEGRITY_HOLD',
  'WA_INSUFFICIENT_BALANCE',
  'WA_INCIDENT_NOT_RESOLVED',
  'WA_ENVIRONMENT_MISMATCH',
];
const BAD_REQUEST = [
  'WA_VALIDATION',
  'WA_EVIDENCE_REQUIRED',
  'WA_PRICE_BELOW_MARGIN',
  'WA_RATE_RETROACTIVE',
  'WA_REFUND_EXCEEDS_AVAILABLE',
  'WA_REFUND_EXCEEDS_PAID',
  'WA_INCIDENT_TARGET_INCONSISTENT',
];
const NOT_FOUND = ['WA_NOT_FOUND', 'WA_WALLET_NOT_FOUND'];
const FORBIDDEN = [
  'WA_FORBIDDEN',
  'WA_SALES_DISABLED',
  'WA_TAX_POLICY_MISSING',
  'WA_APPEND_ONLY',
  'WA_RATE_IMMUTABLE',
  'WA_LIVE_DISABLED',
  'WA_MOCK_DISABLED',
];

export function waErrorCode(message: string | undefined): string | null {
  const m = /^(WA_[A-Z_]+):/.exec(message ?? '');
  return m ? m[1] : null;
}

// PostgREST / Postgres codes for "the WhatsApp tables/functions are not deployed yet" (API code shipped
// before migrations 347–352). The module stays inert: a clear 503, never a crash of the rest of the API.
const NOT_DEPLOYED = new Set(['PGRST205', '42P01', 'PGRST202', '42883']);

export function mapWaError(
  err: { message?: string; code?: string } | Error,
): Error {
  const message = err.message ?? '';
  const pgCode = (err as { code?: string }).code ?? '';
  if (NOT_DEPLOYED.has(pgCode))
    return new ServiceUnavailableException({
      code: 'WA_NOT_DEPLOYED',
      message: 'WhatsApp billing is not available yet',
    });
  const code = waErrorCode(message);
  if (!code)
    return err instanceof Error ? err : Object.assign(new Error(message), err);
  const body = { code, message };
  if (CONFLICT.includes(code)) return new ConflictException(body);
  if (BAD_REQUEST.includes(code)) return new BadRequestException(body);
  if (NOT_FOUND.includes(code)) return new NotFoundException(body);
  if (FORBIDDEN.includes(code)) return new ForbiddenException(body);
  return new HttpException(body, 500);
}
