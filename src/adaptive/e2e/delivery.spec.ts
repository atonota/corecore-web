// Real network isolation of the wide-screen chunk (AJA-3669, design document AJA-3605 section 6).
//
// The test builds the production bundle once per worker and serves it with `vite preview`.
// The e2e bundle is not used: it holds demo pages and the mock server.
// The classifier reads `.vite/manifest.json` and lists the files only the wide chunk needs.
// The test records every browser request and every request the server receives.
//
// External requests are cut with a proxy that does not exist. Local requests bypass it.
// Routing is not used for that, because Playwright turns the HTTP cache off while routing is on.
// The preview server answers the few API calls the shell makes at start. No real backend is used.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { Browser, BrowserContextOptions, Page, TestInfo } from '@playwright/test';
import { build, type PreviewServer, preview } from 'vite';

import { devices, expect, test } from '../../../tests/setup/playwright-fixtures';
import { sampleBootstrap } from '../../mocks/fixtures';
import {
  classifyWideChunk,
  evaluateDelivery,
  normalizeAssetPath,
  type ViteManifest,
  type WideChunkClassification,
} from '../manifest';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const PROJECTS = ['chromium-desktop', 'webkit-desktop', 'iphone-13'];
const ASSIST_PLACEHOLDER = 'Bir şey sorun ya da / yazın';
const TYPED = 'Örnek metin korunur';
/** A closed port. Every request that does not bypass the proxy fails. */
const DEAD_PROXY = 'http://127.0.0.1:9';

interface ServerHit {
  path: string;
  status: number;
  clientHints: string[];
}

let outDir = '';
let server: PreviewServer | null = null;
let baseUrl = '';
let basePath = '/';
let chunk: WideChunkClassification;
const hits: ServerHit[] = [];

/** The API answers the shell needs to open. Other API calls get an empty answer. */
function fakeApi(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const path = (req.url ?? '').split('?')[0] ?? '';
  if (!path.startsWith('/api/')) {
    next();
    return;
  }
  const message = path.endsWith('frappe.auth.get_logged_user')
    ? sampleBootstrap.user.name
    : path.endsWith('platform_core.api.shell.get_bootstrap')
      ? sampleBootstrap
      : {};
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ message }));
}

/** Records each request the server receives, with its final status. */
function recordHit(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const path = (req.url ?? '').split('?')[0] ?? '';
  const clientHints = Object.keys(req.headers).filter((h) => h.startsWith('sec-ch-'));
  res.on('finish', () => hits.push({ path, status: res.statusCode, clientHints }));
  next();
}

// A Playwright hook requires its first argument to be destructured.
// eslint-disable-next-line no-empty-pattern
test.beforeAll(async ({}, testInfo) => {
  test.skip(!PROJECTS.includes(testInfo.project.name), 'test kendi görünümlerini kurar');
  outDir = mkdtempSync(join(tmpdir(), 'adaptive-delivery-'));
  await build({
    root: ROOT,
    mode: 'production',
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
  });
  // An e2e bundle carries the mock server. Its requests would not be the production ones.
  expect(existsSync(join(outDir, 'mockServiceWorker.js'))).toBe(false);
  const manifest = JSON.parse(
    readFileSync(join(outDir, '.vite', 'manifest.json'), 'utf8'),
  ) as ViteManifest;
  chunk = classifyWideChunk(manifest);

  server = await preview({
    root: ROOT,
    mode: 'production',
    logLevel: 'silent',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0, strictPort: false, open: false },
    plugins: [
      {
        name: 'delivery-test-server',
        configurePreviewServer(s) {
          s.middlewares.use(recordHit);
          s.middlewares.use(fakeApi);
        },
      },
    ],
  });
  baseUrl = server.resolvedUrls?.local[0] ?? '';
  basePath = new URL(baseUrl).pathname;
  expect(basePath).toMatch(/\/$/);
}, 180_000);

