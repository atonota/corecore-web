// A page opened from the menu with the keyboard takes the focus. Otherwise the rest of the menu
// stays between the focus and the new page (WCAG 2.4.1).
import type { Locator, Page } from '@playwright/test';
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

  const command = (page: Page) => page.getByRole('region', { name: 'Komut alanı' });
  const bar = (page: Page) => page.getByRole('navigation', { name: 'Alt menü' });

  async function openRailCommand(page: Page, address = '/') {
    await page.addInitScript(() => localStorage.setItem('atonota.shell.sidebar', 'rail'));
    await openWide(page, address);
    // The focus alone opens this flyout. Enter would close it again.
    await page.getByRole('button', { name: 'Komut alanı', exact: true }).focus();
    await expect(command(page)).toBeVisible();
  }

  async function openPhoneCommand(page: Page, address = '/') {
    await page.goto(address);
    await expect(page.locator('#main h1').first()).toBeVisible();
    await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
    await expect(command(page)).toBeVisible();
  }

  for (const [name, open] of [
    ['dar şerit', openRailCommand],
    ['telefon', openPhoneCommand],
  ] as const) {
    test(`komut kutusu (${name}): sayfa açan hazır eylem klavyeyle çalışır ve odağı taşır`, async ({
      page,
      browserName,
    }) => {
      // Real quick actions come from the server menu of the open modules.
      await page.addInitScript(() =>
        sessionStorage.setItem('atonota.mock-senaryo', 'moduller-acik'),
      );
      await open(page);
      const action = command(page).getByRole('button', { name: 'Notlar', exact: true });
      if (browserName === 'chromium') {
        await command(page).getByRole('searchbox').focus();
        for (let i = 0; i < 4; i += 1) {
          await page.keyboard.press('Tab');
          if (await action.evaluate((el) => el === document.activeElement)) break;
        }
        await expect(action).toBeFocused();
        await page.keyboard.press('Enter');
      } else await action.press('Enter');
      await expect.poll(() => new URL(page.url()).pathname).not.toBe('/');
      await expect(main(page)).toBeFocused();
      // Focus stays after the menu has finished closing.
      await page.waitForTimeout(600);
      await expect(main(page)).toBeFocused();
    });

    test(`komut kutusu (${name}): örnek gösteren hazır eylem sayfa açmaz ve odağı tutar`, async ({
      page,
    }) => {
      await open(page, '/_demo/shell');
      const action = command(page).getByRole('button', { name: 'Örnek · Yeni teklif' });
      await action.press('Enter');
      await expect(command(page).getByRole('status')).toHaveText('Örnek · Yeni teklif');
      await expect(action).toBeFocused();
      await pathIs(page, '/_demo/shell');
      await expect(main(page)).not.toHaveAttribute('tabindex');
    });
  }

  test('komut kutusu: uzun hazır eylem adı kutusundan taşmaz', async ({ page }) => {
    await openPhoneCommand(page, '/_demo/shell');
    const actions = command(page).locator('.shell-chips button');
    const texts = ['Değerlendirmeler', 'Sözleşmelerimiz', 'Hatırlatmalar'];
    for (const [i, text] of texts.entries())
      await actions.nth(i).evaluate((el, value) => {
        el.textContent = value;
      }, text);
    const boxes = await actions.evaluateAll((els) =>
      els.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();
        const box = (part: string) => el.closest(part)?.getBoundingClientRect() ?? new DOMRect();
        const chip = box('.ant-prompts-item');
        const list = box('.ant-prompts-list');
        return [text.left - chip.left, chip.right - text.right, list.right - chip.right];
      }),
    );
    for (const gap of boxes.flat()) expect(gap).toBeGreaterThanOrEqual(-0.5);
  });

  test('alt çubuk: arama odağı alanda tutar, sonuç Enter ile açılınca içeriğe geçer', async ({
    page,
  }) => {
    await page.goto('/');
    await bar(page).getByRole('button', { name: 'Ara', exact: true }).press('Enter');
    const box = command(page).getByRole('searchbox');
    await expect(box).toBeFocused();
    await box.fill('örnek veri');
    await box.press('Enter');
    const hit = command(page)
      .getByRole('link', { name: /Örnek veri 1\b/ })
      .first();
    await expect(hit).toBeVisible();
    await expect(box).toBeFocused();
    await hit.press('Enter');
    await expect(page).toHaveURL(/\/ORNEK-0001$/);
    // The record view focuses its own region inside the content. The shell leaves it there.
    await expect(main(page).getByRole('region', { name: 'ORNEK-0001' })).toBeFocused();
  });

  test('alt çubuk: "Ara" başka kip açıkken de arama alanına gider', async ({ page }) => {
    await page.goto('/');
    const opener = bar(page).getByRole('button', { name: 'Ara', exact: true });
    await opener.press('Enter');
    const box = command(page).getByRole('searchbox');
    await command(page).locator('.ant-segmented-item').last().click();
    await expect(box).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await opener.press('Enter');
    await expect(box).toBeFocused();
  });

  test('alt çubuk: arama bağlantısı yoksa "Ara" odağı menüde tutar, Escape geri verir', async ({
    page,
  }) => {
    await page.goto('/src/shell/identity/harness/');
    const opener = bar(page).getByRole('button', { name: 'Ara', exact: true });
    await opener.press('Enter');
    const menuDialog = page.getByRole('dialog', { name: 'Menü' });
    await expect(menuDialog).toBeVisible();
    await expect(command(page).getByRole('searchbox')).toHaveCount(0);
    await expect(menuDialog.locator('[data-drawer-close]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
  });

  test('alt çubuk: bağlantı Enter ile odağı taşır, fareyle ve Menü düğmesiyle taşımaz', async ({
    page,
  }) => {
    await page.goto('/');
    const home = await main(page).locator('h1').first().innerText();
    await bar(page).getByRole('link', { name: 'Asistan' }).click();
    await pathIs(page, '/asistan');
    await expect(main(page).locator('h1').first()).not.toHaveText(home);
    await expect(main(page)).not.toHaveAttribute('tabindex');
    await bar(page).getByRole('link', { name: 'Bekleyenler' }).press('Enter');
    await pathIs(page, '/');
    await expect(main(page)).toBeFocused();
    await bar(page).getByRole('link', { name: 'Asistan' }).press('Enter');
    await pathIs(page, '/asistan');
    await expect(main(page)).toBeFocused();
    const opener = bar(page).getByRole('button', { name: 'Menü', exact: true });
    await opener.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
  });

  test('hazır eylem ve alt çubuk: tek odak göstergesi alt çizgidir, yüksek kontrastta iç çizgidir', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'yüksek kontrast yalnız Chromium ile denenir');
    const look = (el: Element) => {
      const own = getComputedStyle(el);
      const line = getComputedStyle(el, '::after');
      return {
        outline: own.outlineStyle,
        width: own.outlineWidth,
        offset: own.outlineOffset,
        shadow: own.boxShadow,
        line: line.display === 'none' ? 'none' : line.opacity,
      };
    };
    const check = async (target: Locator) => {
      await page.emulateMedia({ forcedColors: 'none' });
      await target.focus();
      expect(await target.evaluate(look)).toMatchObject({
        outline: 'none',
        shadow: 'none',
        line: '1',
      });
      await page.emulateMedia({ forcedColors: 'active' });
      expect(await target.evaluate(look)).toMatchObject({
        outline: 'solid',
        width: '2px',
        offset: '-2px',
        line: 'none',
      });
      await page.emulateMedia({ forcedColors: 'none' });
    };
    await page.goto('/_demo/shell');
    await expect(page.locator('#main h1').first()).toBeVisible();
    await page.keyboard.press('Tab');
    await check(bar(page).getByRole('link', { name: 'Asistan' }));
    await check(bar(page).getByRole('button', { name: 'Menü', exact: true }));
    await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
    await check(command(page).locator('.shell-chips button').first());
  });

  test('hazır eylemler 320 px genişlikte tek sıradadır ve yazı kenara değmez', async ({ page }) => {
    await openPhoneCommand(page, '/_demo/shell');
    const chips = await command(page)
      .locator('.shell-chips button')
      .evaluateAll((els) =>
        els.map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return {
            top: Math.round(box.top),
            gap: Math.min(text.left - box.left, box.right - text.right),
          };
        }),
      );
    expect(new Set(chips.map((chip) => chip.top)).size).toBe(1);
    // The 2 px high contrast line lies inside the chip. The text keeps clear of it.
    for (const { gap } of chips) expect(gap).toBeGreaterThanOrEqual(3.5);
  });
});
