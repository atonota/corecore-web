/**
 * CW-P44: advertising measurement adapters (Google Ads, Meta Pixel, Criteo, AdRoll) browser tests (G-135).
 * Runs in Chromium and WebKit against the same-origin fake vendor (`/__sahte-satici/`). Firefox is not run.
 * Every test uses an isolated session cookie and blocks real vendor domains.
 */
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';

import { expect, test } from '../setup/playwright-fixtures';

interface FakeVendorHit {
  session: string;
  method: string;
  path: string;
  vendor?: string;
  event?: string;
  event_id?: string;
  conversion_id?: string;
  route?: string;
}

const FAKE_VENDOR_PATH = '/__sahte-satici';
const FAKE_VENDOR_COOKIE = 'sahte_satici_oturum';

const SCENARIO_KEY = 'atonota.mock-senaryo';
const PRODUCT_PATH = '/atonota-login';
const DEMO_PURCHASE_PATH = '/_demo/olcum';
const SAMPLE_DOC_NAME = 'FTR-2026-0044';
const POLL = { timeout: 15_000 };
const PAGE_READY = { timeout: 20_000 };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALL_VENDORS = ['google-ads', 'meta-pixel', 'criteo', 'adroll'] as const;

/** Real advertising vendor domains. Browser tests never reach them. */
const REAL_VENDORS =
  /(^|\.)(googletagmanager\.com|google-analytics\.com|googleadservices\.com|googlesyndication\.com|doubleclick\.net|facebook\.net|facebook\.com|criteo\.com|criteo\.net|adroll\.com)$/;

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

const vendorEvents = (hits: FakeVendorHit[], vendor: string, event: string) =>
  hits.filter((h) => h.vendor === vendor && h.event === event);

async function openProduct(page: Page, signedOut = true) {
  if (signedOut) {
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      SCENARIO_KEY,
      'oturum-kapali',
    ] as const);
  }
  await page.goto(PRODUCT_PATH);
  const consent = page.getByRole('region', { name: 'Ölçüm izni' });
  await expect(consent).toBeVisible(PAGE_READY);
  return consent;
}

/** Grants only advertising measurement consent on the product page. */
async function allowMarketingOnly(page: Page) {
  const consent = page.getByRole('region', { name: 'Ölçüm izni' });
  await consent.getByRole('checkbox', { name: 'Reklam ölçümü' }).check();
  await consent.getByRole('button', { name: 'Seçimi kaydet' }).click();
  await expect(consent.getByRole('status')).toHaveText(/Seçiminiz kaydedildi/);
}

async function openMenuPage(page: Page, name: string) {
  const button = page.getByRole('button', { name: 'Menüyü aç' });
  if (await button.isVisible()) await button.click();
  await page.locator('#shell-drawer').getByRole('link', { name, exact: true }).click();
}

