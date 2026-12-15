import path from 'node:path';
import { API_PREFIX } from '@worknest/shared';
import { config } from 'dotenv';
import { createApp } from './app';
import { ConfigError, loadEnv, type Env } from './config/env';
import type { AppContext } from './context';
import { GoogleDriveDriver } from './integrations/google-drive/google-drive-driver';
import { createMailer } from './integrations/mail/mailer';
import { DriveStorageService } from './integrations/storage/drive-storage-service';
import { LocalDiskDriver } from './integrations/storage/local-driver';
import { DriverError, type StorageDriver } from './integrations/storage/types';
import { newToken } from './lib/crypto';
import { createLogger } from './lib/logger';
import { GoogleIdentityProvider } from './modules/auth/identity';
import { startScheduler } from './scheduler';

config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

function createDriver(env: Env): StorageDriver {
  if (env.storageDriver === 'google-drive' && env.drive) return new GoogleDriveDriver(env.drive);
  return new LocalDiskDriver(env.localDataDir);
}

async function main() {
  const env = loadEnv(process.env);
  const logger = createLogger(env);
  const clock = () => new Date();
  const storage = new DriveStorageService({
    driver: createDriver(env),
    logger,
    clock,
    snapshotIntervalMs: env.snapshotIntervalMs,
  });
  await storage.start();

  const ctx: AppContext = {
    env,
    logger,
    storage,
    clock,
    mailer: env.mail && createMailer(env.mail),
    identity: env.google
      ? new GoogleIdentityProvider({
          ...env.google,
          redirectUri: `${env.appUrl}${API_PREFIX}/auth/google/callback`,
        })
      : null,
    setupCode: env.bootstrapToken ?? newToken().slice(0, 20),
  };

  const clientDir = path.resolve(import.meta.dirname, '../../client/dist');
  const server = createApp(ctx, { clientDir }).listen(env.port, () => {
    logger.info({ port: env.port, url: env.appUrl }, 'Worknest is running');
    if (!storage.system('workspace') && !env.bootstrapToken)
      logger.warn(`No workspace yet. Open ${env.appUrl}/setup and use the setup code: ${ctx.setupCode}`);
  });
  // Long enough to upload a backup with all attached files over a slow connection.
  server.requestTimeout = 15 * 60_000;

  const stopScheduler = startScheduler(ctx);
  if (env.isProduction)
    for (const minutes of [2, 5])
      setTimeout(() => {
        storage.refresh().catch((err: unknown) => logger.warn({ err }, 'storage could not be read again'));
      }, minutes * 60_000).unref();

  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    stopScheduler();
    setTimeout(() => process.exit(1), 25_000).unref();
    server.close(() => {
      void storage.stop().then(() => process.exit(0));
    });
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

const explain = (error: unknown) => {
  if (error instanceof ConfigError) return error.message;
  if (!(error instanceof DriverError)) return String((error as Error).stack);
  const hint = error.kind === 'auth' ? ' Run "npm run drive:authorize" to connect the Drive again.' : '';
  return `The storage could not be opened. ${error.message}.${hint}`;
};
main().catch((error: unknown) => {
  process.stderr.write(`${explain(error)}\n`);
  process.exit(1);
});
