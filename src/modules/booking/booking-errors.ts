import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';

/**
 * The SQL engine raises 'CODE: message'. Map CODE to an HTTP status; anything unknown is re-thrown
 * unchanged (stays a 500 like every other DB error in the API).
 */
const CONFLICT = [
  'BOOKING_CONFLICT',
  'STALE_VERSION',
  'INVALID_TRANSITION',
  'SESSION_HAS_OPEN_ORDER',
  'BOOKING_ENGINE_DISABLED',
];
const BAD_REQUEST = [
  'VALIDATION',
  'RESOURCE_REQUIRED',
  'RESOURCE_WRONG_ACTIVITY',
  'RESOURCE_DISABLED',
  'RESERVATION_NEEDS_TABLE',
  'WRONG_BRANCH',
];
const NOT_FOUND = [
  'RESOURCE_NOT_FOUND',
  'RESERVATION_NOT_FOUND',
  'WAITLIST_NOT_FOUND',
  'SESSION_NOT_FOUND',
];
const FORBIDDEN = [
  'NO_SHOW_OVERRIDE_REQUIRED',
  'BOOKING_GUARD',
  'BOOKING_ACTIVATION_PERMANENT',
];

export function bookingErrorCode(message: string | undefined): string | null {
  const m = /^([A-Z_]+):/.exec(message ?? '');
  return m ? m[1] : null;
}

export function mapBookingError(
  err: { message?: string; code?: string } | Error,
): Error {
  const message = err.message ?? '';
  const code = bookingErrorCode(message);
  const body = { code, message };
  if (!code)
    return err instanceof Error ? err : Object.assign(new Error(message), err);
  if (CONFLICT.includes(code)) return new ConflictException(body);
  if (BAD_REQUEST.includes(code)) return new BadRequestException(body);
  if (NOT_FOUND.includes(code)) return new NotFoundException(body);
  if (FORBIDDEN.includes(code)) return new ForbiddenException(body);
  return new HttpException(body, 500);
}