test.describe('CW-P44 reklam ölçümü bağdaştırıcıları', () => {
  test('CW-P44-A reklam ölçümü rızası kapalıyken dört satıcıya da istek gitmez', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    const consent = await openProduct(page, false);
    await expect(consent.getByRole('checkbox', { name: 'Reklam ölçümü' })).not.toBeChecked();
    expect(await page.locator('script[data-olcum-saticisi]').count()).toBe(0);

    // Explicitly reject advertising measurement, then navigate and trigger a purchase event.
    await consent.getByRole('button', { name: 'Hepsini reddet' }).click();
    await expect(consent.getByRole('status')).toHaveText('Hiçbir ölçüm hizmetine izin vermediniz.');

    await page.goto(DEMO_PURCHASE_PATH);
    await expect(page.getByRole('button', { name: 'Satın alma olayını tetikle' })).toBeVisible(
      PAGE_READY,
    );
    await page.getByRole('button', { name: 'Satın alma olayını tetikle' }).click();
    await page.waitForLoadState('networkidle');

    expect(await page.locator('script[data-olcum-saticisi]').count()).toBe(0);
    expect(await vendorRecord(page)).toEqual([]);
    expect(real).toEqual([]);
  });

  test('CW-P44-B yalnız reklam ölçümüne izin verilince rota başına tek olay ve satın almada rastgele dönüşüm kimliği gider', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    await openProduct(page, false);
    await allowMarketingOnly(page);

    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(
          async () =>
            vendorEvents(await vendorRecord(page), vendor, 'page_view').map((h) => h.route),
          POLL,
        )
        .toEqual([PRODUCT_PATH]);
    }

    // Navigate through panel routes and trigger purchase on a screen showing sample document FTR-2026-0044.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible(
      PAGE_READY,
    );
    await openMenuPage(page, 'Hesap');
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Hesap' })).toBeVisible(PAGE_READY);
    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(
          async () =>
            vendorEvents(await vendorRecord(page), vendor, 'page_view').map((h) => h.route),
          POLL,
        )
        .toEqual([PRODUCT_PATH, '/', '/account']);
    }

    await page.goto(DEMO_PURCHASE_PATH);
    const trigger = page.getByRole('button', { name: 'Satın alma olayını tetikle' });
    await expect(trigger).toBeVisible(PAGE_READY);
    await expect(page.getByText(SAMPLE_DOC_NAME)).toBeVisible();
    await trigger.click();

    const expectedRoutes = [PRODUCT_PATH, '/', '/account', DEMO_PURCHASE_PATH];
    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(
          async () =>
            vendorEvents(await vendorRecord(page), vendor, 'page_view').map((h) => h.route),
          POLL,
        )
        .toEqual(expectedRoutes);
      await expect
        .poll(async () => vendorEvents(await vendorRecord(page), vendor, 'purchase').length, POLL)
        .toBe(1);
    }

    const hits = await vendorRecord(page);
    const purchases = hits.filter((h) => h.event === 'purchase');
    expect(purchases).toHaveLength(4);
    expect(new Set(purchases.map((h) => h.vendor))).toEqual(new Set(ALL_VENDORS));

    const conversionIds = new Set(purchases.map((h) => h.conversion_id));
    expect(conversionIds.size).toBe(1);
    const [conversionId] = [...conversionIds];
    expect(conversionId).toMatch(UUID_V4);
    expect(conversionId).not.toContain(SAMPLE_DOC_NAME);
    expect(JSON.stringify(hits)).not.toContain(SAMPLE_DOC_NAME);
    expect(real).toEqual([]);
  });

  test('CW-P44-C ürün sayfasında veya panelde rıza geri alınınca sonraki rotada dört satıcıya da istek gitmez', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    await openProduct(page, false);
    await allowMarketingOnly(page);

    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(async () => vendorEvents(await vendorRecord(page), vendor, 'page_view').length, POLL)
        .toBe(1);
    }

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible(
      PAGE_READY,
    );
    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(async () => vendorEvents(await vendorRecord(page), vendor, 'page_view').length, POLL)
        .toBe(2);
    }

    // Withdraw consent inside the panel sidebar footer.
    const menuButton = page.getByRole('button', { name: 'Menüyü aç' });
    if (await menuButton.isVisible()) await menuButton.click();
    const drawer = page.locator('#shell-drawer');
    await drawer.getByRole('button', { name: 'Ölçüm iznini geri al' }).click();
    await expect(
      drawer.getByRole('status').filter({ hasText: 'Ölçüm izni geri alındı' }),
    ).toBeAttached();
    await expect(page.locator('script[data-olcum-saticisi]')).toHaveCount(0);

    const beforeCount = (await vendorRecord(page)).length;

    // Subsequent route changes and purchase trigger must send zero vendor requests.
    await drawer.getByRole('link', { name: 'Hesap', exact: true }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible(PAGE_READY);
    await page.goto(DEMO_PURCHASE_PATH);
    await expect(page.getByRole('button', { name: 'Satın alma olayını tetikle' })).toBeVisible(
      PAGE_READY,
    );
    await page.getByRole('button', { name: 'Satın alma olayını tetikle' }).click();
    await page.waitForLoadState('networkidle');

    expect((await vendorRecord(page)).length).toBe(beforeCount);
    expect(real).toEqual([]);
  });

  test('rıza ve deneme ekranı satıcı bazında da seçim sunar, 320 px genişlikte taşmaz ve erişilebilirdir', async ({
    page,
    context,
    baseURL,
  }) => {
    await prepare(context, baseURL);
    const consent = await openProduct(page, false);

    // Selecting one vendor marks the purpose checkbox as mixed ("indeterminate") and loads only that vendor.
    await consent.getByRole('checkbox', { name: 'Meta Pixel' }).check();
    await expect(consent.getByRole('checkbox', { name: 'Reklam ölçümü' })).toHaveAttribute(
      'aria-checked',
      'mixed',
    );
    await expect(consent).toMatchAriaSnapshot(`
      - region "Ölçüm izni":
        - heading "Ölçüm izni" [level=2]
        - group "İzin verdiğiniz ölçüm seçimini yapın":
          - checkbox "Reklam ölçümü" [checked=mixed]
          - group "Reklam ölçümü":
            - checkbox "Google Ads"
            - checkbox "Meta Pixel" [checked]
            - checkbox "Criteo"
            - checkbox "AdRoll"
    `);
    await consent.getByRole('button', { name: 'Seçimi kaydet' }).click();
    await expect(consent.getByRole('status')).toHaveText(/Seçiminiz kaydedildi/);

    await expect
      .poll(
        async () => vendorEvents(await vendorRecord(page), 'meta-pixel', 'page_view').length,
        POLL,
      )
      .toBe(1);
    const hits = await vendorRecord(page);
    expect(hits.filter((h) => h.vendor && h.vendor !== 'meta-pixel')).toEqual([]);

    const productOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(productOverflow).toBeLessThanOrEqual(0);
    const productAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(productAxe.violations).toEqual([]);

    await page.goto(DEMO_PURCHASE_PATH);
    await expect(page.getByRole('button', { name: 'Satın alma olayını tetikle' })).toBeVisible(
      PAGE_READY,
    );
    const ddMargin = await page
      .locator('.olcum-demo-row dd')
      .first()
      .evaluate((el) => getComputedStyle(el).marginInlineStart);
    expect(ddMargin).toBe('0px');
    const demoOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(demoOverflow).toBeLessThanOrEqual(0);
    const demoAxe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(demoAxe.violations).toEqual([]);

    // WCAG 1.4.4: 200% root text scaling without horizontal overflow or lost controls.
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(page.getByRole('button', { name: 'Satın alma olayını tetikle' })).toBeVisible();
    const scaledDemoOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(scaledDemoOverflow).toBeLessThanOrEqual(0);

    await page.goto(PRODUCT_PATH);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(page.getByRole('region', { name: 'Ölçüm izni' })).toBeVisible(PAGE_READY);
    const scaledProductOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(scaledProductOverflow).toBeLessThanOrEqual(0);
  });

  test('aynı oturumda rıza geri alınıp yeniden verilince kuyruklar ikiye katlanmaz ve tek olay gider', async ({
    page,
    context,
    baseURL,
  }) => {
    const real = await prepare(context, baseURL);
    const consent = await openProduct(page, false);
    await allowMarketingOnly(page);

    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(async () => vendorEvents(await vendorRecord(page), vendor, 'page_view').length, POLL)
        .toBe(1);
    }

    // Revoke and re-grant on the same page without reloading.
    await consent.getByRole('button', { name: 'Hepsini reddet' }).click();
    await expect(consent.getByRole('status')).toHaveText('Hiçbir ölçüm hizmetine izin vermediniz.');
    await expect(page.locator('script[data-olcum-saticisi]')).toHaveCount(0);

    await allowMarketingOnly(page);
    for (const vendor of ALL_VENDORS) {
      await expect(page.locator(`script[data-olcum-saticisi="${vendor}"]`)).toHaveCount(1);
    }

    // Navigate to the purchase screen and trigger one purchase: each vendor must receive 1 page_view and 1 purchase.
    await page.goto(DEMO_PURCHASE_PATH);
    const trigger = page.getByRole('button', { name: 'Satın alma olayını tetikle' });
    await expect(trigger).toBeVisible(PAGE_READY);
    await trigger.click();

    for (const vendor of ALL_VENDORS) {
      await expect
        .poll(
          async () =>
            vendorEvents(await vendorRecord(page), vendor, 'page_view').filter(
              (h) => h.route === DEMO_PURCHASE_PATH,
            ).length,
          POLL,
        )
        .toBe(1);
      await expect
        .poll(async () => vendorEvents(await vendorRecord(page), vendor, 'purchase').length, POLL)
        .toBe(1);
    }
    expect(real).toEqual([]);
  });

  test('zorlanmış renkler kipinde onay kutusu durumları ayrılır ve klavye odağı tek gösterge çizer', async ({
    page,
    context,
    baseURL,
  }) => {
    await prepare(context, baseURL);
    const consent = await openProduct(page);

    // Normal mode: keyboard focus on `.product-button` draws a flat `::before` bar inset by `--radius`.
    await page.keyboard.press('Tab');
    const saveButton = consent.getByRole('button', { name: 'Seçimi kaydet' });
    await saveButton.focus();
    const beforeBar = await saveButton.evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return { left: s.left, right: s.right, height: s.height };
    });
    expect(beforeBar.left).toBe('5px');
    expect(beforeBar.right).toBe('5px');
    expect(Number.parseFloat(beforeBar.height)).toBeGreaterThan(0);

    // Forced-colors mode (`forced-colors: active` is supported in Chromium).
    const browserName = page.context().browser()?.browserType().name();
    if (browserName === 'chromium') {
      await page.emulateMedia({ forcedColors: 'active' });
      const purposeBox = consent.getByRole('checkbox', { name: 'Reklam ölçümü' });
      const metaBox = consent.getByRole('checkbox', { name: 'Meta Pixel' });

      const uncheckedStyle = await purposeBox.evaluate((el) => {
        const s = getComputedStyle(el);
        return `${s.backgroundColor}|${s.paddingTop}|${s.paddingLeft}`;
      });

      await metaBox.check();
      const mixedStyle = await purposeBox.evaluate((el) => {
        const s = getComputedStyle(el);
        return `${s.backgroundColor}|${s.paddingTop}|${s.paddingLeft}`;
      });
      const checkedStyle = await metaBox.evaluate((el) => {
        const s = getComputedStyle(el);
        return `${s.backgroundColor}|${s.paddingTop}|${s.paddingLeft}`;
      });

      expect(mixedStyle).not.toBe(uncheckedStyle);
      expect(checkedStyle).not.toBe(uncheckedStyle);
      expect(mixedStyle).not.toBe(checkedStyle);

      // `.check()` dispatches pointer events, so press Tab to re-activate keyboard focus mode.
      await page.keyboard.press('Tab');
      await purposeBox.focus();
      await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
      const focusStyles = await purposeBox.evaluate((el) => {
        const box = getComputedStyle(el);
        const label = el.nextElementSibling ? getComputedStyle(el.nextElementSibling) : null;
        return {
          outlineStyle: box.outlineStyle,
          labelDecoration: label?.textDecorationLine ?? '',
        };
      });
      expect(focusStyles.outlineStyle).toBe('solid');
      expect(focusStyles.labelDecoration).toBe('none');
    }
  });

  test('dar ray görünümünde klavyeyle rıza geri alınınca odak görünür denetimde kalır ve görsel onay çıkar', async ({
    page,
    context,
    baseURL,
  }) => {
    await prepare(context, baseURL);
    await openProduct(page, false);
    await allowMarketingOnly(page);

    await page.addInitScript(() => window.localStorage.setItem('atonota.shell.sidebar', 'rail'));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible(
      PAGE_READY,
    );

    const menuButton = page.getByRole('button', { name: 'Menüyü aç' });
    const isCompact = await menuButton.isVisible();
    if (isCompact) await menuButton.click();

    const drawer = page.locator('#shell-drawer');
    if (!isCompact) {
      await expect(drawer.locator('.shell-foot')).toHaveAttribute('data-rail', 'true', PAGE_READY);
    }
    const withdrawBtn = drawer.getByRole('button', { name: 'Ölçüm iznini geri al' });
    await expect(withdrawBtn).toBeVisible(PAGE_READY);

    await page.keyboard.press('Tab');
    await withdrawBtn.focus();
    await page.keyboard.press('Enter');

    await expect(withdrawBtn).toHaveCount(0);
    const activeInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return {
        tag: el?.tagName ?? '',
        inVh: Boolean(el?.closest('.shell-vh')),
        visible: Boolean(el && el.getBoundingClientRect().width > 0),
      };
    });
    expect(activeInfo.inVh).toBe(false);
    expect(activeInfo.visible).toBe(true);

    if (!isCompact) {
      await expect(
        page
          .locator('.ant-message')
          .getByText('Ölçüm izni geri alındı. Ölçüm hizmetlerine artık istek gitmez.'),
      ).toBeVisible();
    }

    const axe = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
  });
});
