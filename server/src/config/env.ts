import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';

const flag = z
  .enum(['true', 'false', ''])
  .default('false')
  .transform((v) => v === 'true');
const optional = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  APP_URL: z.url().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default(''),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  SESSION_SECRET: optional,
  SESSION_TTL_DAYS: z.coerce.number().min(1).max(90).default(14),
  OWNER_EMAIL: optional.transform((v) => v?.toLowerCase()),
  BOOTSTRAP_TOKEN: optional,
  AUTH_DEV_LOGIN: flag,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,

  STORAGE_DRIVER: z.enum(['local-disk', 'google-drive']).default('local-disk'),
  LOCAL_DATA_DIR: z.string().default('.data'),
  GOOGLE_DRIVE_CLIENT_ID: optional,
  GOOGLE_DRIVE_CLIENT_SECRET: optional,
  GOOGLE_DRIVE_REFRESH_TOKEN: optional,
  GOOGLE_DRIVE_ROOT_NAME: z.string().trim().min(1).default('Worknest'),
  BACKUP_COPY_DIR: optional,
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  MAIL_FROM: optional,
  SNAPSHOT_INTERVAL_MINUTES: z.coerce.number().min(1).max(1440).default(5),
});

export interface MailConfig {
  host: string;
  port: number;
  /** Null for a mail server that accepts this server without signing in. */
  login: { user: string; password: string } | null;
  from: string;
}

export interface Env {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  appUrl: string;
  allowedOrigins: string[];
  trustProxy: number;
  logLevel: string;
  sessionSecret: string;
  sessionTtlDays: number;
  ownerEmail: string | undefined;
  bootstrapToken: string | undefined;
  devLogin: boolean;
  google: { clientId: string; clientSecret: string } | null;
  storageDriver: 'local-disk' | 'google-drive';
  localDataDir: string;
  drive: { clientId: string; clientSecret: string; refreshToken: string; rootName: string } | null;
  mail: MailConfig | null;
  snapshotIntervalMs: number;
  /** Folder outside the storage account that gets a second copy of every backup. */
  backupCopyDir: string | null;
}

export class ConfigError extends Error {}

export function loadEnv(source: Record<string, string | undefined>): Env {
  // Render tells its services their address, so nobody has to copy it.
  const address = source.APP_URL || source.RENDER_EXTERNAL_URL;
  const parsed = schema.safeParse({ ...source, APP_URL: address });
  if (!parsed.success)
    throw new ConfigError(
      `Invalid configuration:\n${parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`,
    );
  const v = parsed.data;
  const isProduction = v.NODE_ENV === 'production';
  const appUrl = new URL(v.APP_URL).origin;
  const drive =
    v.GOOGLE_DRIVE_CLIENT_ID && v.GOOGLE_DRIVE_CLIENT_SECRET && v.GOOGLE_DRIVE_REFRESH_TOKEN
      ? {
          clientId: v.GOOGLE_DRIVE_CLIENT_ID,
          clientSecret: v.GOOGLE_DRIVE_CLIENT_SECRET,
          refreshToken: v.GOOGLE_DRIVE_REFRESH_TOKEN,
          rootName: v.GOOGLE_DRIVE_ROOT_NAME,
        }
      : null;
  const google =
    v.GOOGLE_CLIENT_ID && v.GOOGLE_CLIENT_SECRET
      ? { clientId: v.GOOGLE_CLIENT_ID, clientSecret: v.GOOGLE_CLIENT_SECRET }
      : null;

  const problems: string[] = [];
  if (v.SESSION_SECRET && v.SESSION_SECRET.length < 32)
    problems.push('SESSION_SECRET must be at least 32 characters');
  if (v.STORAGE_DRIVER === 'google-drive' && !drive)
    problems.push('STORAGE_DRIVER=google-drive needs the three GOOGLE_DRIVE_* credentials');
  if (v.BACKUP_COPY_DIR && !path.isAbsolute(v.BACKUP_COPY_DIR))
    problems.push('BACKUP_COPY_DIR must be a full path');
  if (v.SMTP_HOST && !v.MAIL_FROM && !v.SMTP_USER?.includes('@'))
    problems.push('MAIL_FROM must be set together with SMTP_HOST');
  if (Boolean(v.SMTP_USER) !== Boolean(v.SMTP_PASSWORD))
    problems.push('SMTP_USER and SMTP_PASSWORD belong together');
  if (isProduction) {
    if (!appUrl.startsWith('https://')) problems.push('APP_URL must use https in production');
    if (!v.SESSION_SECRET) problems.push('SESSION_SECRET is required in production');
    if (!google) problems.push('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production');
    if (!v.OWNER_EMAIL) problems.push('OWNER_EMAIL is required in production');
    if (v.AUTH_DEV_LOGIN) problems.push('AUTH_DEV_LOGIN must be off in production');
    if (v.STORAGE_DRIVER !== 'google-drive')
      problems.push('STORAGE_DRIVER must be google-drive in production');
  }
  if (problems.length)
    throw new ConfigError(`Invalid configuration:\n${problems.map((p) => `  ${p}`).join('\n')}`);

  return {
    nodeEnv: v.NODE_ENV,
    isProduction,
    port: v.PORT,
    appUrl,
    allowedOrigins: [
      ...new Set([
        appUrl,
        ...v.CORS_ORIGINS.split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ]),
    ],
    trustProxy: v.TRUST_PROXY,
    logLevel: v.LOG_LEVEL,
    sessionSecret: v.SESSION_SECRET ?? randomBytes(32).toString('hex'),
    sessionTtlDays: v.SESSION_TTL_DAYS,
    ownerEmail: v.OWNER_EMAIL,
    bootstrapToken: v.BOOTSTRAP_TOKEN,
    devLogin: v.AUTH_DEV_LOGIN,
    google,
    storageDriver: v.STORAGE_DRIVER,
    localDataDir: path.resolve(v.LOCAL_DATA_DIR),
    drive,
    snapshotIntervalMs: v.SNAPSHOT_INTERVAL_MINUTES * 60_000,
    mail: v.SMTP_HOST
      ? {
          host: v.SMTP_HOST,
          port: v.SMTP_PORT,
          login: v.SMTP_USER && v.SMTP_PASSWORD ? { user: v.SMTP_USER, password: v.SMTP_PASSWORD } : null,
          from: v.MAIL_FROM ?? v.SMTP_USER!,
        }
      : null,
    backupCopyDir: v.BACKUP_COPY_DIR ? path.normalize(v.BACKUP_COPY_DIR) : null,
  };
}
