import { expect, type Page } from '../../../tests/setup/playwright-fixtures';

/** Chooses a language in the branded list of `/_demo/locale` (CW-P6). `name` is the language's own name. */
export async function chooseDemoLanguage(page: Page, name: string): Promise<void> {
  const select = page.locator('main .ant-select').first();
  // On a landscape phone the list would open above a mid-screen field and leave the viewport.
  // With the field at the top the list opens below it, where the page can scroll.
  await select.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await select.click();
  const list = page.locator('.ant-select-dropdown:visible');
  await list.locator('.ant-select-item-option', { hasText: name }).first().click();
  await expect(list).toHaveCount(0);
}
