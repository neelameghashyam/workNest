import cors from 'cors';
import type { RequestHandler } from 'express';
import { rateLimit, type Options } from 'express-rate-limit';
import helmet from 'helmet';
import type { Env } from '../config/env';
import { deriveToken, safeEqual } from '../lib/crypto';
import { forbidden } from '../lib/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const securityHeaders = (env: Env): RequestHandler =>
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        // Radix and Recharts position elements with inline style attributes.
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'blob:', 'https://*.googleusercontent.com'],
        'font-src': ["'self'"],
        'connect-src': ["'self'"],
        'object-src': ["'none'"],
        'base-uri': ["'none'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        ...(env.isProduction ? { 'upgrade-insecure-requests': [] } : {}),
      },
    },
    strictTransportSecurity: env.isProduction ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginEmbedderPolicy: false,
  });

export const corsAllowlist = (env: Env): RequestHandler =>
  cors({
    origin: (origin, done) => done(null, !origin || env.allowedOrigins.includes(origin)),
    credentials: true,
    maxAge: 600,
  });

/** State-changing requests must come from an allowed origin, whoever is or is not signed in. */
export const requireTrustedOrigin =
  (env: Env): RequestHandler =>
  (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (!origin || !env.allowedOrigins.includes(origin))
      throw forbidden('Request blocked: unexpected origin', 'BAD_ORIGIN');
    next();
  };

export const csrfTokenFor = (env: Env, sessionId: string) =>
  deriveToken(env.sessionSecret, 'csrf', sessionId);

/** Signed-in requests must also carry the token tied to their session. */
export const requireCsrfToken =
  (env: Env): RequestHandler =>
  (req, _res, next) => {
    if (SAFE_METHODS.has(req.method) || !req.auth) return next();
    const token = req.get('x-csrf-token');
    if (!token || !safeEqual(token, csrfTokenFor(env, req.auth.sessionId)))
      throw forbidden('Your session changed. Reload the page and try again.', 'BAD_CSRF_TOKEN');
    next();
  };

export function limiter(env: Env, options: Partial<Options>): RequestHandler {
  if (env.nodeEnv === 'test') return (_req, _res, next) => next();
  return rateLimit({
    windowMs: 60_000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute.' } }),
    ...options,
  });
}
