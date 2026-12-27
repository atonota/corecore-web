import { expect, test } from '../../../tests/setup/playwright-fixtures';
import messages from '../product/messages.json' with { type: 'json' };

test.use({ locale: 'de-DE' });

test('CW-P14-A/B keeps the Turkish URL and remembers dismissal in this tab', async ({ page }) => {
  const external = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') external.add(url.origin);
  });
  await page.goto('/tr/');
  await page.locator('.product-body').waitFor();
  await expect(page.getByText(messages.tr.lead, { exact: true })).toBeVisible();
  const banner = page.getByRole('complementary');
  await expect(banner.getByRole('link', { name: 'Deutsch' })).toHaveAttribute('href', '/de/');
  await expect(page).toHaveURL(/\/tr\/$/);
  await banner.getByRole('button').click();
  await page.reload();
  await page.locator('.product-body').waitFor();
  await expect(page.getByRole('combobox')).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect([...external]).toEqual([]);
  await page.getByRole('combobox').press('Enter');
  await page.locator('.ant-select-item-option').filter({ hasText: 'English (UK)' }).click();
  await expect(page).toHaveURL(/\/en-gb\/$/);
  await page.locator('.product-body').waitFor();
  await expect(page.getByText(messages.en.lead, { exact: true })).toBeVisible();
});

test('CW-P14-C publishes reciprocal links without changing Russian URL', async ({ page }) => {
  await page.goto('/ru/');
  await page.locator('.product-body').waitFor();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU');
  const links = page.locator('head link[rel=alternate][hreflang]');
  await expect(links).toHaveCount(17);
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', page.url());
  await expect(page.locator('link[hreflang="x-default"]')).toHaveCount(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
});

test.describe('crawler', () => {
  test.use({ userAgent: 'Googlebot/2.1' });
  test('keeps the same content without a suggestion', async ({ page }) => {
    await page.goto('/tr/');
    await page.locator('.product-body').waitFor();
    await expect(page.getByText(messages.tr.lead, { exact: true })).toBeVisible();
    await expect(page.getByRole('complementary')).toHaveCount(0);
    await expect(page).toHaveURL(/\/tr\/$/);
  });
});

test.describe('Russian browser', () => {
  test.use({ locale: 'ru-RU' });

  test('offers Russian on the original product page without redirecting', async ({ page }) => {
    await page.goto('/atonota-login');
    await page.locator('.product-body').waitFor();
    const suggestion = page.getByRole('complementary').getByRole('link');
    await expect(suggestion).toHaveAttribute('href', '/ru/');
    await expect(page).toHaveURL(/\/atonota-login$/);
    await expect(page.getByText(messages.tr.lead, { exact: true })).toBeVisible();
  });
});
