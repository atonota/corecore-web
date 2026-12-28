import { expect, test } from '../../../tests/setup/playwright-fixtures';

test('CW-P15-A visitor saves only performance', async ({ page }) => {
  await page.goto('/atonota-login');
  await page.getByRole('button', { name: 'Tercihleri düzenle' }).click();
  await page.getByLabel('Performans', { exact: true }).check();
  const request = page.waitForRequest((r) => r.url().endsWith('.save_preferences'));
  await page.getByRole('button', { name: 'Tercihleri kaydet' }).click();
  await expect(page.getByText('Tercihleriniz kaydedildi.')).toBeVisible();
  expect((await request).postDataJSON().preferences).toEqual({
    performance: true,
    product_analytics: false,
    advertising_measurement: false,
    personalization: false,
  });
});

test('CW-P15-B withdraw in settings', async ({ page }) => {
  await page.goto('/settings');
  const controls = page.locator('[data-consent]');
  await controls.waitFor();
  await expect(controls.getByRole('checkbox')).toHaveCount(4);
  for (const box of await controls.getByRole('checkbox').all()) await box.check();
  await controls.getByRole('button', { name: 'Tercihleri kaydet' }).click();
  await expect(controls.getByText('Tercihleriniz kaydedildi.')).toBeVisible();
  const withdrawal = page.waitForRequest((r) => r.url().endsWith('.withdraw_consent'));
  await page.getByRole('button', { name: 'Rızamı geri al' }).click();
  expect((await withdrawal).postDataJSON()).toEqual({});
  await expect(page.getByText('Rızanızı geri aldınız.')).toBeVisible();
  await expect(page.locator('[data-consent] input:checked')).toHaveCount(0);
});

test('CW-P15-C no measurement before consent', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      (url.protocol.startsWith('http') && url.origin !== baseURL) ||
      url.pathname.endsWith('.measure')
    )
      requests.push(url.href);
  });
  await page.goto('/atonota-login');
  await expect(page.getByRole('button', { name: 'Reddet', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Tercihleri düzenle' }).click();
  await expect(page.locator('[data-consent] input')).toHaveCount(4);
  await expect(page.locator('[data-consent] input:checked')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('CW-P15-D English preferences fit the viewport', async ({ page }) => {
  await page.goto('/en-gb/');
  const section = page.locator('[data-consent]');
  await section.getByRole('button', { name: 'Edit preferences' }).click();
  await expect(section.getByRole('button', { name: 'Save preferences' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const button of await section.getByRole('button').all()) {
    expect(
      await button.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight &&
          parseFloat(getComputedStyle(el).fontSize) >= 14,
      ),
    ).toBe(true);
  }
});
