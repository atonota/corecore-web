import type { Page } from '../../../../tests/setup/playwright-fixtures';

/** The preview switches to the phone layout below 48rem. At 100% root font size this is 768 px. */
export function isPhone(page: Page) {
  return (page.viewportSize()?.width ?? 0) < 768;
}
/** On a phone it opens the search, filter and sort areas. On a wide screen it does nothing. */
export async function openPhoneTools(page: Page) {
  if (!isPhone(page)) return;
  const tools = page.getByRole('group', { name: 'Liste araçları' });
  for (const name of [/^Süzgeç/, /^Sırala$/]) {
    const button = tools.getByRole('button', { name });
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  }
}
/** On a phone it shows the table instead of cards. On a wide screen it does nothing. */
export async function showTable(page: Page) {
  if (!isPhone(page)) return;
  const toggle = page
    .getByRole('group', { name: 'Liste araçları' })
    .getByRole('button', { name: 'Tablo', exact: true });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
}
