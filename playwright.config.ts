import { defineConfig, devices } from '@playwright/test';
import { APP_URL } from './e2e/server';

/** Runs against the production build: the compiled server delivers the compiled client. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  // One workspace is shared by all files, which run in order of their names.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: APP_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: { command: 'npx tsx e2e/server.ts --start', url: `${APP_URL}/health/ready`, timeout: 30_000 },
});
