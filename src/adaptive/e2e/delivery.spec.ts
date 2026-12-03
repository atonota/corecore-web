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
import {
  MENU_READABLE_DOCTYPES,
  sampleBootstrap,
  sampleDocTypeMeta,
  sampleLeaveRequestContext,
} from '../../mocks/fixtures';
import {
  classifyWideChunk,
  evaluateDelivery,
  normalizeAssetPath,
  type ViteManifest,
  type WideChunkClassification,
} from '../manifest';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const PROJECTS = ['chromium-desktop', 'webkit-desktop', 'iphone-13'];
const COMMAND_PLACEHOLDER = 'Bir şey sorun ya da / yazın';
const TYPED = 'Örnek metin korunur';
/** The new leave request form. The address is `LEAVE_PATHS.create` in `src/modules/registry.ts`. */
const LEAVE_FORM_PATH = 'hr/new';
const LEAVE_NOTE_LABEL = 'Açıklama';
/** Hints Chromium sends without being asked. */
const CHROMIUM_DEFAULT_HINTS = ['sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform'];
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

/**
 * The API answers the shell and the leave form need to open. Other API calls get an empty answer.
 * The account is a tenant account, as in the mock server (`src/mocks/handlers.ts`):
 * the customer list answers 403, and only the menu types are readable.
 */
function fakeApi(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '', 'http://127.0.0.1');
  const path = url.pathname;
  if (!path.startsWith('/api/')) {
    next();
    return;
  }
  res.setHeader('content-type', 'application/json');
  const doctype = url.searchParams.get('doctype') ?? '';
  const schemaCall = path.endsWith('platform_core.api.meta.get_doctype');
  if (
    path.endsWith('platform_core.api.reseller.list_customers') ||
    (schemaCall && !MENU_READABLE_DOCTYPES.includes(doctype))
  ) {
    res.statusCode = 403;
    res.end(JSON.stringify({ exc_type: 'PermissionError' }));
    return;
  }
  const message = path.endsWith('frappe.auth.get_logged_user')
    ? sampleBootstrap.user.name
    : path.endsWith('platform_core.api.shell.get_bootstrap')
      ? sampleBootstrap
      : schemaCall
        ? { ...sampleDocTypeMeta, schema: { ...sampleDocTypeMeta.schema, name: doctype } }
        : path.endsWith('hrms_tr.api.get_leave_request_context')
          ? sampleLeaveRequestContext
          : {};
  res.end(JSON.stringify({ message }));
}

/** Records each request the server receives, with its final status. */
function recordHit(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const path = (req.url ?? '').split('?')[0] ?? '';
  const clientHints = Object.keys(req.headers).filter((h) => h.startsWith('sec-ch-'));
  // Files under `assets/` carry a content hash in their name. A new build gives a new name.
  // So the test server marks them as never changing, as a static host does for hashed files.
  if (path.startsWith(`${basePath}assets/`)) {
    res.setHeader('cache-control', 'public, max-age=31536000, immutable');
  }
  res.on('finish', () => hits.push({ path, status: res.statusCode, clientHints }));
  next();
}

// A Playwright hook requires its first argument to be destructured.
// eslint-disable-next-line no-empty-pattern
test.beforeAll(async ({}, testInfo) => {
  test.skip(!PROJECTS.includes(testInfo.project.name), 'test kendi görünümlerini kurar');
  // The production build takes a few seconds. The default hook limit is too short on a busy machine.
  test.setTimeout(180_000);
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
});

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

/** The command box is in the sidebar. On a phone the sidebar is a drawer behind the open-menu button. */
async function openCommandBox(page: Page) {
  const field = page.getByPlaceholder(COMMAND_PLACEHOLDER);
  if (!(await field.isVisible())) await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await expect(field).toBeVisible();
  return field;
}

async function typeAndFocus(page: Page) {
  const field = await openCommandBox(page);
  await field.click();
  await field.fill(TYPED);
  await expect(field).toBeFocused();
}

async function expectTypedKept(page: Page) {
  const field = page.getByPlaceholder(COMMAND_PLACEHOLDER);
  await expect(field).toHaveValue(TYPED);
  await expect(field).toBeFocused();
}

/**
 * A field of the page content. Both shells show it, so it must survive a shell change.
 * The command box does not fit here: the wide sidebar has no command field (mock-up AJA-880).
 */
async function typeInLeaveNote(page: Page) {
  const field = page.getByRole('textbox', { name: LEAVE_NOTE_LABEL });
  await field.click();
  await field.fill(TYPED);
  await expect(field).toBeFocused();
  // A marker on the element shows that the element itself was not rebuilt.
  await field.evaluate((el) => el.setAttribute('data-kept', 'yes'));
}

async function expectLeaveNoteKept(page: Page) {
  const field = page.getByRole('textbox', { name: LEAVE_NOTE_LABEL });
  await expect(field).toHaveValue(TYPED);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('data-kept', 'yes');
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
    browserName,
  }, testInfo) => {
    // WebKit sends no client hints, so WebKit and iPhone 13 show the flow without them.
    // Chromium always sends three low-entropy hints. The server never asks for more with Accept-CH.
    const allowedHints = browserName === 'chromium' ? CHROMIUM_DEFAULT_HINTS : [];
    const s = await open(browser, testInfo, 'phone', { width: 320, height: 568 });
    try {
      const from = hits.length;
      await s.page.goto(baseUrl);
      await expectLayout(s.page, 'compact');
      // Basic flow: the drawer opens and the command box takes text.
      await typeAndFocus(s.page);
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
        const extra = h.clientHints.filter((name) => !allowedHints.includes(name));
        expect(extra, `${h.path} istenmeyen Client Hints aldı`).toEqual([]);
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
      // The form is page content. It stays on screen in both shells.
      await s.page.goto(new URL(LEAVE_FORM_PATH, baseUrl).href);
      await expectLayout(s.page, 'compact');
      await typeInLeaveNote(s.page);
      await s.page.waitForLoadState('networkidle');
      expect(s.requested.filter((a) => chunk.wideFiles.includes(a))).toEqual([]);
      expect([...wideHits(from)]).toEqual([]);

      await s.page.setViewportSize({ width: 1280, height: 800 });
      await expectLayout(s.page, 'wide');
      await expect(s.page.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await expectLeaveNoteKept(s.page);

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

      // The same tab opens the panel again. There is no service worker.
      const second = s.page;
      await second.goto('about:blank');
      const from = hits.length;
      await second.goto(baseUrl);
      await expectLayout(second, 'wide');
      await expect(second.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await second.waitForLoadState('networkidle');
      expect(await second.evaluate(() => navigator.serviceWorker?.controller ?? null)).toBeNull();

      // The browser either did not ask at all or got 304 Not Modified. The body never came again.
      expect([...wideHits(from, true)]).toEqual([]);
      expect(s.external).toEqual([]);
    } finally {
      await s.close();
    }
  });
});
