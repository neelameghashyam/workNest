import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** 128 random bits, URL safe. */
export const newId = (prefix: string) => `${prefix}_${randomBytes(16).toString('base64url')}`;
export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

const mac = (secret: string, purpose: string, value: string) =>
  createHmac('sha256', secret).update(`${purpose}\0${value}`).digest('base64url');

export const deriveToken = (secret: string, purpose: string, value: string) => mac(secret, purpose, value);

/** Signs a short-lived JSON value for storage in a cookie. `purpose` keeps values from being swapped around. */
export function seal(
  secret: string,
  purpose: string,
  value: unknown,
  ttlMs: number,
  now = Date.now(),
): string {
  const body = Buffer.from(JSON.stringify({ exp: now + ttlMs, value })).toString('base64url');
  return `${body}.${mac(secret, purpose, body)}`;
}

export function unseal<T>(secret: string, purpose: string, sealed: unknown, now = Date.now()): T | null {
  if (typeof sealed !== 'string') return null;
  const [body, signature, extra] = sealed.split('.');
  if (!body || !signature || extra !== undefined || !safeEqual(signature, mac(secret, purpose, body)))
    return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { exp: number; value: T };
    return parsed.exp > now ? parsed.value : null;
  } catch {
    return null;
  }
}
