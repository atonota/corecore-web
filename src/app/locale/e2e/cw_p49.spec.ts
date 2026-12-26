import type { Page } from '@playwright/test';
import { expect, test } from '../../../../tests/setup/playwright-fixtures';

/**
 * CW-P49: English variant catalogues in the browser.
 * The language button is in the sidebar footer. On a phone it is in the menu drawer.
 * The spelling line on the language demo page comes from the message catalogue.
 * Firefox is not run.
 */
const DEMO = '/_demo/dil';
const LANGUAGE = /^(Dil|Language)$/;

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function openMenu(page: Page) {
  if (isCompact(page) && !(await page.getByRole('dialog', { name: 'Menü' }).isVisible())) {
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
  }
}

async function closeMenu(page: Page) {
  if (!isCompact(page)) return;
  const drawer = page.getByRole('dialog', { name: 'Menü' });
  if (await drawer.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
}

async function choose(page: Page, name: string, tag: string) {
  await openMenu(page);
  const select = page.getByRole('combobox', { name: LANGUAGE });
  await expect(select).toBeEnabled();
  await page.locator('.shell-lang .ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: name }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', tag);
  await closeMenu(page);
}

const spelling = (page: Page) => page.getByTestId('language-demo-spelling');

test.describe('CW-P49 İngilizce varyantlar', () => {
  test('US, Canada ve Australia sırayla seçilince yazım değişir', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');

    await choose(page, 'English (UK)', 'en-GB');
    await expect(spelling(page)).toHaveText(
      'Spelling follows the English you chose. Example: colour, centre, organise.',
    );

    // CW-P49-A: en-US writes color instead of colour.
    await choose(page, 'English (US)', 'en-US');
    await expect(spelling(page)).toHaveText(
      'Spelling follows the English you chose. Example: color, center, organize.',
    );
    await expect(spelling(page)).not.toContainText('colour');

    await choose(page, 'English (Canada)', 'en-CA');
    await expect(spelling(page)).toHaveText(
      'Spelling follows the English you chose. Example: colour, centre, organize.',
    );

    // CW-P49-C: en-AU has no row for this key. The text comes from en-GB.
    await choose(page, 'English (Australia)', 'en-AU');
    await expect(spelling(page)).toHaveText(
      'Spelling follows the English you chose. Example: colour, centre, organise.',
    );
  });
});
