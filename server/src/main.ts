import path from 'node:path';
import { API_PREFIX } from '@worknest/shared';
import { config } from 'dotenv';
import { createApp } from './app';
import { ConfigError, loadEnv, type Env } from './config/env';
import type { AppContext } from './context';
import { DriveStorageService } from './integrations/storage/drive-storage-service';
import { LocalDiskDriver } from './integrations/storage/local-driver';
import type { StorageDriver } from './integrations/storage/types';
import { newToken } from './lib/crypto';
import { createLogger } from './lib/logger';
import { GoogleIdentityProvider } from './modules/auth/identity';
import { startScheduler } from './scheduler';

config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

function createDriver(env: Env): StorageDriver {
  if (env.storageDriver === 'google-drive')
    throw new ConfigError('The Google Drive driver is not available in this build yet');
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
  server.requestTimeout = 60_000;

  const stopScheduler = startScheduler(ctx);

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

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof ConfigError ? error.message : String((error as Error).stack)}\n`);
  process.exit(1);
});
