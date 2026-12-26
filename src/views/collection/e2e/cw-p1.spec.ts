/**
 * CW-P1: on a phone, table rows become list items. A row opens a bottom sheet.
 * Project owner decision, 25 December 2026: no table that needs horizontal scrolling on a phone.
 * The checks run on the shell list route and on the collection preview.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../../../../tests/setup/playwright-fixtures';
import type { Page } from '../../../../tests/setup/playwright-fixtures';
import { isPhone } from './phone-helpers';

const pages = [
  { name: 'list route', path: `/ornek/${encodeURIComponent('örnek-kayıt')}` },
  { name: 'collection preview', path: '/src/views/collection/preview/' },
] as const;

async function openList(page: Page, path: string) {
  await page.goto(path);
  const list = page.locator('.collection-cards');
  // The list route loads its page lazily. On a busy machine this can take longer than 5 seconds.
  await expect(list).toBeVisible({ timeout: 30_000 });
  await expect(list.getByRole('listitem').first()).toBeVisible();
  return list;
}

for (const target of pages) {
  test.describe(`CW-P1 ${target.name}`, () => {
    test.beforeEach(({ page }) => {
      test.skip(!isPhone(page), 'Liste ve alttan açılan pencere yalnız dar ekranda vardır.');
      // The list route loads the shell and the list lazily. The test gets three times the usual time.
      test.slow();
    });

    test('CW-P1-A rows are list items and the page does not scroll sideways', async ({ page }) => {
      await openList(page, target.path);
      await expect(page.getByRole('table')).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Kayıt tablosu yatay kaydırma' })).toHaveCount(
        0,
      );
      // There is no switch back to a sideways scrolling table.
      await expect(
        page.getByRole('group', { name: 'Liste araçları' }).getByRole('button', { name: 'Tablo' }),
      ).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      // No element inside the list reaches past the list edges.
      const wide = await page.locator('.collection-cards').evaluate((list) => {
        const edge = list.getBoundingClientRect();
        return [...list.querySelectorAll<HTMLElement>('*')]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && (box.left < edge.left - 1 || box.right > edge.right + 1);
          })
          .map((element) => element.tagName + '.' + element.className);
      });
      expect(wide).toEqual([]);
    });

    test('CW-P1-B tapping a row opens a bottom sheet with all fields', async ({
      page,
    }, testInfo) => {
      const list = await openList(page, target.path);
      const item = list.getByRole('listitem').first();
      const open = item.getByRole('button').first();
      await expect(open).toHaveAttribute('aria-haspopup', 'dialog');
      const name = (await open.textContent())?.trim() ?? '';
      // The fixed bottom menu of the shell may cover the item. So the item moves to the middle first.
      await item.evaluate((element) => {
        element.scrollIntoView({ block: 'center' });
      });
      const box = await item.boundingBox();
      if (!box) throw new Error('Missing list item');
      // The tap lands in the middle of the row, not on the button text.
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      if (testInfo.project.use.hasTouch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      const sheet = page.getByRole('dialog', { name });
      await expect(sheet).toBeVisible();
      await sheet.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((a) => a.finished.catch(() => undefined)));
      });
      const viewport = page.viewportSize();
      const sheetBox = await sheet.boundingBox();
      if (!sheetBox || !viewport) throw new Error('Missing sheet');
      // The sheet covers 80 percent of the screen height and sits at the bottom.
      expect(Math.abs(sheetBox.height - viewport.height * 0.8)).toBeLessThanOrEqual(2);
      expect(Math.abs(sheetBox.y + sheetBox.height - viewport.height)).toBeLessThanOrEqual(2);
      expect(sheetBox.width).toBeLessThanOrEqual(viewport.width);
      // The sheet shows every field of the row. The row card shows all fields but the record name.
      // So the sheet has each card field and one more pair for the record name.
      const cardLabels = await item.locator('dt').allTextContents();
      const cardValues = await item.locator('dd').allTextContents();
      const recordName = (await item.locator('.collection-card-name').textContent())?.trim() ?? '';
      expect(recordName).not.toBe('');
      await expect(sheet.getByRole('term')).toHaveCount(cardLabels.length + 2);
      await expect(sheet.getByRole('definition')).toHaveCount(cardLabels.length + 2);
      for (const [index, label] of cardLabels.entries()) {
        const pair = sheet
          .locator('dl > div')
          .filter({ has: page.getByRole('term').filter({ hasText: label }) });
        await expect(pair.getByRole('definition')).toHaveText(cardValues[index] ?? '');
      }
      await expect(
        sheet.getByRole('definition').filter({ hasText: recordName }).first(),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      const axe = await new AxeBuilder({ page }).include('dialog').analyze();
      expect(axe.violations).toEqual([]);
      // The close button closes the sheet. Focus goes back to the row.
      await sheet.getByRole('button', { name: 'Kapat' }).click();
      await expect(sheet).toBeHidden();
      await expect(open).toBeFocused();
    });

    test('CW-P1-C Enter opens the sheet and Escape closes it', async ({ page }) => {
      const list = await openList(page, target.path);
      const open = list.getByRole('listitem').first().getByRole('button').first();
      // Tab turns on keyboard mode. Then focus moves to the row.
      await page.keyboard.press('Tab');
      await open.focus();
      await expect(open).toBeFocused();
      await page.keyboard.press('Enter');
      const name = (await open.textContent())?.trim() ?? '';
      const sheet = page.getByRole('dialog', { name });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Kapat' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(open).toBeFocused();
    });
  });
}
