import { join } from 'node:path';

import { brandDocument, readBrand } from '../../../scripts/brand.mjs';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * The panel reads its name, colours and logo from the brand folder at start-up (AJA-4625).
 * The preview server serves the repository brand folder. The test reads the expected values from
 * the same folder; it does not write the owner's values.
 */
const brand = brandDocument(readBrand(join(import.meta.dirname, '..', '..', '..', 'brand')));

test('sayfa başlığı ve üst çubuktaki ad marka klasöründen gelir', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(brand.appName);
  await expect(
    page.locator('.shell-brand').getByText(brand.appName, { exact: true }),
  ).toBeVisible();
});

test('birincil renk marka klasöründen gelir', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(brand.appName);
  // The design styles are added when the app first renders.
  await expect
    .poll(() =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--color-primary')
          .trim()
          .toLowerCase(),
      ),
    )
    .toBe(brand.tokens.color.primary);
});

test('sunucu yalnız tarayıcının okuyacağı marka dosyalarını verir', async ({ request }) => {
  const doc = await request.get('/brand/brand.json');
  expect(doc.ok()).toBe(true);
  expect(await doc.json()).toEqual(brand);
  for (const path of ['brand.env', 'tokens.json', 'retired-names.txt']) {
    expect((await request.get(`/brand/${path}`)).status(), path).toBe(404);
  }
});
