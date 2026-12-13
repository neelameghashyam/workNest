import { can, type MemberRecord, type Permission } from '@worknest/shared';
import type { RequestHandler } from 'express';
import type { AppContext } from '../context';
import { forbidden } from '../lib/errors';
import { currentMember } from '../lib/http';
import { findSession } from '../modules/auth/session';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { member: MemberRecord; sessionId: string; expiresAt: string };
    }
  }
}

/** Attaches the member behind the session cookie. Runs on every request, so deactivation applies at once. */
export const authenticate =
  (ctx: AppContext): RequestHandler =>
  (req, _res, next) => {
    const auth = findSession(ctx, req);
    if (auth) req.auth = auth;
    next();
  };

export const requireMember: RequestHandler = (req, _res, next) => {
  currentMember(req);
  next();
};

export const requirePermission =
  (permission: Permission): RequestHandler =>
  (req, _res, next) => {
    if (!can(currentMember(req), permission)) throw forbidden();
    next();
  };
