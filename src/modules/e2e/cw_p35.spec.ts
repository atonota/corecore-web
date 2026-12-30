// CW-P35 (G-96): the "Site and plan" page with real plan data, in the browser.
// The e2e build turns the live plan setting on. The mock server stands in for Press
// (`src/mocks/press-plans.ts`). The real Press server is never reached and no payment is taken.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Request } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

const CHECKOUT = /press_tr\.api\.billing\.start_plan_checkout$/;
const STOP = /press_tr\.renewal\.stop_renewal$/;

async function useScenario(page: Page, scenario: string) {
  await page.addInitScript(
    (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
    scenario,
  );
}

function record(page: Page, pattern: RegExp): Request[] {
  const seen: Request[] = [];
  page.on('request', (request) => {
    if (pattern.test(new URL(request.url()).pathname)) seen.push(request);
  });
  return seen;
}

async function expectReadable(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  const sizes = await page.locator('.module-page').evaluate((root) =>
    Array.from(root.querySelectorAll('p, h1, h2, h3, dt, dd, a, button, label span'))
      .filter((element) => element.getBoundingClientRect().width > 0)
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
  );
  expect(sizes.length).toBeGreaterThan(0);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  const font = await page
    .locator('.module-page')
    .evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
}

async function openPreview(page: Page) {
  await page.goto('/site-plan');
  const card = page.getByRole('article', { name: 'İşletme' });
  // The first start of the mock server can be slow.
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: /Bu planı seç/ }).click();
  const preview = page.getByRole('region', { name: 'Plan değişikliği önizlemesi' });
  await expect(preview).toBeVisible();
  return preview;
}

test('CW-P35: plans and the current subscription come from Press', async ({ page }) => {
  await page.goto('/site-plan');
  await expect(page.getByRole('article', { name: 'Başlangıç' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('article', { name: 'İşletme' })).toBeVisible();
  const current = page.getByRole('region', { name: 'Geçerli abonelik' });
  await expect(current).toContainText('Başlangıç');
  await expect(current).toContainText('26 Ocak 2027');
  await expect(current).toContainText('aylık');
  await expect(page.getByText('Plan ayrıntıları henüz bağlı değil.')).toHaveCount(0);
  // The customer never sees the internal plan identity.
  await expect(page.locator('.module-page')).not.toContainText('press-tr-');
  await expectReadable(page);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('CW-P35-A: the preview shows first and no request goes without confirmation', async ({
  page,
}) => {
  const checkout = record(page, CHECKOUT);
  const preview = await openPreview(page);
  await expect(preview).toContainText('Başlangıç');
  await expect(preview).toContainText('İşletme');
  await expect(preview).not.toContainText('press-tr-');
  await expect(preview.getByRole('heading', { name: 'Plan değişikliği önizlemesi' })).toBeFocused();
  await expect(preview.getByRole('link', { name: 'Mesafeli satış sözleşmesi' })).toHaveAttribute(
    'href',
    /^https:\/\//,
  );
  await expect(preview).toContainText('Fiyat farkı');
  await expect(preview).toContainText('+');
  await expect(preview).toContainText('26 Ocak 2027');
  const confirm = preview.getByRole('button', { name: 'Onayla ve ödemeyi başlat' });
  await expect(confirm).toBeDisabled();
  await expectReadable(page);
  expect(checkout).toHaveLength(0);
  // The keyboard reaches the box and the confirm button. After confirmation one request goes.
  await preview.getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText('Ödeme onaylandı. Planınız artık İşletme.')).toBeVisible();
  expect(checkout).toHaveLength(1);
  expect(checkout[0]?.headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByRole('region', { name: 'Geçerli abonelik' })).toContainText('İşletme');
});

test('CW-P35-B: a failed payment is written and the plan does not look changed', async ({
  page,
}) => {
  await useScenario(page, 'odeme-basarisiz');
  const preview = await openPreview(page);
  await preview.getByRole('checkbox').check();
  await preview.getByRole('button', { name: 'Onayla ve ödemeyi başlat' }).click();
  await expect(
    page.getByText('Ödeme başarısız oldu. Planınız değişmedi. Yeniden deneyebilirsiniz.'),
  ).toBeVisible();
  const current = page.getByRole('region', { name: 'Geçerli abonelik' });
  await expect(current).toContainText('Başlangıç');
  await expect(current).not.toContainText('İşletme');
  await expectReadable(page);
});

test('CW-P35-C: after confirmation the end date of the subscription shows', async ({ page }) => {
  const stop = record(page, STOP);
  await page.goto('/site-plan');
  await page.getByRole('button', { name: 'Yenilemeyi durdur' }).click({ timeout: 15_000 });
  const confirm = page.getByRole('group', { name: 'Yenileme durdurulsun mu?' });
  await expect(confirm).toBeVisible();
  expect(stop).toHaveLength(0);
  await confirm.getByRole('button', { name: 'Durdurmayı onayla' }).click();
  await expect(page.getByText('Aboneliğiniz 26 Ocak 2027 tarihinde biter.')).toBeVisible();
  expect(stop).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Yenilemeyi durdur' })).toHaveCount(0);
});

test('CW-P35-D: in ru-RU at 320 px the price and the date follow the language', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const tag = ['ru', 'RU'].join('-');
  await page.goto(`/_demo/site-plan?lang=${tag}`);
  // The text language of the demo comes from the app. The format follows the full tag.
  const current = page.locator('.module-page');
  await expect(page.getByRole('article').first()).toBeVisible({ timeout: 15_000 });
  const expected = await page.evaluate(
    (locale) => ({
      date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
        Date.UTC(2027, 0, 26),
      ),
      price: new Intl.NumberFormat(locale, { style: 'currency', currency: 'TRY' }).format(499),
    }),
    tag,
  );
  await expect(current).toContainText(expected.date);
  await expect(current).toContainText(expected.price);
  // The date carries Cyrillic letters. The page font stack has a Cyrillic face (CW-P6).
  expect(expected.date).toMatch(/[Ѐ-ӿ]/);
  await expectReadable(page);
});

test('CW-P35: the preview and the payment notice fit 320 px in Turkish', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const fits = async (box: Locator) => {
    await expect(box).toBeVisible();
    const size = await box.evaluate((element) => ({
      inner: element.clientWidth,
      outer: element.scrollWidth,
      right: element.getBoundingClientRect().right,
    }));
    expect(size.outer).toBeLessThanOrEqual(size.inner);
    expect(size.right).toBeLessThanOrEqual(320);
  };
  const preview = await openPreview(page);
  await fits(preview);
  await expectReadable(page);
  await preview.getByRole('checkbox').check();
  await preview.getByRole('button', { name: 'Onayla ve ödemeyi başlat' }).click();
  await expect(page.getByText('Ödeme onaylandı. Planınız artık İşletme.')).toBeVisible();
  await fits(page.locator('.module-stack[aria-live="polite"]').last());
  await expectReadable(page);
});
