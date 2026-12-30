// CW-P36: payment methods, credit, bank transfer and consent history in the browser.
// The demo page stands in for Press with a fake payment client. No real service is reached.
// The shared catalogue follows the app language, which is Turkish in the e2e build.
import AxeBuilder from '@axe-core/playwright';

import { isBottomBarOnly, splitShadows, tokenColor } from '../../../../tests/setup/odak-gostergesi';
import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';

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
  // Tab turns the visible focus on. The heading takes the focus and its line is on the screen.
  await page.keyboard.press('Tab');
  const link = warning.getByRole('link', { name: 'Ödeme bölümüne gidin' });
  await link.press('Enter');
  const heading = page.getByRole('heading', { name: 'Ödeme yöntemleri' });
  await expect(heading).toBeFocused();
  const color = await tokenColor(page, '--focus-indicator-color');
  await expect
    .poll(async () => {
      const { shadow, uncovered } = await heading.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return {
          shadow: getComputedStyle(el).boxShadow,
          // The first point is on the line. The second one is in the content below it: a line
          // that touches the fixed bottom bar cannot be told apart from the bar.
          uncovered:
            document.elementFromPoint(box.left + 4, box.bottom - 1) === el &&
            !!document
              .elementFromPoint(box.left + 4, box.bottom + 48)
              ?.closest('#billing-payments'),
        };
      });
      return uncovered && splitShadows(shadow).some((part) => isBottomBarOnly(part, color));
    })
    .toBe(true);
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

  await sheet.getByRole('button', { name: 'Kartı silin' }).click();
  const confirm = page.getByRole('dialog', { name: 'Son dört hanesi 4242 olan kart silinsin mi?' });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByText('Bu kart varsayılan kartınızdır.')).toBeVisible();
  await page.keyboard.press('Escape');
  // WebKit on Linux draws in software. One frame with the sheet's layered shadow can take
  // seconds there, and the closing motion waits for that frame. WebKit on macOS has no such pause.
  await expect(confirm).toBeHidden({ timeout: 20_000 });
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
  const action = sheet.getByRole('button', { name: 'Varsayılan yapın' });
  await action.press('Enter');
  const alert = sheet.getByRole('alert');
  await expect(alert).toContainText('Yeniden denemeden önce son durumu kontrol edin.');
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
  await page
    .getByRole('dialog', { name })
    .getByRole('button', { name: 'Varsayılan yapın' })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Varsayılan kartınız değişti.' }),
  ).toBeVisible();
  const row = page.getByRole('button', { name: name + ', varsayılan' });
  await expect(row).toBeFocused();

  await row.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Kartı silin' }).click();
  const confirm = page.getByRole('dialog', { name: 'Son dört hanesi 5678 olan kart silinsin mi?' });
  await confirm.getByRole('button', { name: 'Kartı silin' }).click();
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

test('the budget form is not wider than the other form of the page', async ({ page }) => {
  await page.goto('/_demo/billing');
  const width = (form: Locator) => form.evaluate((el) => el.getBoundingClientRect().width);
  const budget = page.locator('#billing-payments form');
  await expect(budget).toBeVisible({ timeout: 20_000 });
  const max = await budget.evaluate((el) =>
    parseFloat(getComputedStyle(el).getPropertyValue('--form-max-width')),
  );
  expect(await width(budget)).toBeLessThanOrEqual(max);
  expect(await width(budget)).toBe(await width(page.locator('form').last()));
});

for (const [lang, field, save, text, amount] of [
  ['tr', 'Bütçe uyarısı (TRY)', 'Bütçeyi kaydedin', '3.000', 3000],
  ['tr', 'Bütçe uyarısı (TRY)', 'Bütçeyi kaydedin', '3.000,50', 3000.5],
  ['tr', 'Bütçe uyarısı (TRY)', 'Bütçeyi kaydedin', '3000', 3000],
  ['tr', 'Bütçe uyarısı (TRY)', 'Bütçeyi kaydedin', '3000,5', 3000.5],
  ['en-GB', 'Budget alert (TRY)', 'Save budget', '3,000.50', 3000.5],
] as const) {
  test(`the typed budget ${text} is sent as ${amount} (${lang})`, async ({ page }) => {
    await page.goto(`/_demo/billing?app=${lang}`);
    const input = page.getByLabel(field);
    await input.click({ timeout: 20_000 });
    await input.press('ControlOrMeta+a');
    await input.pressSequentially(text);
    await page.getByRole('button', { name: save }).click();
    await expect
      .poll(() => page.evaluate(() => window.__billingRequests ?? []))
      .toEqual([{ method: 'saveBudget', body: { limitTry: 5000, warningTry: amount } }]);
  });
}

