// CW-P36: payment methods, credit, bank transfer and consent history in the browser.
// The demo page stands in for Press with a fake payment client. No real service is reached.
// The shared catalogue follows the app language, which is Turkish in the e2e build.
import AxeBuilder from '@axe-core/playwright';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset['copied'] = value;
        },
      },
    });
  });
});

test('CW-P36-C a suspended team reaches the payment section from the warning', async ({ page }) => {
  await page.goto('/_demo/billing?suspended=1');
  const warning = page.getByRole('alert').filter({ hasText: 'Takımınız askıda.' });
  // The demo page and the catalogue load lazily. WebKit can take longer than the default wait.
  await expect(warning).toBeVisible({ timeout: 20_000 });
  await warning.getByRole('link', { name: 'Ödeme bölümüne gidin' }).click();
  await expect(page.locator('#billing-payments')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Ödeme yöntemleri' })).toBeInViewport();
});

test('CW-P36-A a card opens in the 80% bottom sheet and removal needs confirmation', async ({
  page,
}) => {
  await page.goto('/_demo/billing');
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Missing viewport');

  const name = 'Son dört hanesi 4242 olan kart, varsayılan';
  await page.getByRole('button', { name }).click();
  const sheet = page.getByRole('dialog', { name });
  await expect(sheet).toBeVisible();
  await expect
    .poll(async () => Math.round((await sheet.boundingBox())?.height ?? 0))
    .toBe(Math.round(viewport.height * 0.8));

  await sheet.getByRole('button', { name: 'Kartı sil' }).click();
  const confirm = page.getByRole('dialog', { name: 'Son dört hanesi 4242 olan kart silinsin mi?' });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByText('Bu kart varsayılan kartınızdır.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  expect(await page.evaluate(() => window.__billingRequests ?? [])).toEqual([]);
  await expect(page.getByRole('button', { name })).toBeVisible();
});

test('CW-P36-B the PRS- reference is copied with one tap and announced', async ({ page }) => {
  await page.goto('/_demo/billing');
  await page.getByText('Havale ve EFT').click();
  await expect(page.getByText('PRS-4821', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kodu kopyalayın' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Kod kopyalandı.' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-copied', 'PRS-4821');

  // The page never scrolls sideways and no payment text is smaller than 14 CSS px.
  const layout = await page.evaluate(() => {
    const root = document.getElementById('billing-payments');
    const sizes = [...(root?.querySelectorAll('*') ?? [])]
      .filter((el) => el.childNodes.length && el.textContent?.trim())
      .map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      smallest: Math.min(...sizes),
    };
  });
  expect(layout.overflow).toBe(0);
  expect(layout.smallest).toBeGreaterThanOrEqual(14);

  const axe = await new AxeBuilder({ page })
    .include('#billing-payments')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
});
