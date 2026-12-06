import { defineConfig } from '@playwright/test';
import { chromiumPath } from './harness.ts';

export default defineConfig({
  globalSetup: './global-setup.ts',
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 60000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { launchOptions: { executablePath: chromiumPath() }, acceptDownloads: true },
  projects: [
    { name: 'desktop-1440x900', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone-390x844', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
});
