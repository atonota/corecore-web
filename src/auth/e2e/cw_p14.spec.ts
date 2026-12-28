import { expect, test } from '../../../tests/setup/playwright-fixtures';
import messages from '../product/messages.json' with { type: 'json' };

test.use({ locale: 'en-US' });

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
  await expect(banner.getByRole('link', { name: 'English (UK)' })).toHaveAttribute(
    'href',
    '/en-gb/',
  );
  await expect(page).toHaveURL(/\/tr\/$/);
  // The text comes from the Ant Design locale file. It was empty in every bundled build.
  await banner.getByRole('button', { name: 'Kapat' }).click();
  await page.reload();
  await page.locator('.product-body').waitFor();
  await expect(page.getByRole('combobox')).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect([...external]).toEqual([]);
  await page.getByRole('combobox').press('Enter');
  const options = page.locator('.ant-select-item-option');
  await expect(options).toHaveText(['English (UK)', 'Türkçe']);
  await options.filter({ hasText: 'English (UK)' }).click();
  await expect(page).toHaveURL(/\/en-gb\/$/);
  await page.locator('.product-body').waitFor();
  await expect(page.getByText(messages.en.lead, { exact: true })).toBeVisible();
});

test('CW-P14-C publishes reciprocal links without changing the English URL', async ({ page }) => {
  await page.goto('/en-gb/');
  await page.locator('.product-body').waitFor();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  const links = page.locator('head link[rel=alternate][hreflang]');
  const origin = new URL(page.url()).origin;
  expect(
    await links.evaluateAll((items) =>
      items.map((item) => [item.getAttribute('hreflang'), (item as HTMLLinkElement).href]),
    ),
  ).toEqual([
    ['en-GB', `${origin}/en-gb/`],
    ['tr-TR', `${origin}/tr/`],
    ['x-default', `${origin}/en-gb/`],
  ]);
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', page.url());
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

  test('gets no suggestion for a language the page does not have', async ({ page }) => {
    await page.goto('/atonota-login');
    await page.locator('.product-body').waitFor();
    await expect(page.getByText(messages.tr.lead, { exact: true })).toBeVisible();
    await expect(page.getByRole('combobox')).toBeVisible();
    await expect(page.getByRole('complementary')).toHaveCount(0);
    await expect(page).toHaveURL(/\/atonota-login$/);
  });
});

test.describe('retired language addresses', () => {
  const RETIRED = 'de ru fr es it pt nl pl uk ar ja ko zh hi'.split(' ');

  test('open the English page with no other screen and no error on the way', async ({ page }) => {
    test.slow();
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('request', (request) => {
      if (/get_logged_user|get_bootstrap/.test(request.url())) problems.push(request.url());
    });
    // Collects every heading the page ever shows. The sign-in screen has its own heading.
    await page.addInitScript(() => {
      const seen = new Set<string>();
      Object.assign(window, { seenHeadings: seen });
      new MutationObserver(() => {
        for (const item of document.querySelectorAll('h1')) seen.add(item.textContent ?? '');
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    for (const prefix of RETIRED) {
      for (const tail of ['/', '/atonota-login']) {
        await page.goto(`/${prefix}${tail}?ref=a%20b#product-pricing`);
        await expect(page.getByText(messages.en.lead, { exact: true })).toBeVisible();
        const url = new URL(page.url());
        expect(url.pathname + url.search + url.hash, prefix + tail).toBe(
          '/en-gb/?ref=a%20b#product-pricing',
        );
        const headings = await page.evaluate(() => [
          ...(window as unknown as { seenHeadings: Set<string> }).seenHeadings,
        ]);
        expect(headings, prefix + tail).toEqual([messages.en.title]);
      }
    }
    expect(problems).toEqual([]);
  });

  test('the back button leaves the page and skips the old address', async ({ page }) => {
    await page.goto('/tr/');
    await expect(page.getByText(messages.tr.lead, { exact: true })).toBeVisible();
    await page.goto('/de/');
    await expect(page).toHaveURL(/\/en-gb\/$/);
    await expect(page.getByText(messages.en.lead, { exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/tr\/$/);
    await expect(page.getByText(messages.tr.lead, { exact: true })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/en-gb\/$/);
  });
});
