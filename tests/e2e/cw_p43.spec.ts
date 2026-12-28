/**
 * CW-P43: measurement event bus and three vendor adapters, against a fake vendor (G-135).
 * The fake vendor runs on the panel's own origin in e2e mode: `vite/sahte-satici.ts`.
 * Each test gets its own cookie, so the vendor record holds only that test's requests.
 * No request goes to a real vendor. Firefox is not run.
 */
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';

import { FAKE_VENDOR_COOKIE, FAKE_VENDOR_PATH, type FakeVendorHit } from '../../vite/sahte-satici';
import { expect, test } from '../setup/playwright-fixtures';

const SCENARIO_KEY = 'atonota.mock-senaryo';
const PRODUCT = '/atonota-login';
/** Waits long enough for a loaded CI machine: script load, event and record. */
const POLL = { timeout: 15_000 };

/** Real vendor addresses. A test never reaches them. */
const REAL_VENDORS = /(^|\.)(googletagmanager\.com|google-analytics\.com|yandex\.ru|yandex\.com)$/;

async function prepare(context: BrowserContext, baseURL: string | undefined): Promise<string[]> {
  await context.addCookies([
    { name: FAKE_VENDOR_COOKIE, value: crypto.randomUUID(), url: baseURL ?? 'http://127.0.0.1' },
  ]);
  const real: string[] = [];
  await context.route(
    (url) => REAL_VENDORS.test(url.hostname),
    async (route) => {
      real.push(route.request().url());
      await route.abort('blockedbyclient');
    },
  );
  return real;
}

async function vendorRecord(page: Page): Promise<FakeVendorHit[]> {
  const response = await page.request.get(`${FAKE_VENDOR_PATH}/kayit`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as FakeVendorHit[];
}

const pageViews = (hits: FakeVendorHit[], vendor: string) =>
  hits.filter((h) => h.vendor === vendor && h.event === 'page_view').map((h) => h.route);

/** Opens the product page. By default the mock server has no session either. */
async function openProduct(page: Page, signedOut = true) {
  if (signedOut)
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      SCENARIO_KEY,
      'oturum-kapali',
    ] as const);
  await page.goto(PRODUCT);
  const consent = page.getByRole('region', { name: 'Ölçüm izni' });
  await expect(consent).toBeVisible();
  return consent;
}

async function allowAll(page: Page) {
  const consent = page.getByRole('region', { name: 'Ölçüm izni' });
  for (const name of ['Yandex Metrica', 'Google Analytics 4', 'Google Tag Manager']) {
    await consent.getByRole('checkbox', { name }).check();
  }
  await consent.getByRole('button', { name: 'Seçimi kaydet' }).click();
  await expect(consent.getByRole('status')).toHaveText(/Seçiminiz kaydedildi/);
}

async function openMenuPage(page: Page, name: string) {
  const button = page.getByRole('button', { name: 'Menüyü aç' });
  if (await button.isVisible()) await button.click();
  await page.locator('#shell-drawer').getByRole('link', { name, exact: true }).click();
}

