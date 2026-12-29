// Shared keyboard helper for the antd pickers of the administration dialogs (CW-P66).
import { expect, type Page } from '../../../tests/setup/playwright-fixtures';

/** Options of the open dropdown. antd keeps closed dropdowns in the page, hidden. */
export const OPEN_OPTION =
  '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option';

/**
 * Picks an option in a dialog picker with the keyboard: type (or the down arrow for a picker
 * without search), arrow keys to the option, Enter. The search answers while the list is open, so
 * WebKit can drop an Enter that lands during a re-render. The helper checks the chosen text and
 * tries again in that case.
 */
export async function searchAndChoose(
  page: Page,
  label: string,
  text: string | null,
  option: string,
) {
  const dialog = page.getByRole('dialog');
  const field = dialog.getByLabel(label, { exact: true });
  // `has` resolves inside each candidate, so it takes a locator without the dialog step.
  const picker = dialog
    .locator('.ant-select')
    .filter({ has: page.getByLabel(label, { exact: true }) });
  await expect(async () => {
    await field.focus();
    if (text === null) await page.keyboard.press('ArrowDown');
    else await field.fill(text);
    const item = page.locator(OPEN_OPTION, { hasText: option }).last();
    await expect(item).toBeVisible({ timeout: 5_000 });
    for (let step = 0; step < 10; step += 1) {
      if ((await item.getAttribute('class'))?.includes('ant-select-item-option-active')) break;
      await page.keyboard.press('ArrowDown');
    }
    await page.keyboard.press('Enter');
    await expect(picker.locator('.ant-select-selection-item')).toContainText(option, {
      timeout: 2_000,
    });
  }).toPass({ timeout: 20_000 });
  // Wait until the dropdown closing motion ends, so the panel does not skew the overflow check.
  await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
    0,
  );
}
