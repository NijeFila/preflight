import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/** Captures the documentation screenshots from the production build: `pnpm screenshots`. */
export default defineConfig({
  ...base,
  testMatch: '**/*.shots.ts',
  fullyParallel: false,
  workers: 1,
  projects: [
    {
      name: 'screenshots',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        colorScheme: 'light',
      },
    },
  ],
});