test.describe('CW-P43 ölçüm olay yolu', () => {
  test('CW-P43-A rıza verilmezse sahte satıcıya hiç istek gitmez', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    await openProduct(page);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Ölçüm izni' })).toBeVisible();
    expect(await page.locator('script[data-olcum-saticisi]').count()).toBe(0);
    // The record is read after the page has settled; nothing may arrive late.
    await page.waitForLoadState('networkidle');
    expect(await vendorRecord(page)).toEqual([]);
    expect(real).toEqual([]);
  });

  test('CW-P43-B ziyaretçi iki rota gezer, her rota için tek page_view gider', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    // The product page never needs a session. The mock session is used later by the panel.
    await openProduct(page, false);
    await allowAll(page);
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'ga4'), POLL)
      .toEqual([PRODUCT]);

    // The panel: home page, then another route with in-app navigation.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible();
    await openMenuPage(page, 'Hesap');
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const expected = [PRODUCT, '/', '/account'];
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'ga4'), POLL)
      .toEqual(expected);
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'yandex-metrica'), POLL)
      .toEqual(expected);
    // The tenant's GTM container runs only on the page without a session.
    const hits = await vendorRecord(page);
    expect(pageViews(hits, 'gtm')).toEqual([PRODUCT]);
    expect(hits.filter((h) => h.path === '/gtm.js')).toHaveLength(1);
    // Addresses never reach the vendor: only templates.
    for (const h of hits.filter((x) => x.route)) expect(expected).toContain(h.route);
    expect(real).toEqual([]);
  });

  test('CW-P43-C rıza geri alınınca sahte satıcıya istek gitmez', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    await openProduct(page);
    await allowAll(page);
    // The panel opens in a second tab with the same consent.
    const panel = await context.newPage();
    await panel.goto('/');
    await expect(panel.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible();
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'ga4'), POLL)
      .toEqual([PRODUCT, '/']);

    // The visitor withdraws consent on the product page.
    const consent = page.getByRole('region', { name: 'Ölçüm izni' });
    await consent.getByRole('button', { name: 'Hepsini reddet' }).click();
    await expect(consent.getByRole('status')).toHaveText('Hiçbir ölçüm hizmetine izin vermediniz.');
    for (const name of ['Yandex Metrica', 'Google Analytics 4', 'Google Tag Manager']) {
      await expect(consent.getByRole('checkbox', { name })).not.toBeChecked();
    }
    await expect(panel.locator('script[data-olcum-saticisi]')).toHaveCount(0);
    await expect(page.locator('script[data-olcum-saticisi]')).toHaveCount(0);
    const before = (await vendorRecord(page)).length;

    // After the withdrawal: a route change in the panel and a reload of the product page.
    await openMenuPage(panel, 'Hesap');
    await expect(panel).toHaveURL(/\/account$/);
    await expect(panel.getByRole('heading', { level: 1 })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Ölçüm izni' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await panel.waitForLoadState('networkidle');
    expect((await vendorRecord(page)).length).toBe(before);
    expect(real).toEqual([]);
  });

  test('CW-P43-C panelde rıza geri alınınca sonraki rotada istek gitmez', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    await openProduct(page, false);
    await allowAll(page);
    // The product page's event reaches the vendor before the visitor leaves the page.
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'ga4'), POLL)
      .toEqual([PRODUCT]);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible();
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'ga4'), POLL)
      .toEqual([PRODUCT, '/']);

    const button = page.getByRole('button', { name: 'Menüyü aç' });
    if (await button.isVisible()) await button.click();
    const menu = page.locator('#shell-drawer');
    await menu.getByRole('button', { name: 'Ölçüm iznini geri al' }).click();
    await expect(
      menu.getByRole('status').filter({ hasText: 'Ölçüm izni geri alındı' }),
    ).toBeAttached();
    await expect(menu.getByRole('button', { name: 'Ölçüm iznini geri al' })).toHaveCount(0);
    await expect(page.locator('script[data-olcum-saticisi]')).toHaveCount(0);
    const before = (await vendorRecord(page)).length;

    await menu.getByRole('link', { name: 'Hesap', exact: true }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect((await vendorRecord(page)).length).toBe(before);
    expect(real).toEqual([]);
  });

  test('CW-P43-D aynı olay iki bağdaştırıcıya aynı event_id ile gider', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    await openProduct(page);
    await allowAll(page);
    await expect
      .poll(
        async () => (await vendorRecord(page)).filter((h) => h.event === 'page_view').length,
        POLL,
      )
      .toBe(3);
    const views = (await vendorRecord(page)).filter((h) => h.event === 'page_view');
    expect(new Set(views.map((h) => h.vendor))).toEqual(new Set(['ga4', 'gtm', 'yandex-metrica']));
    const ids = new Set(views.map((h) => h.event_id));
    expect(ids.size).toBe(1);
    expect([...ids][0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(real).toEqual([]);
  });

  test('rıza ekranı satıcı bazında seçim sunar, taşmaz ve erişilebilirdir', async ({
    page,
    context,
    baseURL,
  }) => {
    await prepare(context, baseURL);
    const consent = await openProduct(page);
    await consent.getByRole('checkbox', { name: 'Google Analytics 4' }).check();
    await consent.getByRole('button', { name: 'Seçimi kaydet' }).click();
    await expect(consent.getByRole('status')).toHaveText(/Seçiminiz kaydedildi/);
    await expect
      .poll(async () => pageViews(await vendorRecord(page), 'ga4'), POLL)
      .toEqual([PRODUCT]);
    const hits = await vendorRecord(page);
    expect(hits.filter((h) => h.vendor === 'gtm' || h.path === '/gtm.js')).toEqual([]);
    expect(hits.filter((h) => h.path === '/metrika/tag.js')).toEqual([]);

    // A changed but unsaved choice does not claim to be saved. The old choice still applies.
    await consent.getByRole('checkbox', { name: 'Google Analytics 4' }).uncheck();
    await expect(consent.getByRole('status')).toHaveText(/henüz kaydetmediniz/);
    await consent.getByRole('checkbox', { name: 'Google Analytics 4' }).check();
    await expect(consent.getByRole('status')).toHaveText(/Seçiminiz kaydedildi/);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
