import fs from 'node:fs';
import path from 'node:path';
import { API_PREFIX } from '@worknest/shared';
import cookieParser from 'cookie-parser';
import express, { Router, type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { AppContext } from './context';
import { authenticate, requireMember } from './middleware/auth';
import { errorHandler, unknownEndpoint } from './middleware/errors';
import {
  corsAllowlist,
  limiter,
  requireCsrfToken,
  requireTrustedOrigin,
  securityHeaders,
} from './middleware/security';
import { activityRouter } from './modules/activity/activity.routes';
import { attachmentsRouter } from './modules/attachments/attachments.routes';
import { authRouter } from './modules/auth/auth.routes';
import { backupsRouter, storageRouter } from './modules/backups/backups.routes';
import { commentsRouter, issuesRouter, worklogsRouter } from './modules/issues/issues.routes';
import { trashRouter } from './modules/issues/trash.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { projectsRouter } from './modules/projects/projects.routes';
import {
  calendarRouter,
  dashboardRouter,
  reportsRouter,
  searchRouter,
} from './modules/reports/reports.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { sprintsRouter } from './modules/sprints/sprints.routes';
import { teamRouter } from './modules/team/team.routes';

export function createApp(ctx: AppContext, options: { clientDir?: string } = {}): Express {
  const { env } = ctx;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(securityHeaders(env));
  app.get('/health/live', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/health/ready', (_req, res) => {
    const state = ctx.storage.currentState;
    res.status(state === 'READY' ? 200 : 503).json({ status: state === 'READY' ? 'ok' : 'unavailable' });
  });

  app.use(
    pinoHttp({
      logger: ctx.logger,
      autoLogging: { ignore: (req) => !req.url?.startsWith(API_PREFIX) },
      // Query strings can carry sign-in codes, so only the path is logged.
      serializers: {
        req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ status: res.statusCode }),
      },
    }),
  );

  const api = Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(corsAllowlist(env));
  api.use(limiter(env, { limit: 600 }));
  api.use(cookieParser());
  api.use(requireTrustedOrigin(env));
  api.use(authenticate(ctx));
  api.use(requireCsrfToken(env));
  api.use(express.json({ limit: '2mb' }));

  api.use('/auth', authRouter(ctx));
  api.use('/team', teamRouter(ctx));
  // Everything below needs a signed-in member.
  api.use(requireMember);
  api.use('/settings', settingsRouter(ctx));
  api.use('/projects', projectsRouter(ctx));
  api.use('/issues', issuesRouter(ctx));
  api.use('/trash', trashRouter(ctx));
  api.use('/sprints', sprintsRouter(ctx));
  api.use('/comments', commentsRouter(ctx));
  api.use('/worklogs', worklogsRouter(ctx));
  api.use('/attachments', attachmentsRouter(ctx));
  api.use('/activity', activityRouter(ctx));
  api.use('/notifications', notificationsRouter(ctx));
  api.use('/dashboard', dashboardRouter(ctx));
  api.use('/calendar', calendarRouter(ctx));
  api.use('/reports', reportsRouter(ctx));
  api.use('/search', searchRouter(ctx));
  api.use('/storage', storageRouter(ctx));
  api.use('/backups', backupsRouter(ctx));
  api.use(unknownEndpoint);
  app.use(API_PREFIX, api);

  if (options.clientDir && fs.existsSync(path.join(options.clientDir, 'index.html'))) {
    const { clientDir } = options;
    app.use('/assets', express.static(path.join(clientDir, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(clientDir, 'index.html'));
    });
  }
  app.use(unknownEndpoint);
  app.use(errorHandler(ctx.logger));
  return app;
}
