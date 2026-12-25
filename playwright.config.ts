import { defineConfig } from '@playwright/test';

/**
 * Screen tests: real taps in a phone-sized Chrome, on the production build (npm run build first).
 * They use the Chrome that is already installed, so there is nothing extra to download.
 */
export default defineConfig({
  testDir: 'tests/screens',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome',
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
    serviceWorkers: 'block',
    acceptDownloads: true,
  },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false },
});
