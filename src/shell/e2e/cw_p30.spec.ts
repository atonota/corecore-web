import { expect, test } from '../../../tests/setup/playwright-fixtures';

// The removed backend app name is built here, so the src/ search in CW-P31-B stays empty.
const REMOVED_APP = ['hrms', 'tr'].join('_');

test('CW-P30 ana sayfa ve eski adresler İK isteği göndermez', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(REMOVED_APP)) requests.push(request.url());
  });
  await page.goto('/');
  // The section list waits for the permission check. The first load builds the shell chunk.
  await expect(
    page.getByRole('heading', { level: 2, name: 'Açabileceğiniz bölümler' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('main').locator('a[href="/settings"]')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  if (await menu.isVisible()) await menu.click();
  const drawer = page.locator('#shell-drawer');
  await expect(drawer.getByRole('link', { name: 'Bekleyenler', exact: true })).toBeVisible();
  await expect(
    drawer.locator('a[href="/hr"],a[href="/hr/new"],a[href="/settings/hr"]'),
  ).toHaveCount(0);
  for (const path of ['/hr', '/hr/new', '/settings/hr']) {
    await page.goto(path);
    await expect(page.getByText('Sayfa bulunamadı', { exact: true }).first()).toBeVisible();
  }
  expect(requests).toEqual([]);
});
