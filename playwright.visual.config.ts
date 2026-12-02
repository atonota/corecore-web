import { defineConfig, devices } from '@playwright/test';

import base from './playwright.config';

/**
 * Visual regression gate (G-74, AJA-6429). Runs only on Linux.
 * References are made only on GitHub's `ubuntu-24.04` runner. Font rendering changes with the
 * operating system, so a macOS run is skipped and is not evidence for the gate.
 * Firefox is not run (project decision). The refresh procedure is in AGENTS.md.
 */
export default defineConfig({
  ...base,
  testDir: './tests/visual',
  testMatch: ['**/*.spec.ts'],
  testIgnore: [],
  snapshotPathTemplate: 'tests/visual/__screenshots__/{projectName}/{arg}{ext}',
  // A missing reference fails the test. References are never written silently.
  updateSnapshots: 'none',
  retries: 0,
  use: { ...base.use, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' },
  expect: {
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css' },
  },
  projects: [
    {
      name: 'visual-chromium-320',
      use: { ...devices['Desktop Chrome'], viewport: { width: 320, height: 568 }, hasTouch: true },
    },
    {
      name: 'visual-chromium-desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'visual-webkit-320',
      use: { ...devices['Desktop Safari'], viewport: { width: 320, height: 568 } },
    },
    {
      name: 'visual-webkit-desktop',
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
  ],
});
