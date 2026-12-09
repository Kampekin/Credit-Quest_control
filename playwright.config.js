import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 45000,
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4173/Credit-Quest_control/',
    browserName: process.env.PLAYWRIGHT_BROWSER || 'chromium',
    channel: process.env.BROWSER_CHANNEL || undefined,
    viewport: { width: 1180, height: 820 }
  },
  webServer: {
    command: 'npm run build && node server.js',
    env: { PORT: '4173', SITE_BASE: '/Credit-Quest_control/', SITE_DIST: '1' },
    url: 'http://127.0.0.1:4173/Credit-Quest_control/',
    reuseExistingServer: false
  }
});
