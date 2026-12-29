import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * G-93 status parts of the shell: offline notice, unread notification counter and global search.
 * The tests run on every project. The 320 CSS px project is the acceptance width.
 */
const SCENARIO_KEY = 'atonota.mock-senaryo';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function noPageOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'page does not scroll sideways').toBeLessThanOrEqual(0);
}

async function openHome(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible({
    timeout: 20_000,
  });
}

/**
 * Opens the command field in "Ara" mode. The bottom bar's "Ara" opens the phone menu in this mode.
 * Wide screens keep the command field in a flyout; the unit test `CommandSearch.test.tsx` covers it.
 */
async function openSearch(page: Page) {
  await page
    .getByRole('navigation', { name: 'Alt menü' })
    .getByRole('button', { name: 'Ara', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
  const command = page.getByRole('region', { name: 'Komut alanı' });
  await expect(command.getByRole('radio', { name: 'Ara' })).toBeChecked();
  return command;
}

test.describe('G-93 kabuk durum parçaları', () => {
  test('bağlantı kopunca uyarı görünür, bağlantı gelince kalkar', async ({ page, context }) => {
    await openHome(page);
    const notice = page.locator('.shell-offline');
    await expect(notice).toHaveCount(0);

    await context.setOffline(true);
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAttribute('role', 'status');
    await expect(notice).toContainText('Bağlantı yok.');
    await noPageOverflow(page);

    await context.setOffline(false);
    await expect(notice).toHaveCount(0);
  });

  test('okunmamış bildirim sayısı görünür ve adlandırılır', async ({ page }) => {
    await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
      SCENARIO_KEY,
      'uc-okunmamis-bildirim',
    ] as const);
    await openHome(page);
    const counter = page.getByRole('img', { name: '3 okunmamış bildirim' });
    await expect(counter).toBeVisible();
    await expect(counter).toHaveText('3');
    await expect(counter).toBeInViewport();
    await noPageOverflow(page);
  });

  test('okunmamış bildirim yoksa sayaç görünmez', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('.shell-notif')).toHaveCount(0);
  });

  test('komut alanı yalnız görülebilen kayıtları bulur ve kayda gider', async ({ page }) => {
    test.skip(!isCompact(page), 'Telefon menüsündeki komut alanı denenir.');
    await openHome(page);
    const command = await openSearch(page);
    const box = command.getByRole('searchbox');
    await box.fill('örnek veri');
    await box.press('Enter');

    const results = command.getByRole('list', { name: 'Arama sonuçları' });
    await expect(results).toBeVisible();
    await expect(results.getByRole('link').first()).toBeVisible();
    // The mock server's index has a record of a type the user cannot read. It never appears.
    await expect(results.getByText('GIZLI-0001')).toHaveCount(0);
    await noPageOverflow(page);

    const first = results.getByRole('link', { name: /Örnek veri 1\b/ }).first();
    await first.click();
    await expect(page).toHaveURL(/\/ORNEK-0001$/);
  });

  test('sonuç yoksa bunu söyler', async ({ page }) => {
    test.skip(!isCompact(page), 'Telefon menüsündeki komut alanı denenir.');
    await openHome(page);
    const command = await openSearch(page);
    const box = command.getByRole('searchbox');
    await box.fill('bulunmayan-metin');
    await box.press('Enter');
    await expect(command.getByText('Kayıt bulunamadı.')).toBeVisible();
  });
});
