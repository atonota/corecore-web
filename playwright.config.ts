import { defineConfig, devices } from '@playwright/test';

// Several worktrees can run tests on the same machine. The port is changed with E2E_PORT.
const PORT = Number(process.env['E2E_PORT'] ?? 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * Acceptance order: 320, 360, 375, 390 px, landscape phone, tablet, desktop.
 * Firefox is not run (project decision). Widths are CSS px.
 */
const chromium = devices['Desktop Chrome'];
const webkit = devices['Desktop Safari'];

/**
 * WebKit runs the full suite at 320 px, on desktop and on iPhone 13. The other WebKit widths
 * run the journey matrix and the layout checks only. The full suite at every width does not
 * fit the CI shard time limit.
 */
export const webkitFocusMatch = [
  'tests/e2e/cw_p32.spec.ts',
  'tests/e2e/tasma.spec.ts',
  'tests/e2e/erisilebilirlik.spec.ts',
  'tests/e2e/hareket.spec.ts',
];
const webkitFullWidths = new Set(['320', 'desktop']);

export default defineConfig({
  // Single test gate: root tests and each feature's own e2e folder. No separate Playwright config needed.
  testDir: '.',
  testMatch: ['tests/e2e/**/*.spec.ts', 'src/**/e2e/**/*.spec.ts'],
  testIgnore: ['**/node_modules/**', '**/dist/**', '**/.pane/**', '**/.serena/**', '**/.git/**'],
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  // The GitHub runner has four CPUs. The default uses half of them, and a part then reaches its time limit.
  ...(process.env['CI'] ? { workers: 3 } : {}),
  // The first load of a page takes longer than the default 5 seconds on a busy runner, mostly in WebKit.
  // The checks stay the same. Only the wait before a failure is longer.
  ...(process.env['CI'] ? { expect: { timeout: 15_000 } } : {}),
  reporter: process.env['CI']
    ? [['list'], ['html', { open: 'never' }], ['./scripts/journey-report.ts']]
    : [['list'], ['./scripts/journey-report.ts']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    // Browser tests do not connect to the real backend. The build enables the mock server (MSW).
    // Harness pages are only included in the e2e build (vite --mode e2e). They stay out of the production build.
    // Preview also runs in e2e mode, so it serves at the root path; production mode uses `/panel/`.
    command: `npm run build:e2e && npx vite preview --mode e2e --port ${PORT} --strictPort --host 127.0.0.1`,
    // The mock server and Keycloak origin come from `vite/e2e-env.ts`. Vite provides them in e2e mode.
    // So the server started with `npm run dev:e2e` uses the same settings too (review 2, K-3).
    url: BASE_URL,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
  projects: [
    ...Object.entries({ chromium, webkit }).flatMap(([browser, device]) =>
      (
        [
          ['320', 320, 568],
          ['360', 360, 740],
          ['375', 375, 667],
          ['390', 390, 844],
          ['landscape-phone', 844, 390],
          ['tablet', 1024, 768],
          ['desktop', 1440, 900],
        ] as const
      ).map(([name, width, height]) => ({
        name: browser + '-' + name,
        use: { ...device, viewport: { width, height }, hasTouch: name !== 'desktop' },
        ...(browser === 'webkit' && !webkitFullWidths.has(name)
          ? { testMatch: webkitFocusMatch }
          : {}),
      })),
    ),
    { name: 'iphone-13', use: { ...devices['iPhone 13'] } },
  ],
});
