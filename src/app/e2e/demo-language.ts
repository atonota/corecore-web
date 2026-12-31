import { expect, type Page } from '../../../tests/setup/playwright-fixtures';

/** Chooses a language in the branded list of `/_demo/locale` (CW-P6). `name` is the language's own name. */
export async function chooseDemoLanguage(page: Page, name: string): Promise<void> {
  await page.locator('main .ant-select').first().click();
  const list = page.locator('.ant-select-dropdown:visible');
  await list.locator('.ant-select-item-option', { hasText: name }).first().click();
  await expect(list).toHaveCount(0);
}
