import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

/**
 * CW-P11: chart and indicator numbers follow the language. The rise colour follows the boot data.
 * The mock server stands in for the boot data. It reads these keys from session storage (`src/mocks`).
 */
const DEMO = '/_demo/genui';
const SCENARIO_KEY = 'atonota.mock-senaryo';
const STORED_LANGUAGE_KEY = 'atonota.mock-dil';

async function store(page: Page, key: string, value: string) {
  await page.addInitScript(([k, v]) => sessionStorage.setItem(k, v), [key, value] as const);
}

function numbers(page: Page) {
  return page.locator('[data-demo="numbers"]');
}

async function open(page: Page, lang: string) {
  await page.goto(DEMO);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(numbers(page).locator('[data-genui="chart"]')).toBeVisible();
}

test('CW-P11-A Almancada çubukta 1.234,5 ve değişimde +3,2 yazar', async ({ page }) => {
  await store(page, STORED_LANGUAGE_KEY, 'de-DE');
  await open(page, 'en-GB');
  const demo = numbers(page);
  await expect(demo.locator('.genui-bar-v').first()).toHaveText('1.234,5');
  await expect(demo.getByRole('img')).toHaveAccessibleName(/Ocak: 1\.234,5/);
  await expect(demo.locator('.genui-delta').first()).toHaveText('+3,2%');
  await expect(demo.locator('.genui-delta').nth(1)).toHaveText('-1,4%');
});

test('İngilizcede çubukta 1,234.5 ve değişimde +3.2 yazar', async ({ page }) => {
  await store(page, SCENARIO_KEY, 'dil-en');
  await open(page, 'en-GB');
  const demo = numbers(page);
  await expect(demo.locator('.genui-bar-v').first()).toHaveText('1,234.5');
  await expect(demo.locator('.genui-delta').first()).toHaveText('+3.2%');
});

/** Resolves a CSS colour inside the GenUI root. Example: `var(--ai-error)`. */
async function resolved(page: Page, color: string) {
  return numbers(page)
    .locator('.genui')
    .evaluate((root, value) => {
      const probe = document.createElement('span');
      probe.style.color = value;
      root.append(probe);
      const out = getComputedStyle(probe).color;
      probe.remove();
      return out;
    }, color);
}

/** WCAG contrast ratio of two computed `rgb()` colours. */
function contrast(a: string, b: string): number {
  const lum = (color: string) => {
    const [r, g, bl] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => {
      const c = Number(part) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`CW-P11-C açılış verisi kırmızı artış isterse artış --color-rise ile kırmızı çizilir (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await store(page, SCENARIO_KEY, 'artis-kirmizi');
    await open(page, 'tr-TR');
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    const rise = numbers(page).locator('.genui-delta.is-rise');
    const fall = numbers(page).locator('.genui-delta.is-fall');
    await expect(rise).toHaveText('+3,2%');
    await expect(rise.locator('svg')).toBeVisible();
    await expect(fall.locator('svg')).toBeVisible();
    const red = await resolved(page, 'var(--ai-trend-red)');
    const green = await resolved(page, 'var(--color-ok)');
    expect(red).not.toBe(green);
    expect(await resolved(page, 'var(--color-rise)')).toBe(red);
    await expect(rise).toHaveCSS('color', red);
    await expect(fall).toHaveCSS('color', green);
    const [r, g, bl] = (red.match(/\d+/g) ?? []).map(Number) as [number, number, number];
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(bl);
    // Colour is readable on the indicator card: at least 4.5:1 (WCAG 1.4.3).
    const card = await numbers(page)
      .locator('.genui-kpi')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(contrast(red, card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(green, card)).toBeGreaterThanOrEqual(4.5);
  });
}

test('alan yoksa artış bugünkü iyi rengiyle çizilir', async ({ page }) => {
  await open(page, 'tr-TR');
  const first = numbers(page).locator('.genui-delta').first();
  await expect(first).toHaveClass(/is-good/);
  await expect(first).toHaveCSS('color', await resolved(page, 'var(--ai-success)'));
});

test('sayılar 14 CSS px altına inmez ve sayfa yatay taşmaz', async ({ page }) => {
  await store(page, STORED_LANGUAGE_KEY, 'de-DE');
  await open(page, 'en-GB');
  const sizes = await numbers(page)
    .locator('.genui-bar-v, .genui-bar-l, .genui-delta, .genui-kpi-label')
    .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  const font = await numbers(page)
    .locator('.genui-delta')
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font.split(',')[0]).toMatch(/Outfit/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
