import { defineConfig } from '@playwright/test';

const WEB_PORT = 4173;
const API_PORT = 4101;
const BASE_URL = `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: [
    {
      command: `E2E_API_PORT=${API_PORT} E2E_WEB_URL=${BASE_URL} ./node_modules/.bin/tsx tests/e2e/api-server.ts`,
      url: `http://127.0.0.1:${API_PORT}/__test/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `VITE_PORT=${WEB_PORT} API_PORT=${API_PORT} ./node_modules/.bin/vite --host 127.0.0.1`,
      url: BASE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
