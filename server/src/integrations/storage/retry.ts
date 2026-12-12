import { sleep } from '../../lib/async';
import { DriverError } from './types';

export interface RetryOptions {
  attempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}
export const DEFAULT_RETRY: RetryOptions = { attempts: 5, baseDelayMs: 400, maxDelayMs: 8000 };

/** Retries transient failures with exponential backoff and full jitter. Everything else fails at once. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions,
  onRetry?: (error: DriverError, attempt: number) => void,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof DriverError) || error.kind !== 'transient' || attempt >= options.attempts)
        throw error;
      onRetry?.(error, attempt);
      const ceiling = Math.min(options.maxDelayMs, options.baseDelayMs * 2 ** (attempt - 1));
      await sleep(Math.max(error.retryAfterMs ?? 0, ceiling * (0.5 + Math.random() * 0.5)));
    }
  }
}
