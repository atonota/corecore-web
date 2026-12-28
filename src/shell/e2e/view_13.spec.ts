import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * VIEW-13 (CW-P150): on a wide screen the record opens beside its list. On a phone it is a full page.
 * The data comes from the mock server's sample records only.
 */
const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const QUERY = '?size=20';
const RECORD = `${LIST}/ORNEK-0003${QUERY}`;

async function overflowX(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

const split = (page: Page) => page.locator('[data-record-layout]');
const list = (page: Page) => page.locator('[data-record-part="list"]');
const record = (page: Page) => page.locator('[data-record-part="record"]');
/** The first load fetches the shell, the list and the record chunks; under parallel workers it can take longer. */
const FIRST_LOAD = { timeout: 20_000 };

const address = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
const title = (page: Page) => record(page).getByRole('textbox', { name: /Örnek başlık/ });
const skipNarrow = (page: Page) =>
  test.skip((page.viewportSize()?.width ?? 0) < 1440, 'Yan panel yalnız geniş ekranda vardır.');

async function openRecord(page: Page): Promise<void> {
  await page.goto(RECORD);
  await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
    'Örnek veri 3',
    FIRST_LOAD,
  );
}

test.describe('VIEW-13 kayıt yan paneli', () => {
  test('paylaşılan kayıt adresi dar ekranda tam sayfa, geniş ekranda yan panel açar', async ({
    page,
  }) => {
    await openRecord(page);
    const width = page.viewportSize()?.width ?? 0;
    if (width < 1440) {
      await expect(split(page)).toHaveAttribute('data-record-layout', 'page');
      await expect(list(page)).toHaveCount(0);
    } else {
      await expect(split(page)).toHaveAttribute('data-record-layout', 'side');
      const open = list(page).getByRole('link', { name: 'ORNEK-0003' }).first();
      await expect(open).toHaveAttribute('aria-current', 'page');
      const listBox = await list(page).boundingBox();
      const recordBox = await record(page).boundingBox();
      expect(listBox && recordBox && listBox.x + listBox.width <= recordBox.x + 1).toBe(true);
    }
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test('yan listeden başka kayıt klavyeyle açılır, Geri ve Kapat sorguyu korur', async ({
    page,
  }) => {
    skipNarrow(page);
    await openRecord(page);
    const other = list(page).getByRole('link', { name: 'ORNEK-0002' }).first();
    await other.focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`${LIST}/ORNEK-0002${QUERY}`);
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
      'Örnek veri 2',
    );
    await page.goBack();
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
      'Örnek veri 3',
    );
    const close = record(page).getByRole('link', { name: 'Kapat' });
    await close.focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`${LIST}${QUERY}`);
    await expect(split(page)).toHaveCount(0);
  });

  test('genişlik değişince aynı kayıt ve taslak korunur', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openRecord(page);
    const title = record(page).getByRole('textbox', { name: /Örnek başlık/ });
    await title.fill('Örnek taslak');
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(split(page)).toHaveAttribute('data-record-layout', 'page');
    await expect(title).toHaveValue('Örnek taslak');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(split(page)).toHaveAttribute('data-record-layout', 'side');
    await expect(title).toHaveValue('Örnek taslak');
  });

  test('%200 metinde yan panel sayfayı yatay taşırmaz', async ({ page }) => {
    await openRecord(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test('yan listedeki pencereden kayıt açılınca pencere kapanır, odak kayda geçer', async ({
    page,
  }) => {
    skipNarrow(page);
    await openRecord(page);
    await list(page).getByRole('button', { name: 'Örnek veri 2', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Örnek veri 2' });
    await sheet.getByRole('link', { name: 'Kaydı aç' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => address(page)).toBe(`${LIST}/ORNEK-0002${QUERY}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(title(page)).toHaveValue('Örnek veri 2');
    await expect(record(page)).toBeFocused();
  });

  test('kaydedilmemiş taslak varken pencere, Kapat ve Geri önce sorar', async ({ page }) => {
    skipNarrow(page);
    await page.goto(`${LIST}${QUERY}`);
    await page.getByRole('link', { name: 'ORNEK-0003' }).first().click(FIRST_LOAD);
    await expect(title(page)).toHaveValue('Örnek veri 3', FIRST_LOAD);
    await title(page).fill('Örnek taslak');
    const here = `${LIST}/ORNEK-0003${QUERY}`;
    const stay = record(page).getByRole('button', { name: 'Düzenlemeye devam et' });

    await list(page).getByRole('button', { name: 'Örnek veri 2', exact: true }).click();
    await page.getByRole('link', { name: 'Kaydı aç' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(stay).toBeFocused();
    await expect(stay).toBeInViewport();
    await stay.click();

    await record(page).getByRole('link', { name: 'Kapat' }).click();
    await stay.click();
    await page.goBack();
    await expect(stay).toBeVisible();
    expect(address(page)).toBe(here);
    await stay.click();
    await expect(title(page)).toHaveValue('Örnek taslak');

    await page.goBack();
    await record(page).getByRole('button', { name: 'Vazgeç ve geç' }).click();
    await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`açık kayıt yan listede renkten bağımsız işaretlidir (${scheme})`, async ({ page }) => {
      skipNarrow(page);
      await page.emulateMedia({ colorScheme: scheme });
      await openRecord(page);
      const look = (name: string) =>
        list(page)
          .getByRole('link', { name })
          .evaluate((link) => {
            const row = link.closest('li, tr') ?? link;
            const mark = getComputedStyle(link, '::before').content;
            return {
              mark: mark !== 'none' && mark !== 'normal',
              weight: Number(getComputedStyle(link).fontWeight),
              surface: getComputedStyle(row).backgroundColor,
              edge: getComputedStyle(row).borderInlineStartWidth,
            };
          });
      const open = await look('ORNEK-0003');
      const other = await look('ORNEK-0002');
      expect(open.mark).toBe(true);
      expect(other.mark).toBe(false);
      expect(open.weight).toBeGreaterThan(other.weight);
      expect(open.surface).not.toBe(other.surface);
      expect(open.edge).toBe('0px');
    });
  }

  test('iki sütun yalnız ikisi de sığınca açılır, taslak yerinde kalır', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openRecord(page);
    await title(page).fill('Örnek taslak');
    let sides = 0;
    for (const width of [1440, 1280, 1180, 1100, 1024, 900, 800, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      // The layout follows the measured box one frame later.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      await expect(title(page)).toHaveValue('Örnek taslak');
      if ((await split(page).getAttribute('data-record-layout')) === 'side') {
        sides += 1;
        expect((await list(page).boundingBox())?.width).toBeGreaterThanOrEqual(340);
        expect((await record(page).boundingBox())?.width).toBeGreaterThanOrEqual(500);
      }
      if (width === 768) await expect(list(page)).toHaveCount(0);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
    }
    expect(sides).toBeGreaterThanOrEqual(2);
  });

  test('asistan paneli yer daraltınca kayıt tam sayfa olur, taslak kalır', async ({ page }) => {
    skipNarrow(page);
    await openRecord(page);
    await expect(split(page)).toHaveAttribute('data-record-layout', 'side');
    await title(page).fill('Örnek taslak');
    await page
      .getByRole('button', { name: /Asistan/ })
      .first()
      .click();
    await expect(split(page)).toHaveAttribute('data-record-layout', 'page');
    await expect(title(page)).toHaveValue('Örnek taslak');
  });

  test('listenin sonundaki kayıt yan listede görünür, Kapat odağı o satıra verir', async ({
    page,
  }) => {
    skipNarrow(page);
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.goto(`${LIST}${QUERY}`);
    const last = page.locator('.collection-record-link').last();
    await expect(last).toBeVisible(FIRST_LOAD);
    const name = (await last.textContent()) ?? '';
    await last.focus();
    await page.keyboard.press('Enter');
    const row = list(page).getByRole('link', { name });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeInViewport();
    await expect(record(page)).toBeFocused();
    await record(page).getByRole('link', { name: 'Kapat' }).focus();
    await page.keyboard.press('Enter');
    await expect(split(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name })).toBeFocused();
    await expect(page.getByRole('link', { name })).toBeInViewport();
  });

  test('sekme adı yan liste açıkken yalnız kaydı yazar', async ({ page }) => {
    await openRecord(page);
    await expect(page).toHaveTitle('ORNEK-0003 - Örnek Kayıt - corecore');
    if ((await list(page).count()) === 0) return;
    await list(page).getByRole('link', { name: 'ORNEK-0002' }).click();
    await expect(page).toHaveTitle('ORNEK-0002 - Örnek Kayıt - corecore');
    await record(page).getByRole('link', { name: 'Kapat' }).click();
    await expect(page).toHaveTitle('Örnek Kayıt - corecore');
  });
});
