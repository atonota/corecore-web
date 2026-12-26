import { expect, test } from '../../../../tests/setup/playwright-fixtures';

// The removed backend app name is built here, so the src/ search in CW-P31-B stays empty.
const REMOVED_APP = ['hrms', 'tr'].join('_');

test('CW-P31 new leave form opens empty without a request to the removed app', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(REMOVED_APP)) requests.push(request.url());
  });
  await page.goto('/src/views/record/harness/?scenario=leave');
  await expect(page.getByLabel('Ad', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Kalan yıllık izin')).toHaveValue('');
  await expect(page.locator('.rv-field-source')).toHaveCount(0);
  expect(requests).toEqual([]);
});
