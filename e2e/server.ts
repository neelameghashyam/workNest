import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PORT = 4179;
export const APP_URL = `http://localhost:${PORT}`;
export const SETUP_CODE = 'e2e-setup-code';

/** Starts the built server with an empty workspace on the local disk. */
async function start() {
  const data = path.join(os.tmpdir(), 'worknest-e2e');
  fs.rmSync(data, { recursive: true, force: true });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: String(PORT),
    APP_URL,
    CORS_ORIGINS: '',
    AUTH_DEV_LOGIN: 'true',
    BOOTSTRAP_TOKEN: SETUP_CODE,
    OWNER_EMAIL: '',
    GOOGLE_CLIENT_ID: '',
    GOOGLE_CLIENT_SECRET: '',
    STORAGE_DRIVER: 'local-disk',
    LOCAL_DATA_DIR: data,
    BACKUP_COPY_DIR: '',
    // Never a real mail server, whatever the .env of this computer says.
    SMTP_HOST: '',
    SMTP_USER: '',
    SMTP_PASSWORD: '',
    MAIL_FROM: '',
  });
  await import(pathToFileURL(path.resolve(import.meta.dirname, '../server/dist/main.js')).href);
}
if (process.argv.includes('--start')) void start();
