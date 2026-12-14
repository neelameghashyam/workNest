import type { Env } from './config/env';
import type { DriveStorageService } from './integrations/storage/drive-storage-service';
import type { Mailer } from './integrations/mail/mailer';
import type { Logger } from './lib/logger';
import type { IdentityProvider } from './modules/auth/identity';

export interface AppContext {
  env: Env;
  logger: Logger;
  storage: DriveStorageService;
  /** Null until Google sign-in is configured. */
  identity: IdentityProvider | null;
  /** Null when no mail server is configured. */
  mailer: Mailer | null;
  clock: () => Date;
  /** One-time code that lets the first person create the workspace. */
  setupCode: string;
}
