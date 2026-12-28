import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * CW-P3: module texts come from the shared message catalogue.
 * The language switch is in the sidebar footer. On a phone it is in the menu drawer.
 * German has no catalogue, so the module text falls back to British English, not Turkish.
 */
const DEMO = '/_demo/idempotency';
const LANGUAGE = /^(Dil|Language)$/;
/** The mock server reads the saved profile language from this key (`src/mocks`). */
const STORED_LANGUAGE_KEY = 'atonota.mock-dil';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function choose(page: Page, name: string) {
  if (isCompact(page)) {
    const drawer = page.getByRole('dialog', { name: /^(Menü|Menu)$/ });
    if (!(await drawer.isVisible()))
      await page.getByRole('button', { name: /^(Menüyü aç|Open the menu)$/ }).click();
  }
  const select = page.getByRole('combobox', { name: LANGUAGE });
  await expect(select).toBeEnabled();
  await page.locator('.shell-lang .ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: name }).click();
  if (isCompact(page)) {
    const drawer = page.getByRole('dialog', { name: /^(Menü|Menu)$/ });
    if (await drawer.isVisible()) {
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
    }
  }
}

/** Checks the language shown in the language box. On a phone the box is in the menu drawer. */
async function expectChosen(page: Page, name: string) {
  const drawer = page.getByRole('dialog', { name: /^(Menü|Menu)$/ });
  if (isCompact(page))
    await page.getByRole('button', { name: /^(Menüyü aç|Open the menu)$/ }).click();
  await expect(page.locator('.shell-lang .ant-select-selection-item')).toHaveText(name);
  if (isCompact(page)) {
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
}

test('English (UK) from the language button shows module texts in English (CW-P3-A)', async ({
  page,
}) => {
  await page.goto(DEMO);
  const main = page.getByRole('main');
  await expect(main.getByText('Örnek veri', { exact: true })).toBeVisible();

  await choose(page, 'English (UK)');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  await expect(main.getByText('Example data', { exact: true })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Open ticket' })).toBeVisible();
  await expect(main.getByText('Örnek veri', { exact: true })).toHaveCount(0);
});

test.describe('a language without a catalogue', () => {
  test.use({ locale: 'tr-TR' });

  test('de-DE falls back to English, not Turkish (CW-P3-B)', async ({ page }) => {
    // The mock site enables only `en` and `tr`, so the button does not offer German.
    // The saved profile language is German. The mock server reads it from session storage.
    await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), {
      key: STORED_LANGUAGE_KEY,
      value: 'de-DE',
    });
    await page.goto(DEMO);
    const main = page.getByRole('main');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    await expectChosen(page, 'English (UK)');
    await expect(main.getByText('Example data', { exact: true })).toBeVisible();
    await expect(main.getByText('Örnek veri', { exact: true })).toHaveCount(0);

    await main.getByRole('button', { name: 'Open ticket' }).click();
    await expect(main.getByText('Done.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('request-count')).toHaveText('Requests sent: 1');
  });
});
