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
    const height = page.viewportSize()?.height ?? 0;
    if (width < 768 || height < 500) {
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
    const width = page.viewportSize()?.width ?? 0;
    const height = page.viewportSize()?.height ?? 0;
    test.skip(width < 768 || height < 500, 'Yan panel yalnız geniş ekranda vardır.');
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

  test('yan listeden başka kayda geçerken kaydedilmemiş yazı için uyarır', async ({ page }) => {
    const width = page.viewportSize()?.width ?? 0;
    const height = page.viewportSize()?.height ?? 0;
    test.skip(width < 768 || height < 500, 'Yan panel yalnız geniş ekranda vardır.');
    await openRecord(page);

    const title = record(page).getByRole('textbox', { name: /Örnek başlık/ });
    await title.fill('Kaydedilmemiş taslak');
    await expect(record(page).getByText('1 kaydedilmemiş değişiklik')).toBeVisible();

    const other = list(page).getByRole('link', { name: 'ORNEK-0002' }).first();
    await other.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: '1 kaydedilmemiş değişiklik' });
    await expect(dialog).toBeVisible();
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(RECORD);
    await expect(
      list(page).getByRole('link', { name: 'ORNEK-0003' }).first(),
    ).toHaveAttribute('aria-current', 'page');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);

    await dialog.getByRole('button', { name: 'Düzenlemeye devam et' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(title).toHaveValue('Kaydedilmemiş taslak');

    await other.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Vazgeç ve geç' }).click();
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`${LIST}/ORNEK-0002${QUERY}`);
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
      'Örnek veri 2',
    );
  });

  test('yan listedeki küçük pencereden Kaydı aç seçilince pencere açılan kaydın üstünde kalmaz', async ({
    page,
  }) => {
    const width = page.viewportSize()?.width ?? 0;
    const height = page.viewportSize()?.height ?? 0;
    test.skip(width < 768 || height < 500, 'Yan panel yalnız geniş ekranda vardır.');
    await openRecord(page);

    const rowButton = list(page).getByRole('button', { name: 'Örnek veri 2' });
    test.skip((await rowButton.count()) === 0, 'Küçük pencere yalnız kart görünümünde vardır.');
    await rowButton.click();

    const sheet = page.getByRole('dialog', { name: 'Örnek veri 2' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('link', { name: 'Kaydı aç' }).click();

    await expect(sheet).toHaveCount(0);
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`${LIST}/ORNEK-0002${QUERY}`);
    const title = record(page).getByRole('textbox', { name: /Örnek başlık/ });
    await expect(title).toHaveValue('Örnek veri 2');

    // Combined flow: an open sheet must also close when unsaved text opens the confirmation dialog.
    await title.fill('Yarım kalan yazı');
    await list(page).getByRole('button', { name: 'Örnek veri 1' }).click();
    const nextSheet = page.getByRole('dialog', { name: 'Örnek veri 1' });
    await expect(nextSheet).toBeVisible();
    await nextSheet.getByRole('link', { name: 'Kaydı aç' }).click();
    await expect(nextSheet).toHaveCount(0);
    const guard = page.getByRole('dialog', { name: '1 kaydedilmemiş değişiklik' });
    await expect(guard).toBeVisible();
    await guard.getByRole('button', { name: 'Düzenlemeye devam et' }).click();
    await expect(guard).toHaveCount(0);
    await expect(title).toHaveValue('Yarım kalan yazı');
  });
});
