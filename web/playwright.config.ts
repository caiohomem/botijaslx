import { defineConfig, devices } from '@playwright/test';

const apiKey = process.env.E2E_API_KEY ?? process.env.API_KEY ?? 'oficina';
const databaseUrl = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    'E2E requires E2E_DATABASE_URL or DATABASE_URL (Neon dev pooler). See docs/e2e.md.',
  );
}

const webServerCommand = process.env.CI
  ? 'npm run start'
  : 'npm run dev';

export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [['github'], ['list']]
    : [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    locale: 'pt-PT',
    extraHTTPHeaders: {
      'X-Api-Key': apiKey,
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  globalSetup: './e2e/global-setup.ts',
  webServer: {
    command: webServerCommand,
    url: 'http://127.0.0.1:3000/api/health',
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    env: {
      INTERNAL_API_ENABLED: 'true',
      DATABASE_URL: databaseUrl,
      API_KEY: apiKey,
      NEXT_PUBLIC_USE_INTERNAL_API: 'true',
      NEXT_PUBLIC_API_KEY: apiKey,
    },
  },
});