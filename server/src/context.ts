import type { Env } from './config/env';
import type { DriveStorageService } from './integrations/storage/drive-storage-service';
import type { Logger } from './lib/logger';
import type { IdentityProvider } from './modules/auth/identity';

export interface AppContext {
  env: Env;
  logger: Logger;
  storage: DriveStorageService;
  /** Null until Google sign-in is configured. */
  identity: IdentityProvider | null;
  clock: () => Date;
  /** One-time code that lets the first person create the workspace. */
  setupCode: string;
}