test.afterAll(async () => {
  await server?.close();
  server = null;
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

const asset = (path: string) => normalizeAssetPath(path, basePath);

/** How many times the server received each wide file since `from`. */
function wideHits(from = 0, okOnly = false) {
  const counts = new Map<string, number>();
  for (const h of hits.slice(from)) {
    const a = asset(h.path);
    if (!a || !chunk.wideFiles.includes(a)) continue;
    if (okOnly && h.status !== 200) continue;
    counts.set(a, (counts.get(a) ?? 0) + 1);
  }
  return counts;
}

interface Recorded {
  page: Page;
  requested: string[];
  external: string[];
  close: () => Promise<void>;
}

/** Opens a fresh context. Records local asset requests and every external request. */
async function open(
  browser: Browser,
  testInfo: TestInfo,
  kind: 'phone' | 'desktop',
  viewport: { width: number; height: number },
): Promise<Recorded> {
  const phone: BrowserContextOptions =
    testInfo.project.name === 'iphone-13'
      ? { ...devices['iPhone 13'], viewport }
      : { viewport, hasTouch: true };
  const options: BrowserContextOptions = kind === 'phone' ? phone : { viewport };
  const context = await browser.newContext({
    ...options,
    serviceWorkers: 'block',
    proxy: { server: DEAD_PROXY, bypass: '127.0.0.1,localhost' },
  });
  const requested: string[] = [];
  const external: string[] = [];
  context.on('request', (r) => {
    const url = new URL(r.url());
    if (url.origin !== new URL(baseUrl).origin) external.push(r.url());
    const a = asset(r.url());
    if (a) requested.push(a);
  });
  const page = await context.newPage();
  return { page, requested, external, close: () => context.close() };
}

/** Links that make the browser fetch a file before it is imported. */
async function preloadLinks(page: Page) {
  const hrefs = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLLinkElement>(
        'link[rel="modulepreload"], link[rel="preload"], link[rel="prefetch"]',
      ),
      (l) => l.href,
    ),
  );
  return hrefs.map(asset).filter((a): a is string => a !== null);
}

async function expectLayout(page: Page, layout: 'compact' | 'wide') {
  await expect(page.locator('.shell')).toHaveAttribute('data-layout', layout);
}

async function typeAndFocus(page: Page) {
  const field = page.getByPlaceholder(ASSIST_PLACEHOLDER);
  await field.click();
  await field.fill(TYPED);
  await expect(field).toBeFocused();
}

async function expectTypedKept(page: Page) {
  const field = page.getByPlaceholder(ASSIST_PLACEHOLDER);
  await expect(field).toHaveValue(TYPED);
  await expect(field).toBeFocused();
}

const desktopOnly = (testInfo: TestInfo) =>
  test.skip(testInfo.project.name === 'iphone-13', 'masaüstü durumu; WebKit masaüstünde koşar');

