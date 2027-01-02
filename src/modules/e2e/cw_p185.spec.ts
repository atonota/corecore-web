// CW-P185: Workspace blocks are added, moved and undone with the keyboard at every project width (320 px first).
// Mock handlers live in `src/mocks/customization.ts`; `Custom HTML Block` is forbidden there.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

const rows = (page: Page) =>
  page.getByRole('list', { name: 'Sayfa blokları' }).getByRole('listitem');

async function openBlocks(page: Page, count: number) {
  await page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' })
    .getByRole('button', { name: 'Düzenle' })
    .click();
  await expect(rows(page)).toHaveCount(count);
}

test('blok ekleme, taşıma ve geri alma klavyeyle her genişlikte çalışır', async ({ page }) => {
  await page.goto('/administration/customization');
  await openBlocks(page, 2);

  // Only permitted blocks not on the page are offered: the chart is already there.
  const picker = page.getByLabel('Hazır blok', { exact: true });
  await picker.focus();
  await page.keyboard.press('ArrowDown');
  const options = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
  await expect(options).toHaveText(['Açık siparişler']);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bloğu ekle' }).focus();
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText([/Özet/, /Satış eğilimi/, /Açık siparişler/]);

  const up = page.getByRole('button', { name: 'Yukarı taşı: Açık siparişler' });
  await expect(up).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(up).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toContainText('Açık siparişler');
  await expect(page.getByRole('button', { name: 'Aşağı taşı: Açık siparişler' })).toBeFocused();

  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(rows(page).nth(1)).toContainText('Açık siparişler');

  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  const axe = await new AxeBuilder({ page }).include('.module-page').analyze();
  expect(axe.violations).toEqual([]);

  await page.getByRole('button', { name: 'Blokları kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bloklar kaydedildi.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sayfa blokları' })).toBeFocused();
  await page.getByRole('button', { name: 'Formu kapat' }).click();
  await openBlocks(page, 3);
  await expect(rows(page).nth(1)).toContainText('Açık siparişler');
});

test('blok düzenleyicisi 320 px ve %200 metinde taşmaz', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/administration/customization');
  await openBlocks(page, 2);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('.module-page').forEach((el) => {
      el.style.fontSize = `${Number.parseFloat(getComputedStyle(el).fontSize) * 2}px`;
    });
  });
  const outside = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll('.module-page [aria-label="Sayfa blokları"] *'))
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .map((el) => el.textContent?.trim().slice(0, 30));
  });
  expect(outside).toEqual([]);
  await expect(page.getByRole('button', { name: 'Blokları kaydet' })).toBeVisible();
});
