import type { MemberRecord } from '@worknest/shared';
import type { CookieOptions, Request, Response } from 'express';
import type { Env } from '../../config/env';
import type { AppContext } from '../../context';
import type { Transaction } from '../../integrations/storage/transaction';
import { newToken, sha256 } from '../../lib/crypto';

const DAY = 86_400_000;

export const cookieName = (env: Env, name: string) => `${env.isProduction ? '__Host-' : ''}wn_${name}`;
export const cookieOptions = (env: Env, maxAgeMs?: number): CookieOptions => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax',
  path: '/',
  ...(maxAgeMs === undefined ? {} : { maxAge: maxAgeMs }),
});
export const readCookie = (env: Env, req: Request, name: string): unknown =>
  (req.cookies as Record<string, unknown> | undefined)?.[cookieName(env, name)];
export const setCookie = (env: Env, res: Response, name: string, value: string, maxAgeMs: number) =>
  res.cookie(cookieName(env, name), value, cookieOptions(env, maxAgeMs));
export const clearCookie = (env: Env, res: Response, name: string) =>
  res.clearCookie(cookieName(env, name), cookieOptions(env));

/** Stages a session and returns the raw token. Only its hash is stored. */
export function createSession(ctx: AppContext, tx: Transaction, member: MemberRecord, req: Request): string {
  for (const session of tx.all('sessions'))
    if (session.expiresAt <= tx.now) tx.delete('sessions', session.id);
  const token = newToken();
  tx.put('sessions', {
    id: sha256(token),
    memberId: member.id,
    createdAt: tx.now,
    expiresAt: new Date(Date.parse(tx.now) + ctx.env.sessionTtlDays * DAY).toISOString(),
    userAgent: (req.get('user-agent') ?? '').slice(0, 200),
  });
  return token;
}

export const sendSession = (ctx: AppContext, res: Response, token: string) =>
  setCookie(ctx.env, res, 'session', token, ctx.env.sessionTtlDays * DAY);

export function findSession(ctx: AppContext, req: Request) {
  const token = readCookie(ctx.env, req, 'session');
  if (typeof token !== 'string' || !token || token.length > 200) return null;
  const session = ctx.storage.get('sessions', sha256(token));
  if (!session || session.expiresAt <= ctx.clock().toISOString()) return null;
  const member = ctx.storage.get('members', session.memberId);
  if (member?.status !== 'ACTIVE') return null;
  return { member, sessionId: session.id, expiresAt: session.expiresAt };
}

export function revokeSessions(tx: Transaction, memberId: string): void {
  for (const session of tx.all('sessions'))
    if (session.memberId === memberId) tx.delete('sessions', session.id);
}
