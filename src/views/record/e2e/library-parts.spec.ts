import { expect, test } from '../../../../tests/setup/playwright-fixtures';

/**
 * The production build leaves out antd parts that no screen shows (vite/unused-assets-plugin.ts).
 * The e2e build does the same. So these tests open the fields that sit next to a missing part.
 */
const HARNESS = '/src/views/record/harness/';

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('the color picker opens and changes the color', async ({ page }) => {
  await page.goto(HARNESS);
  const trigger = page.getByRole('button', { name: /Etiket Rengi/ });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const panel = page.locator('.ant-color-picker');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.ant-color-picker-presets')).toHaveCount(0);
  const hex = panel.locator('.ant-color-picker-hex-input input');
  await hex.fill('1a2b3c');
  await hex.press('Enter');
  await expect(page.locator('.rv-color-input')).not.toHaveValue('');
});

test('a file is chosen without a file list under the button', async ({ page }) => {
  await page.goto(HARNESS);
  await page
    .locator('.ant-upload input[type="file"]')
    .first()
    .setInputFiles({ name: 'receipt.txt', mimeType: 'text/plain', buffer: Buffer.from('1') });
  await expect(page.getByText(/receipt\.txt/)).toBeVisible();
  await expect(page.locator('.ant-upload-list')).toHaveCount(0);
});

test('the row table is drawn without page links, filters and row selection', async ({ page }) => {
  await page.goto(`${HARNESS}?scenario=country&lang=en`);
  const table = page.locator('.ant-table').first();
  await expect(table.locator('tbody tr.ant-table-row').first()).toBeVisible();
  await expect(
    page.locator('.ant-pagination, .ant-table-filter-trigger, .ant-table-selection-column'),
  ).toHaveCount(0);
});
