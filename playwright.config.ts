import { defineConfig } from '@playwright/test';

/**
 * End-to-end checks against a running Billfold. Point BASE_URL at the dev
 * server or a preview build, e.g. `BASE_URL=http://127.0.0.1:5173 pnpm test:e2e`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:5173',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true
  }
});
