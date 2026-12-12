import { DriverError, type DriverErrorKind } from '../storage/types';

interface ApiError {
  status?: number;
  code?: string | number;
  message?: string;
  response?: { status?: number; headers?: unknown; data?: unknown };
}

const RATE_LIMITS = ['rateLimitExceeded', 'userRateLimitExceeded', 'sharingRateLimitExceeded'];
const FULL = ['storageQuotaExceeded', 'numChildrenInNonRootLimitExceeded', 'activeItemCreationLimitExceeded'];
const NO_ACCESS = ['accessNotConfigured', 'insufficientPermissions', 'domainPolicy', 'authError'];
/** Answers of the token endpoint that only a new authorization can fix. */
const TOKEN_REJECTED = ['invalid_grant', 'invalid_client', 'unauthorized_client'];

/** Google sends the reason in different places, and as raw bytes when a file was requested. */
export function reasonOf(error: ApiError): string {
  let data = error.response?.data;
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data))
    data = Buffer.from(data as ArrayBuffer).toString('utf8');
  if (typeof data === 'string')
    try {
      data = JSON.parse(data) as unknown;
    } catch {
      return '';
    }
  const body = data as { error?: string | { errors?: { reason?: string }[]; status?: string } } | null;
  if (typeof body?.error === 'string') return body.error;
  return body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? '';
}

function retryAfter(headers: unknown): number | undefined {
  const value =
    typeof (headers as Headers | undefined)?.get === 'function'
      ? (headers as Headers).get('retry-after')
      : (headers as Record<string, string> | undefined)?.['retry-after'];
  const seconds = Number(value);
  return value && Number.isFinite(seconds) ? Math.min(seconds, 60) * 1000 : undefined;
}

function kindOf(status: number | undefined, reason: string): DriverErrorKind {
  if (TOKEN_REJECTED.includes(reason)) return 'auth';
  if (FULL.includes(reason)) return 'full';
  // Without an answer, the network or the connection failed.
  if (status === undefined || status === 401 || status === 408 || status === 429 || status >= 500)
    return 'transient';
  if (status === 404) return 'not-found';
  if (status === 403 && RATE_LIMITS.includes(reason)) return 'transient';
  if (status === 403 && NO_ACCESS.includes(reason)) return 'auth';
  return 'fatal';
}

/**
 * Sorts API failures by what can be done about them. The original error is not kept as the cause,
 * because it carries the request with its credentials.
 */
export function toDriverError(error: unknown): DriverError {
  if (error instanceof DriverError) return error;
  const api = error as ApiError;
  const status = api.response?.status ?? (typeof api.status === 'number' ? api.status : undefined);
  const reason = reasonOf(api);
  const detail = [status ?? api.code ?? 'no answer', reason, status ? '' : api.message]
    .filter(Boolean)
    .join(' ');
  const waitMs = retryAfter(api.response?.headers);
  return new DriverError(
    kindOf(status, reason),
    `Google Drive: ${detail}`,
    waitMs === undefined ? {} : { retryAfterMs: waitMs },
  );
}
