import { expect, test } from '../../../../tests/setup/playwright-fixtures';

test('the manifest limits the view picker even in experimental mode', async ({ page }) => {
  await page.goto('/src/views/collection/preview/?lang=en-GB&experimentalViews=1&manifest=1');
  await expect(page.getByText('ORNEK-0001', { exact: true }).first()).toBeVisible();
  const picker = page.getByRole('combobox', { name: 'View', exact: true });
  await picker.press('ArrowDown');
  await expect(page.getByRole('option')).toHaveText(['Table', 'Kanban', 'Pivot', 'Report']);
  await page.getByRole('option', { name: 'Kanban' }).click();
  await expect(page.locator('[data-view="kanban"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
