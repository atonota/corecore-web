import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * CW-P3: module texts come from the shared message catalogue.
 * The language switch is in the sidebar footer. On a phone it is in the menu drawer.
 * German has no catalogue, so the module text falls back to British English, not Turkish.
 */
const DEMO = '/_demo/idempotency';
const LANGUAGE = /^(Dil|Language|Sprache)$/;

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

test('module texts follow the chosen language and fall back to English (CW-P3)', async ({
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

  await choose(page, 'Deutsch');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de-DE');
  await expect(main.getByText('Example data', { exact: true })).toBeVisible();
  await expect(main.getByText('Örnek veri', { exact: true })).toHaveCount(0);

  await main.getByRole('button', { name: 'Open ticket' }).click();
  await expect(main.getByText('Done.', { exact: true })).toBeVisible();
});
