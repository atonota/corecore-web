// A page opened from the menu with the keyboard takes the focus. Otherwise the rest of the menu
// stays between the focus and the new page (WCAG 2.4.1).
import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const RECORD = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;

const menu = (page: Page) => page.getByRole('navigation', { name: 'Ana gezinme' });
const menuLink = (page: Page, name: string) => menu(page).getByRole('link', { name, exact: true });
const main = (page: Page) => page.locator('#main');

async function tabsToContent(page: Page): Promise<number> {
  for (let count = 1; count <= 100; count += 1) {
    await page.keyboard.press('Tab');
    const inside = await main(page).evaluate(
      (el) => el !== document.activeElement && el.contains(document.activeElement),
    );
    if (inside) return count;
  }
  throw new Error('Odak içeriğe ulaşmadı.');
}

async function openWide(page: Page, address = '/') {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(address);
  await expect(page.locator('.shell-sb[data-wide="ready"]')).toBeVisible();
  await expect(page.locator('#main h1').first()).toBeVisible();
}

const pathIs = (page: Page, path: string) =>
  expect.poll(() => new URL(page.url()).pathname).toBe(path);

test.describe('menüden klavyeyle açılan sayfa', () => {
  test.beforeEach(({ page }) => {
    test.skip(page.viewportSize()?.width !== 320, 'boyutu test kendisi değiştirir');
  });

  for (const variant of ['solid', 'rail'] as const) {
    test(`geniş ekran (${variant}): odak içeriğe geçer`, async ({ page }, info) => {
      if (variant === 'rail')
        await page.addInitScript(() => localStorage.setItem('atonota.shell.sidebar', 'rail'));
      await openWide(page);
      await expect(page.locator('.shell-sb')).toHaveAttribute('data-variant', variant);
      await menuLink(page, 'Yönetim').focus();
      await page.keyboard.press('Enter');
      await pathIs(page, '/administration');
      await expect(main(page)).toBeFocused();
      const tabs = await tabsToContent(page);
      info.annotations.push({ type: 'tab', description: String(tabs) });
      expect(tabs).toBeLessThanOrEqual(2);
    });
  }

  test('açık sayfanın bağlantısı da içeriğe geçirir', async ({ page }) => {
    await openWide(page);
    await menuLink(page, 'Bekleyenler').focus();
    await page.keyboard.press('Enter');
    await expect(main(page)).toBeFocused();
    await pathIs(page, '/');
  });

  test('fareyle açınca odak taşınmaz; Geri düğmesi odağı değiştirmez', async ({ page }) => {
    await openWide(page);
    await menuLink(page, 'Yönetim').click();
    await pathIs(page, '/administration');
    await expect(main(page)).not.toHaveAttribute('tabindex');
    await menuLink(page, 'Hesap').focus();
    await page.goBack();
    await pathIs(page, '/');
    await expect(menuLink(page, 'Hesap')).toBeFocused();
  });

  test('taslak sorusu geçişi durdurunca odak taşınmaz; çıkınca taşınır', async ({
    page,
    browserName,
  }) => {
    await openWide(page, RECORD);
    const title = page.getByRole('textbox', { name: /Örnek başlık/ });
    await expect(title).toHaveValue('Örnek veri 3');
    await title.fill('Yeni başlık');
    const link = menuLink(page, 'Yönetim');
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-leave-question]')).toBeVisible();
    await page.getByRole('button', { name: 'Düzenlemeye devam edin' }).press('Enter');
    await expect(link).toBeFocused();
    await expect(title).toHaveValue('Yeni başlık');
    await page.keyboard.press('Enter');
    const leave = page.getByRole('button', { name: 'Değişiklikleri silin' });
    // Moving between the two answers is not leaving the question. WebKit on macOS skips buttons.
    if (browserName === 'chromium') {
      await page.getByRole('button', { name: 'Düzenlemeye devam edin' }).focus();
      await page.keyboard.press('Tab');
      await expect(leave).toBeFocused();
    }
    await leave.press('Enter');
    await pathIs(page, '/administration');
    await expect(main(page)).toBeFocused();
  });

  test('alt menüyü açan düğme odağı taşımaz; alt menü bağlantısı taşır', async ({ page }) => {
    await openWide(page, '/_demo/shell');
    const group = menu(page).locator('button[data-sb-top]', { hasText: 'Satış' });
    await group.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(group).toBeFocused();
    await page.keyboard.press('ArrowRight');
    const child = menu(page).locator('[data-fly-item]').first();
    await expect(child).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => new URL(page.url()).pathname).not.toBe('/_demo/shell');
    await expect(main(page)).toBeFocused();
  });

  test('telefonda çekmeceden klavyeyle açılan sayfa odağı alır', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
    await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
    await menuLink(page, 'Yönetim').focus();
    await page.keyboard.press('Enter');
    await pathIs(page, '/administration');
    await expect(main(page)).toBeFocused();
  });
});