test('an unclear amount is not sent, and the field explains it', async ({ page }) => {
  await page.goto('/_demo/billing');
  const input = page.getByLabel('Harcama sınırı (TRY)');
  await input.click({ timeout: 20_000 });
  await input.press('ControlOrMeta+a');
  await input.pressSequentially('5.00');
  await input.press('Enter');
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveAccessibleDescription(/geçerli bir sayı olmalıdır\. Örnek: 1\.234,56/);
  expect(await page.evaluate(() => window.__billingRequests ?? [])).toEqual([]);
});

test('an unknown result can be checked without losing the typed budget', async ({ page }) => {
  await page.goto('/_demo/billing?fail=1');
  const input = page.getByLabel('Bütçe uyarısı (TRY)');
  await input.fill('1234', { timeout: 20_000 });
  const name = 'Son dört hanesi 5678 olan kart';
  await page.getByRole('button', { name, exact: true }).click();
  const sheet = page.getByRole('dialog', { name });
  await sheet.getByRole('button', { name: 'Varsayılan yapın' }).click();
  await sheet.getByRole('button', { name: 'Son durumu gösterin' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Son durum bu.' })).toBeVisible();
  await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
  await expect(input).toHaveValue('1.234,00');
});

test('the gap between parts is larger than the gap inside a part', async ({ page }) => {
  await page.goto('/_demo/billing');
  const root = page.locator('#billing-payments');
  await expect(root.locator('form')).toBeVisible({ timeout: 20_000 });
  const gaps = await root.evaluate((el) => {
    const gap = (node: Element) => parseFloat(getComputedStyle(node).rowGap);
    return {
      page: gap(el.closest('.billing-page') ?? el),
      between: gap(el),
      inside: Math.max(...[...el.querySelectorAll(':scope > section')].map(gap)),
      parts: el.querySelectorAll(':scope > section').length,
    };
  });
  expect(gaps.parts).toBe(4);
  expect(gaps.between).toBeGreaterThan(gaps.inside);
  expect(gaps.page).toBeGreaterThan(gaps.inside);
});

test('the whole payment section fits the screen with 200% text', async ({ page }) => {
  await page.goto('/_demo/billing');
  const root = page.locator('#billing-payments');
  await expect(root.locator('form')).toBeVisible({ timeout: 20_000 });
  await root.locator('summary').click();
  await page.getByLabel('Harcama sınırı (TRY)').fill('5.00');
  await page.getByRole('button', { name: 'Bütçeyi kaydedin' }).click();
  await root.evaluate((el) => {
    // The sizes are read first, so a child of a grown element does not grow twice.
    const sizes = [...el.querySelectorAll<HTMLElement>('*')].map(
      (node) => [node, parseFloat(getComputedStyle(node).fontSize)] as const,
    );
    for (const [node, size] of sizes) node.style.fontSize = `${size * 2}px`;
  });
  await expect
    .poll(() =>
      root.evaluate((el) => {
        const edge = document.documentElement.clientWidth;
        const wide = [...el.querySelectorAll<HTMLElement>('*')].filter((node) => {
          const box = node.getBoundingClientRect();
          // The touch area of a button is larger than the button, so its text is measured.
          const text = document.createRange();
          text.selectNodeContents(node);
          const end = text.getBoundingClientRect().right;
          return box.width > 0 && (Math.max(box.right, end) > edge + 0.5 || end > box.right + 1);
        });
        return [
          document.documentElement.scrollWidth - edge,
          ...wide.map((node) => `${node.tagName} ${node.textContent}`),
        ];
      }),
    )
    .toEqual([0]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the payment section has enough contrast in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto('/_demo/billing?suspended=1');
    const root = page.locator('#billing-payments');
    await expect(root.locator('form')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await root.locator('summary').click();
    await page.getByLabel('Harcama sınırı (TRY)').fill('5.00');
    await page.getByRole('button', { name: 'Bütçeyi kaydedin' }).click();
    await expect(root.locator('[aria-invalid="true"]')).toBeVisible();
    const axe = () => new AxeBuilder({ page }).withRules(['color-contrast']);
    const section = await axe().include('.billing-page').analyze();
    expect(section.violations).toEqual([]);
    expect(section.passes.map((rule) => rule.id)).toContain('color-contrast');

    await root.locator('.billing-invoice-name').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect((await axe().include('[role="dialog"]').analyze()).violations).toEqual([]);
  });
}
