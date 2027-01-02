// CW-P34: the invoices page in the live menu, in the browser.
// The e2e build turns the live invoice setting on. The mock server stands in for Press.
// The real Press server is never reached.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

const PRESS = 'https://press.example.test';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function useScenario(page: Page, scenario: string) {
  await page.addInitScript(
    (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
    scenario,
  );
}

/** Opens the menu. On a phone the menu is in a drawer. */
async function openMenu(page: Page) {
  await page.goto('/');
  await expect(page.locator('.shell')).toBeVisible();
  if (isCompact(page)) {
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
    await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
  }
}

async function expectReadable(page: Page, root = '.module-page') {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  const sizes = await page.locator(root).evaluate((element) =>
    Array.from(element.querySelectorAll('p, h1, h2, dt, dd, th, td, a, button, li span'))
      .filter((child) => child.getBoundingClientRect().width > 0)
      .map((child) => Number.parseFloat(getComputedStyle(child).fontSize)),
  );
  expect(sizes.length).toBeGreaterThan(0);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  const font = await page.locator(root).evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
}

test('CW-P34-A: fatura yetkisi olmayan kişi menüde fatura bağlantısını görmez', async ({
  page,
}) => {
  await useScenario(page, 'fatura-yetkisi-yok');
  await openMenu(page);
  // The menu is ready once a permission-free link is drawn.
  await expect(
    page.locator('.shell-sb').getByRole('link', { name: 'Hesap', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.shell-sb').getByRole('link', { name: 'Faturalar' })).toHaveCount(0);
});

test('fatura yetkisi olan kişi sayfayı menüden açar', async ({ page }) => {
  await openMenu(page);
  await page.locator('.shell-sb').getByRole('link', { name: 'Faturalar' }).click();
  await expect(page).toHaveURL(/\/billing$/);
  await expect(page.getByRole('region', { name: 'Yaklaşan fatura' })).toContainText(
    'INV-2026-0013',
  );
  await expect(page.getByRole('region', { name: 'Faturalar' })).toContainText('INV-2026-0012');
  await expectReadable(page);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('CW-P34-B ve C: telefonda faturaya dokununca %80 pencere açılır, PDF bağlantısı ve iki tutar görünür', async ({
  page,
}) => {
  test.skip(!isCompact(page), 'yalnız telefon görünümü');
  await openMenu(page);
  await page.locator('.shell-sb').getByRole('link', { name: 'Faturalar' }).click();
  const list = page.getByRole('list', { name: 'Faturalar' });
  const row = list.getByRole('button', { name: /INV-2026-0012/ });
  if ((await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)) === true) {
    await row.tap();
  } else {
    await row.click();
  }
  const sheet = page.getByRole('dialog', { name: 'INV-2026-0012 numaralı fatura' });
  await expect(sheet).toBeVisible();
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const ratio = await sheet.evaluate(
    (element) => element.getBoundingClientRect().height / window.innerHeight,
  );
  expect(ratio).toBeGreaterThan(0.78);
  expect(ratio).toBeLessThan(0.82);
  const bottom = await sheet.evaluate((element) =>
    Math.abs(element.getBoundingClientRect().bottom - window.innerHeight),
  );
  expect(bottom).toBeLessThan(1);

  await expect(sheet.getByRole('link', { name: 'PDF dosyasını indir' })).toHaveAttribute(
    'href',
    `${PRESS}/api/method/press.saas.api.billing.download_invoice?name=INV-2026-0012`,
  );
  // CW-P34-C: the amount without VAT and the amount with VAT are separate.
  const amount = (label: string) =>
    sheet.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('+ dd');
  await expect(amount('KDV hariç')).toContainText('1.000,00');
  await expect(amount('KDV')).toContainText('200,00');
  await expect(amount('KDV dahil')).toContainText('1.200,00');
  await expectReadable(page, '.atonota-sheet');
  expect((await new AxeBuilder({ page }).include('.atonota-sheet').analyze()).violations).toEqual(
    [],
  );

  // Escape closes the sheet and the focus returns to the row.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('hareket azaltıldığında pencere hareket etmeden açılır', async ({ page }) => {
  test.skip(!isCompact(page), 'yalnız telefon görünümü');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/billing');
  await page.getByRole('list', { name: 'Faturalar' }).getByRole('button').first().click();
  const sheet = page.locator('.atonota-sheet');
  await expect(sheet).toBeVisible();
  const duration = await sheet.evaluate((element) => getComputedStyle(element).animationDuration);
  expect(Number.parseFloat(duration)).toBe(0);
});

test('geniş ekranda faturalar tablodur ve tablo kendi kutusunda kayar', async ({ page }) => {
  test.skip(isCompact(page), 'yalnız geniş görünüm');
  await page.goto('/billing');
  const table = page.getByRole('table', { name: 'Faturalar' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'KDV hariç' })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'KDV dahil' })).toBeVisible();
  await expect(
    table.getByRole('row', { name: /INV-2026-0011/ }).getByRole('link', {
      name: 'PDF dosyasını indir',
    }),
  ).toHaveAttribute(
    'href',
    `${PRESS}/api/method/press.saas.api.billing.download_invoice?name=INV-2026-0011`,
  );
  await expectReadable(page);
});
