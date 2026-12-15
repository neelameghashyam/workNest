import { createHash } from 'node:crypto';
import { bootstrapSchema, devLoginSchema, type AuthStatus } from '@worknest/shared';
import { Router, type Request, type Response } from 'express';
import type { AppContext } from '../../context';
import { newToken, seal, unseal } from '../../lib/crypto';
import { AppError, unauthorized } from '../../lib/errors';
import { currentMember, parse } from '../../lib/http';
import { limiter } from '../../middleware/security';
import { bootstrap, sessionInfo, signIn, toPendingIdentity } from './auth.service';
import { signInFailed, type VerifiedIdentity } from './identity';
import { clearCookie, readCookie, revokeSessions, sendSession, setCookie } from './session';

const TEN_MINUTES = 600_000;

function sealCookie(ctx: AppContext, res: Response, cookie: string, purpose: string, value: unknown) {
  const sealed = seal(ctx.env.sessionSecret, purpose, value, TEN_MINUTES, ctx.clock().getTime());
  setCookie(ctx.env, res, cookie, sealed, TEN_MINUTES);
}

interface Flow {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
}

/** Only same-site paths are accepted, so the login flow cannot be used as an open redirect. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value) || value.length > 500) return '/';
  try {
    const url = new URL(value, 'http://internal');
    return url.host === 'internal' ? url.pathname + url.search : '/';
  } catch {
    return '/';
  }
}

export function readPendingIdentity(ctx: AppContext, req: Request): VerifiedIdentity | null {
  const sealed = readCookie(ctx.env, req, 'pending');
  return unseal(ctx.env.sessionSecret, 'pending-identity', sealed, ctx.clock().getTime());
}
export const setPendingIdentity = (ctx: AppContext, res: Response, identity: VerifiedIdentity) =>
  sealCookie(ctx, res, 'pending', 'pending-identity', identity);
export const clearPendingIdentity = (ctx: AppContext, res: Response) => clearCookie(ctx.env, res, 'pending');

export function authRouter(ctx: AppContext): Router {
  const router = Router();
  const { env } = ctx;
  router.use(limiter(env, { limit: 120 }));
  const strict = limiter(env, { limit: 10 });

  /**
   * Members get a session. Anyone else gets a ten-minute cookie proving who they are, which is
   * good for exactly two things: accepting an invitation and creating the workspace.
   */
  const finish = async (identity: VerifiedIdentity, req: Request, res: Response): Promise<boolean> => {
    const token = await signIn(ctx, identity, req);
    if (token) {
      clearPendingIdentity(ctx, res);
      sendSession(ctx, res, token);
      return true;
    }
    setPendingIdentity(ctx, res, identity);
    return false;
  };

  router.get('/google', (req, res) => {
    if (!ctx.identity) throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not set up yet');
    const flow: Flow = {
      state: newToken(),
      nonce: newToken(),
      codeVerifier: newToken(),
      returnTo: safeReturnTo(req.query.returnTo),
    };
    sealCookie(ctx, res, 'flow', 'oauth-flow', flow);
    const codeChallenge = createHash('sha256').update(flow.codeVerifier).digest('base64url');
    res.redirect(ctx.identity.authorizationUrl({ state: flow.state, nonce: flow.nonce, codeChallenge }));
  });

  router.get('/google/callback', async (req, res) => {
    const flow = unseal<Flow>(
      env.sessionSecret,
      'oauth-flow',
      readCookie(env, req, 'flow'),
      ctx.clock().getTime(),
    );
    clearCookie(env, res, 'flow');
    const back = (path: string) => res.redirect(303, `${env.appUrl}${path}`);
    try {
      if (req.query.error) return back('/login?error=CANCELLED');
      const { code, state } = req.query;
      if (!ctx.identity || !flow || typeof code !== 'string' || state !== flow.state) throw signInFailed();
      const identity = await ctx.identity.complete({
        code,
        codeVerifier: flow.codeVerifier,
        nonce: flow.nonce,
      });
      if (await finish(identity, req, res)) return back(flow.returnTo);
      const joining = flow.returnTo === '/invite' || flow.returnTo === '/setup';
      return back(joining ? flow.returnTo : '/login?error=NOT_A_MEMBER');
    } catch (error) {
      ctx.logger.warn({ err: error }, 'sign-in failed');
      return back(`/login?error=${error instanceof AppError ? error.code : 'SIGN_IN_FAILED'}`);
    }
  });

  // Stands in for Google during development. loadEnv refuses to start production with it enabled.
  if (env.devLogin && !env.isProduction) {
    router.post('/dev', async (req, res) => {
      const { email, name } = parse(devLoginSchema, req.body);
      const member = await finish({ sub: `dev:${email}`, email, name, avatarUrl: null }, req, res);
      res.json({ member });
    });
  }

  router.get('/status', (req, res) => {
    const pending = req.auth ? null : readPendingIdentity(ctx, req);
    const status: AuthStatus = {
      authenticated: Boolean(req.auth),
      initialized: Boolean(ctx.storage.system('workspace')),
      googleEnabled: Boolean(ctx.identity),
      devLoginEnabled: env.devLogin,
      pendingIdentity: pending && toPendingIdentity(pending),
    };
    res.json(status);
  });

  router.get('/me', (req, res) => {
    if (!req.auth) throw unauthorized();
    res.json(sessionInfo(ctx, req.auth));
  });

  router.post('/bootstrap', strict, async (req, res) => {
    const identity = readPendingIdentity(ctx, req);
    if (!identity) throw unauthorized('Sign in with Google first');
    const token = await bootstrap(ctx, identity, parse(bootstrapSchema, req.body), req);
    clearPendingIdentity(ctx, res);
    sendSession(ctx, res, token);
    res.status(201).json({ ok: true });
  });

  router.post('/logout', async (req, res) => {
    const { auth } = req;
    if (auth) await ctx.storage.transact('sign out', (tx) => tx.delete('sessions', auth.sessionId));
    clearCookie(env, res, 'session');
    clearPendingIdentity(ctx, res);
    res.status(204).end();
  });

  /** Ends every session of the current member, on all devices. */
  router.post('/logout-all', async (req, res) => {
    const member = currentMember(req);
    await ctx.storage.transact('sign out everywhere', (tx) => revokeSessions(tx, member.id));
    clearCookie(env, res, 'session');
    res.status(204).end();
  });

  return router;
}
