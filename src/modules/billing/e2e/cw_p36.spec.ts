// CW-P36: payment methods, credit, bank transfer and consent history in the browser.
// The demo page stands in for Press with a fake payment client. No real service is reached.
// The shared catalogue follows the app language, which is Turkish in the e2e build.
import AxeBuilder from '@axe-core/playwright';

import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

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

/** Words that sit on more than one line, and boxes wider than the viewport. */
const splitWords = (page: Page) =>
  page.locator('.billing-static-row').evaluateAll((rows) => {
    const split: string[] = [];
    for (const row of rows) {
      if (row.scrollWidth > row.clientWidth) split.push('overflow: ' + row.textContent);
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          if (lines.size > 1) split.push(word[0]);
        }
      }
    }
    return split;
  });

test('the consent history never splits a word, also with 200% text', async ({ page }) => {
  await page.goto('/_demo/billing');
  const rows = page.locator('.billing-static-row');
  await expect(rows).toHaveCount(2, { timeout: 20_000 });
  const size = await rows.first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  for (const scale of [1, 2]) {
    await rows.evaluateAll(
      (els, px) => els.forEach((el) => (el.style.fontSize = px)),
      `${size * scale}px`,
    );
    for (const width of [320, 360, 375, 390]) {
      await page.setViewportSize({ width, height: 740 });
      // The shell changes its layout a moment after the resize.
      await expect.poll(() => splitWords(page), `${width} px, text × ${scale}`).toEqual([]);
    }
  }
});

test('a failed "make default" is shown in the open sheet and in view', async ({ page }) => {
  await page.goto('/_demo/billing?fail=1');
  const name = 'Son dört hanesi 5678 olan kart';
  await page.getByRole('button', { name, exact: true }).click();
  const sheet = page.getByRole('dialog', { name });
  // Safari does not focus a clicked button, so the keyboard shows that the focus stays.
  const action = sheet.getByRole('button', { name: 'Varsayılan yap' });
  await action.press('Enter');
  const alert = sheet.getByRole('alert');
  await expect(alert).toContainText('İşlemin sonucu bilinmiyor.');
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(action).toBeFocused();
});

test('a success keeps the page, the focus and the suspension warning', async ({ page }) => {
  await page.goto('/_demo/billing?suspended=1');
  const warning = page.getByRole('alert').filter({ hasText: 'Takımınız askıda.' });
  await expect(warning).toBeVisible({ timeout: 20_000 });
  await warning.evaluate((el) => el.setAttribute('data-first', ''));

  const name = 'Son dört hanesi 5678 olan kart';
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('dialog', { name }).getByRole('button', { name: 'Varsayılan yap' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Varsayılan kartınız değişti.' }),
  ).toBeVisible();
  const row = page.getByRole('button', { name: name + ', varsayılan' });
  await expect(row).toBeFocused();

  await row.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Kartı sil' }).click();
  const confirm = page.getByRole('dialog', { name: 'Son dört hanesi 5678 olan kart silinsin mi?' });
  await confirm.getByRole('button', { name: 'Kartı sil' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Kart silindi.' })).toBeVisible();
  await expect(confirm).toBeHidden();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ödeme yöntemleri' })).toBeFocused();
  await expect(warning).toHaveAttribute('data-first', '');
});

test('the budget form keeps the focus and names the wrong field', async ({ page }) => {
  await page.goto('/_demo/billing');
  const warning = page.getByLabel('Bütçe uyarısı (TRY)');
  await warning.fill('');
  await warning.press('Enter');
  await expect(warning).toBeFocused();
  await expect(warning).toHaveAccessibleDescription('Sıfır ya da daha büyük bir tutar yazın.');
  await warning.fill('3000');
  await warning.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Bütçe kaydedildi.' })).toBeVisible();
  await expect(warning).toBeFocused();
  await expect(warning).not.toHaveAttribute('aria-invalid', 'true');
});
