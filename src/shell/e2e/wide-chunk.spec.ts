// Wide-screen chunk delivery (AJA-3667, design document AJA-3605 section 3).
// Phones never request the chunk. Wide screens load it after the first paint.
// Before the chunk arrives and when it fails, the submenu still opens with click and keyboard.
import type { Page, Route } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const DEMO = '/_demo/shell';
const WIDE_ASSET = /\/assets\/wide-[^/]+\.(js|css)(\?|$)/;

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

test('telefon geniş parçayı indirmez', async ({ page }) => {
  test.skip(!isCompact(page), 'yalnız telefon kabuğu');
  const requested: string[] = [];
  page.on('request', (r) => {
    if (WIDE_ASSET.test(r.url())) requested.push(r.url());
  });
  await page.goto(DEMO);
  await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'compact');
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await page.getByRole('button', { name: 'Satış', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Satış' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requested).toEqual([]);
});

test.describe('geniş ekran', () => {
  test.beforeEach(({ page }) => {
    test.skip(isCompact(page), 'yalnız geniş ekran kabuğu');
  });

  test('geniş parça yüklenir; rail anahtarı ve sağ panel çalışır', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (r) => {
      if (WIDE_ASSET.test(r.url())) requested.push(r.url());
    });
    await page.goto(DEMO);
    const toggle = page.getByRole('button', { name: 'Dar görünüme geç' });
    await expect(toggle).toBeVisible();
    expect(requested.some((u) => u.includes('.js'))).toBe(true);
    expect(requested.some((u) => u.includes('.css'))).toBe(true);

    await page.getByRole('button', { name: 'Satış', exact: true }).click();
    const fly = page.getByRole('group', { name: 'Satış' });
    await expect(fly).toHaveAttribute('data-float', 'true');
    await expect(fly).toHaveCSS('position', 'fixed');
    await expect(fly).toHaveAttribute('data-placed', 'true');
    await expect(fly).toBeVisible();
    await page.keyboard.press('Escape');

    const aside = page.locator('.shell-aside');
    const solidWidth = (await aside.boundingBox())?.width ?? 0;
    await toggle.click();
    await expect(page.locator('.shell-sb')).toHaveAttribute('data-variant', 'rail');
    await expect.poll(async () => (await aside.boundingBox())?.width ?? 0).toBeLessThan(solidWidth);
  });

  test.describe('ağ denetimi', () => {
    // The mock server's service worker passes chunk requests on. Playwright routes those
    // requests only with PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS=1 (Chromium only).
    test.beforeEach(({ browserName }) => {
      test.skip(
        browserName !== 'chromium' || !process.env['PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS'],
        'servis işçisi isteği yalnız Chromium ve deneysel anahtarla yönlendirilir',
      );
    });

    test('parça gelmeden alt menü tıklama ve klavyeyle açılır; açık menü korunur', async ({
      page,
    }) => {
      const held: Route[] = [];
      await page.context().route(WIDE_ASSET, (route) => void held.push(route));
      await page.goto(DEMO);
      await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'wide');
      await expect.poll(() => held.length).toBeGreaterThan(0);

      const parent = page.getByRole('button', { name: 'Satış', exact: true });
      await parent.click();
      const fly = page.getByRole('group', { name: 'Satış' });
      await expect(fly).toBeVisible();
      await expect(fly).not.toHaveAttribute('data-float', 'true');
      await parent.click();
      await expect(parent).toHaveAttribute('aria-expanded', 'false');

      await parent.press('ArrowRight');
      await expect(fly).toBeVisible();
      await expect(fly.getByRole('link').first()).toBeFocused();
      await expect(page.getByRole('button', { name: 'Dar görünüme geç' })).toHaveCount(0);

      await page.context().unroute(WIDE_ASSET);
      for (const r of held) await r.continue();
      await expect(page.getByRole('button', { name: 'Dar görünüme geç' })).toBeVisible();
      await expect(fly).toHaveAttribute('data-float', 'true');
      await expect(fly.getByRole('link').first()).toBeFocused();
    });

    test('parça yüklenemezse kabuk çalışmaya devam eder', async ({ page }) => {
      await page.context().route(WIDE_ASSET, (route) => route.abort());
      await page.goto(DEMO);
      await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'wide');
      await page.waitForLoadState('networkidle');
      const parent = page.getByRole('button', { name: 'Satış', exact: true });
      await parent.click();
      await expect(page.getByRole('group', { name: 'Satış' })).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Dar görünüme geç' })).toHaveCount(0);
      await page.getByRole('group', { name: 'Satış' }).getByRole('link').first().click();
      await expect(page).not.toHaveURL(new RegExp(`${DEMO}/?$`));
    });
  });
});