test.describe('geniş parçanın gerçek ağ yalıtımı', () => {
  test.describe.configure({ mode: 'default' });

  test('derleme listesinde geniş parça vardır', () => {
    expect(chunk.wideEntryFiles.some((f) => f.endsWith('.js'))).toBe(true);
    expect(chunk.wideEntryFiles.some((f) => f.endsWith('.css'))).toBe(true);
  });

  test('1. 320 px telefon soğuk açılır; geniş parça istenmez, Client Hints olmadan çalışır', async ({
    browser,
  }, testInfo) => {
    const s = await open(browser, testInfo, 'phone', { width: 320, height: 568 });
    try {
      // Client hints are removed from every local request. The server never asks for them either.
      await s.page.route(
        (url) => url.origin === new URL(baseUrl).origin,
        (route) => {
          const headers = Object.fromEntries(
            Object.entries(route.request().headers()).filter(([k]) => !k.startsWith('sec-ch-')),
          );
          return route.continue({ headers });
        },
      );
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'compact');
      await expect(s.page.getByPlaceholder(ASSIST_PLACEHOLDER)).toBeVisible();
      await s.page.getByRole('button', { name: 'Menüyü aç' }).click();
      await expect(s.page.getByRole('button', { name: 'Menüyü kapat' })).toBeVisible();
      await s.page.waitForLoadState('networkidle');

      const audit = evaluateDelivery(chunk, 'compact', {
        requested: s.requested,
        preloaded: await preloadLinks(s.page),
      });
      expect(audit.violations).toEqual([]);
      expect([...wideHits(from)]).toEqual([]);
      const served = hits.slice(from);
      expect(served.some((h) => h.path.startsWith(basePath))).toBe(true);
      for (const h of served) {
        expect(h.clientHints, `${h.path} Client Hints aldı`).toEqual([]);
      }
      const indexHtml = await (await fetch(baseUrl)).text();
      expect(indexHtml).not.toMatch(/accept-ch/i);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('2. telefon sayfayı yeniler; geniş parça ve önyükleme bağlantısı yoktur', async ({
    browser,
  }, testInfo) => {
    const s = await open(browser, testInfo, 'phone', { width: 320, height: 568 });
    try {
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'compact');
      await s.page.reload();
      await expectLayout(s.page, 'compact');
      await s.page.waitForLoadState('networkidle');

      const preloaded = await preloadLinks(s.page);
      expect(preloaded.filter((a) => chunk.wideFiles.includes(a))).toEqual([]);
      const audit = evaluateDelivery(chunk, 'compact', { requested: s.requested, preloaded });
      expect(audit.violations).toEqual([]);
      expect([...wideHits(from)]).toEqual([]);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('3. telefon yatay döner (844 × 390); geniş parça istenmez, metin ve odak korunur', async ({
    browser,
  }, testInfo) => {
    const s = await open(browser, testInfo, 'phone', { width: 390, height: 844 });
    try {
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'compact');
      await typeAndFocus(s.page);

      await s.page.setViewportSize({ width: 844, height: 390 });
      await expectLayout(s.page, 'compact');
      await expectTypedKept(s.page);
      await s.page.waitForLoadState('networkidle');

      const audit = evaluateDelivery(chunk, 'compact', {
        requested: s.requested,
        preloaded: await preloadLinks(s.page),
      });
      expect(audit.violations).toEqual([]);
      expect([...wideHits(from)]).toEqual([]);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('4. masaüstü 1280 px soğuk açılır; geniş parça bir kez istenir', async ({
    browser,
  }, testInfo) => {
    desktopOnly(testInfo);
    const s = await open(browser, testInfo, 'desktop', { width: 1280, height: 800 });
    try {
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'wide');
      // The rail switch comes from the wide chunk. Its presence shows the chunk ran.
      await expect(s.page.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await s.page.waitForLoadState('networkidle');

      const audit = evaluateDelivery(chunk, 'wide', { requested: s.requested, preloaded: [] });
      expect(audit.violations).toEqual([]);
      const served = wideHits(from);
      for (const f of chunk.wideEntryFiles) expect(served.get(f), f).toBe(1);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('5. dar pencere genişler; geniş parça o anda istenir, metin ve odak korunur', async ({
    browser,
  }, testInfo) => {
    desktopOnly(testInfo);
    const s = await open(browser, testInfo, 'desktop', { width: 390, height: 844 });
    try {
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'compact');
      await typeAndFocus(s.page);
      await s.page.waitForLoadState('networkidle');
      expect(s.requested.filter((a) => chunk.wideFiles.includes(a))).toEqual([]);
      expect([...wideHits(from)]).toEqual([]);

      await s.page.setViewportSize({ width: 1280, height: 800 });
      await expectLayout(s.page, 'wide');
      await expect(s.page.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await expectTypedKept(s.page);

      const audit = evaluateDelivery(chunk, 'wide', { requested: s.requested, preloaded: [] });
      expect(audit.violations).toEqual([]);
      const served = wideHits(from);
      for (const f of chunk.wideEntryFiles) expect(served.get(f), f).toBe(1);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('6. kısa masaüstü penceresi (1280 × 480) telefon kabuğunda kalır; geniş parça istenmez', async ({
    browser,
  }, testInfo) => {
    desktopOnly(testInfo);
    const s = await open(browser, testInfo, 'desktop', { width: 1280, height: 480 });
    try {
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'compact');
      await s.page.waitForLoadState('networkidle');

      const audit = evaluateDelivery(chunk, 'compact', {
        requested: s.requested,
        preloaded: await preloadLinks(s.page),
      });
      expect(audit.violations).toEqual([]);
      expect([...wideHits(from)]).toEqual([]);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('7. ikinci açılışta geniş parça önbellekten gelir', async ({ browser }, testInfo) => {
    desktopOnly(testInfo);
    const s = await open(browser, testInfo, 'desktop', { width: 1280, height: 800 });
    try {
      await s.page.goto(baseUrl);
      await expect(s.page.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await s.page.waitForLoadState('networkidle');

      // A second tab in the same context shares the HTTP cache. There is no service worker.
      const second = await s.page.context().newPage();
      const from = hits.length;
      await second.goto(baseUrl);
      await expectLayout(second, 'wide');
      await expect(second.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await second.waitForLoadState('networkidle');
      expect(
        await second.evaluate(() => navigator.serviceWorker?.controller ?? null),
      ).toBeNull();

      // The browser either did not ask at all or got 304 Not Modified. The body never came again.
      expect([...wideHits(from, true)]).toEqual([]);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });
});
