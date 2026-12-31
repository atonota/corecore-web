// CW-P16 in the browser: the terms follow the billing country and the UI language.
// The acceptance carries the SHA-256 digest of the drawn text. At 320 px the notice about another
// language stays readable.
import { createHash } from 'node:crypto';

import type { Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

async function choose(page: Page, label: string, option: string) {
  // The chosen value covers the search input, so the whole Select is the click target.
  await page.locator('.ant-select', { has: page.getByLabel(label) }).click();
  await page.locator('.ant-select-item-option', { hasText: option }).last().click();
}

async function requests(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { __billingRequests?: { method: string; body: unknown }[] })
        .__billingRequests ?? [],
  );
}

test('CW-P16-A ve B: DE ve de-DE ile istenen metin özetiyle kabul edilir', async ({ page }) => {
  await page.goto('/_demo/billing?lang=de-DE');
  await expect(page.getByText('Choose the billing country to see the terms.')).toBeVisible();
  await choose(page, 'Country or region', 'Germany');
  const text = 'Sie nutzen den Dienst zu diesen Bedingungen.';
  await expect(page.getByText(text)).toBeVisible();
  await expect(page.locator('.billing-terms-body')).toHaveAttribute('lang', 'de-DE');
  expect(await requests(page)).toContainEqual({
    method: 'getTerms',
    body: { country: 'DE', locale: 'de-DE' },
  });
  await expect(page.getByText(/not available in/)).toHaveCount(0);

  await page.getByRole('checkbox', { name: /I have read the terms/ }).check({ force: true });
  await page.getByRole('button', { name: 'Accept the terms' }).click();
  await expect(page.getByText(/You accepted version 2026-12-01/)).toBeVisible();
  expect(await requests(page)).toContainEqual({
    method: 'acceptTerms',
    body: {
      terms_id: 'terms-of-use',
      terms_version: '2026-12-01',
      jurisdiction: 'DE',
      shown_locale: 'de-DE',
      text_sha256: sha256(text),
    },
  });
});

test('CW-P16-C: fi-FI metni yoksa ekran metnin İngilizce olduğunu yazar', async ({
  page,
}, testInfo) => {
  await page.goto('/_demo/billing?lang=fi-FI');
  await choose(page, 'Country or region', 'United Kingdom');
  const text = 'You use the service under these terms in the United Kingdom.';
  await expect(page.getByText(text)).toBeVisible();
  await expect(
    page.getByText('The terms are not available in Finnish. The text below is in English.'),
  ).toBeVisible();
  await expect(page.locator('.billing-terms-body')).toHaveAttribute('lang', 'en-GB');

  // The notice and the text keep the shared readable size and do not spill out of the page.
  const layout = await page.evaluate(() => {
    const sizes = Array.from(
      document.querySelectorAll('.billing-terms [role="status"], .billing-terms-body'),
    ).map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    return {
      sizes,
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      font: Array.from(document.querySelectorAll('.billing-terms-body')).map(
        (element) => getComputedStyle(element).fontFamily,
      )[0],
    };
  });
  expect(layout.sizes.length).toBeGreaterThan(1);
  expect(layout.sizes.every((size) => size >= 14)).toBe(true);
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  expect(layout.font).toMatch(/^"?Outfit/);

  await testInfo.attach('cw-p16-other-language', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

test('yeni metin gelince eski onay kutusu ve kabul düğmesi çalışmaz', async ({ page }) => {
  await page.goto('/_demo/billing?lang=fi-FI');
  await choose(page, 'Country or region', 'United Kingdom');
  await expect(
    page.getByText('You use the service under these terms in the United Kingdom.'),
  ).toBeVisible();
  // A new country hides the old text. The new text needs a new tick.
  await page.getByRole('checkbox', { name: /I have read the terms/ }).check({ force: true });
  await choose(page, 'Country or region', 'Switzerland');
  await expect(
    page.getByText('You use the service under these terms in Switzerland.'),
  ).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /I have read the terms/ })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Accept the terms' })).toBeDisabled();
  expect((await requests(page)).filter((entry) => entry.method === 'acceptTerms')).toEqual([]);
});

test('CH requests fr-CH and identifies the English fallback', async ({ page }) => {
  await page.goto('/_demo/billing?lang=fr-CH');
  await choose(page, 'Country or region', 'Switzerland');
  await expect(page.locator('.billing-terms-body')).toHaveAttribute('lang', 'en-GB');
  await expect(
    page.getByText('The terms are not available in French. The text below is in English.'),
  ).toBeVisible();
  expect(await requests(page)).toContainEqual({
    method: 'getTerms',
    body: { country: 'CH', locale: 'fr-CH' },
  });
});
