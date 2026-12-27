// Browser verification of the 13-market billing address and tax number form (CW-P17).
import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

async function choose(page: Page, label: string | RegExp, option: string) {
  const selector = page
    .locator('.billing-field', { has: page.getByLabel(label) })
    .locator('.ant-select-selector');
  await selector.scrollIntoViewIfNeeded();
  await selector.click();
  await page.locator('.ant-select-item-option', { hasText: option }).last().click();
}

async function expectNoOverlap(blocks: Locator, least: number) {
  const boxes = await blocks.evaluateAll((elements) =>
    elements
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0)
      .map((box) => ({ top: box.top, bottom: box.bottom, left: box.left, right: box.right })),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(least);
  boxes.forEach((a, i) => {
    boxes.slice(i + 1).forEach((b, offset) => {
      const j = i + 1 + offset;
      const overlap =
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 &&
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5;
      expect(overlap, `block ${i} overlaps block ${j}`).toBe(false);
    });
  });
}

async function expectTokensAndReadability(page: Page) {
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    nativeSelects: document.querySelectorAll('select').length,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  expect(layout.nativeSelects).toBe(0);

  const metrics = await page.locator('.billing-page').evaluate((root) =>
    Array.from(
      root.querySelectorAll(
        'h1, h2, h3, p, label, legend, button, button > span, input, dd, dt, [role="alert"], [role="status"]',
      ),
    )
      .filter((element) => element.getBoundingClientRect().width > 0)
      .filter((element) => !element.matches('input[type="radio"], input[type="checkbox"]'))
      .map((element) => {
        const style = getComputedStyle(element);
        const firstFont = (style.fontFamily.split(',')[0] ?? '').replace(/['"]/g, '').trim();
        return {
          name: `${element.tagName} ${style.fontSize} ${(element.textContent ?? '').slice(0, 32)}`,
          size: Number.parseFloat(style.fontSize),
          firstFont,
          wrap: style.overflowWrap,
          ellipsis: style.textOverflow === 'ellipsis',
          clipped:
            element.scrollWidth > element.clientWidth + 1 &&
            !['INPUT', 'BUTTON'].includes(element.tagName),
        };
      }),
  );
  expect(metrics.length).toBeGreaterThan(0);
  expect(metrics.filter((m) => m.size < 14).map((m) => m.name)).toEqual([]);
  expect(
    metrics
      .filter((m) => !m.firstFont.startsWith('Outfit'))
      .map((m) => `${m.name} (${m.firstFont})`),
  ).toEqual([]);
  expect(metrics.some((m) => m.wrap === 'anywhere')).toBe(false);
  expect(metrics.filter((m) => m.ellipsis).map((m) => m.name)).toEqual([]);
  expect(metrics.filter((m) => m.clipped).map((m) => m.name)).toEqual([]);
}

test('CW-P17-A, CW-P17-B ve CW-P17-C: US eyalet ve ZIP kodu, CA K1A 0B1 posta kodu, CH UID vergi hatası', async ({
  page,
}) => {
  await page.goto('/_demo/billing');
  await expect(page.getByRole('heading', { level: 1, name: 'Fatura bilgileri' })).toBeVisible();

  const countryCombobox = page.getByLabel('Ülke veya bölge');
  await expect(countryCombobox).toHaveAttribute('role', 'combobox');

  // Focus indicator check: no surrounding outline ring on keyboard focus.
  await countryCombobox.focus();
  const focusRing = await countryCombobox.evaluate((el) => {
    const selector = el.closest('.ant-select-selector') ?? el;
    const style = getComputedStyle(selector);
    return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
  });
  expect(focusRing.outlineStyle === 'none' || focusRing.outlineWidth === '0px').toBe(true);

  const trNames = await page.evaluate(() => {
    const dn = new Intl.DisplayNames(['tr-TR'], { type: 'region' });
    return {
      US: dn.of('US') ?? 'US',
      CA: dn.of('CA') ?? 'CA',
      CH: dn.of('CH') ?? 'CH',
      AU: dn.of('AU') ?? 'AU',
    };
  });

  // CW-P17-A: US -> branded state Select and ZIP code field.
  await choose(page, 'Ülke veya bölge', trNames.US);
  const stateCombobox = page.getByLabel('Eyalet');
  await expect(stateCombobox).toHaveAttribute('role', 'combobox');
  await expect(page.getByLabel('ZIP kodu')).toBeVisible();
  await choose(page, 'Eyalet', 'California');

  // CW-P17-B: CA -> postal code checked immediately against server rule; K1A 0B1 is accepted.
  await choose(page, 'Ülke veya bölge', trNames.CA);
  const caPostal = page.getByLabel('Posta kodu');
  await caPostal.fill('12345');
  await expect(page.getByText('Seçilen ülke için geçerli bir posta kodu yazın.')).toBeVisible();
  await caPostal.fill('K1A 0B1');
  await expect(page.getByText('Seçilen ülke için geçerli bir posta kodu yazın.')).toHaveCount(0);

  await page.getByLabel(/^Ad ya da şirket unvanı/).fill('Örnek Kurum');
  await page.getByLabel(/^Adres$/).fill('111 Wellington Street');
  await page.getByLabel(/^Şehir$/).fill('Ottawa');
  await choose(page, /^(?:Eyalet|İl)$/, 'Ontario');
  await page.getByRole('button', { name: 'Taslağı kaydet' }).click();
  await expect(page.getByText('Taslak kaydedildi.')).toBeVisible();

  // AU -> ABN label.
  await choose(page, 'Ülke veya bölge', trNames.AU);
  await expect(page.getByLabel(/^ABN\b/)).toBeVisible();

  // CW-P17-C: CH -> UID label and wrong UID format shows catalog error under the field.
  await choose(page, 'Ülke veya bölge', trNames.CH);
  const uidField = page.getByLabel(/^UID\b/);
  await expect(uidField).toBeVisible();
  await uidField.fill('CHE-123');
  await expect(page.getByText('Seçilen ülke için geçerli bir vergi numarası yazın.')).toBeVisible();

  await expectTokensAndReadability(page);
});

test('CW-P17-D: ru-RU dilinde 320 CSS px genişlikte alan adları kesilmez ve sayfa yatay taşmaz', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/_demo/billing?lang=ru-RU');

  const ruUsName = await page.evaluate(
    () => new Intl.DisplayNames(['ru-RU'], { type: 'region' }).of('US') ?? 'US',
  );
  await expect(page.getByLabel('Страна или регион')).toBeVisible();
  await choose(page, 'Страна или регион', ruUsName);
  await expect(page.getByLabel('Штат')).toBeVisible();
  await expect(page.getByLabel('ZIP-код')).toBeVisible();

  // Trigger validation errors as well so long Russian sentences are measured at 320 CSS px.
  await page.getByLabel('ZIP-код').fill('ABC');
  await page.getByRole('button', { name: 'Сохранить черновик' }).click();

  await expectTokensAndReadability(page);
  await expectNoOverlap(page.locator('.billing-form > *'), 6);
});
