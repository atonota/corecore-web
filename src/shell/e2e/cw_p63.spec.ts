/**
 * CW-P63: the home page claims no pending work without a trusted source.
 * The contract has no pending work endpoint. The page lists the sections the user can open.
 * The mock server delays or fails the permission check through a scenario (`src/mocks/scenarios.ts`).
 */
import type { Locator, Page } from '@playwright/test';

import { isRingShadow, splitShadows } from '../../../tests/setup/odak-gostergesi';
import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

const ZERO_CLAIM = /Bekleyen işiniz yok|no pending work/i;
const HEADING = 'Açabileceğiniz bölümler';
/** The first load builds the shell chunk. On a busy machine it takes longer than 5 seconds. */
const FIRST_LOAD = { timeout: 30_000 };

const useScenario = (page: Page, name: string) =>
  page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    name,
  ] as const);

async function overflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** Text size, the first font family and the overflow of the home body. */
async function expectReadable(page: Page, body: Locator) {
  const sizes = await body.evaluate((root) =>
    [...root.querySelectorAll('p, h2, a, button')].map((el) => {
      const style = getComputedStyle(el);
      return { size: Number.parseFloat(style.fontSize), family: style.fontFamily };
    }),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const { size, family } of sizes) {
    expect(size).toBeGreaterThanOrEqual(14);
    expect(family.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);
}

test('CW-P63-A kaynak yokken sıfır iş iddiası yok, yetkili bağlantı çalışır', async ({ page }) => {
  await page.goto('/');
  const main = page.getByRole('main');
  const list = main.getByRole('list', { name: HEADING });
  await expect(list).toBeVisible(FIRST_LOAD);
  await expect(main.getByRole('heading', { level: 2, name: HEADING })).toBeVisible();
  await expect(main).not.toContainText(ZERO_CLAIM);
  await expect(main).toContainText('Bekleyen işler burada henüz listelenmiyor.');
  await expectReadable(page, main.locator('.shell-body'));
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await list.getByRole('link', { name: 'Genel ayarlar' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test('CW-P63-B erişim denetimi beklerken sıfır iş iddiası yok', async ({ page }) => {
  await useScenario(page, 'erisim-bekliyor');
  await page.goto('/');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('status').filter({ hasText: 'Açabileceğiniz bölümler denetleniyor.' }),
  ).toBeVisible(FIRST_LOAD);
  await expect(main).not.toContainText(ZERO_CLAIM);
  await expect(main.getByRole('list', { name: HEADING })).toHaveCount(0);
});

test('CW-P63-B erişim hatasında yeniden deneme klavyeyle çalışır', async ({
  page,
  browserName,
}) => {
  await useScenario(page, 'erisim-hatasi');
  await page.goto('/');
  const main = page.getByRole('main');
  const alert = main.getByRole('alert').filter({ hasText: 'denetlenemedi' });
  await expect(alert).toBeVisible(FIRST_LOAD);
  await expect(main).not.toContainText(ZERO_CLAIM);
  await expectReadable(page, main.locator('.shell-body'));

  const retry = alert.getByRole('button', { name: 'Yeniden dene' });
  // Keyboard mode starts with Tab. Focus then reaches the button with Tab and Shift+Tab.
  await page.keyboard.press('Tab');
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
  await retry.focus();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(retry).toBeFocused();
  const focus = await retry.evaluate((el) => {
    const style = getComputedStyle(el);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focus.outline).toBe('none');
  expect(splitShadows(focus.shadow).some(isRingShadow)).toBe(false);

  await page.keyboard.press('Enter');
  await expect(main.getByRole('list', { name: HEADING })).toBeVisible();
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect(main).not.toContainText(ZERO_CLAIM);
});

test('CW-P63-C yetkili hesapta yanlış boş durum ve başka şirketin işi görünmez', async ({
  page,
}) => {
  await useScenario(page, 'rol-tenant-admin');
  await page.goto('/');
  const main = page.getByRole('main');
  await expect(main.getByRole('list', { name: HEADING })).toBeVisible(FIRST_LOAD);
  await expect(main).not.toContainText(ZERO_CLAIM);
  // The home page lists sections, not records. No sample record or other company appears.
  await expect(main).not.toContainText(/ORNEK-\d|Örnek veri|Örnek Şirket/);
});
