import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { MOCK_SCENARIO_KEY } from '@/mocks/scenarios';
import { tokenColor } from '../../../tests/setup/odak-gostergesi';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function measureContrast(target: Locator): Promise<number> {
  return target.evaluate((el) => {
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g) ?? [];
      return {
        r: +(m[0] ?? 0),
        g: +(m[1] ?? 0),
        b: +(m[2] ?? 0),
        a: m[3] === undefined ? 1 : +m[3],
      };
    };
    type Rgba = ReturnType<typeof parse>;
    const blend = (f: Rgba, b: Rgba): Rgba => ({
      r: f.a * f.r + (1 - f.a) * b.r,
      g: f.a * f.g + (1 - f.a) * b.g,
      b: f.a * f.b + (1 - f.a) * b.b,
      a: 1,
    });
    const lum = (c: Rgba) => {
      const ch = (v: number) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
    };
    const layers: Rgba[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c.a > 0) layers.unshift(c);
      if (c.a >= 1) break;
    }
    let surface: Rgba = parse(getComputedStyle(document.body).backgroundColor);
    if (surface.a < 1) surface = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers) surface = blend(layer, surface);
    const fg = blend(parse(getComputedStyle(el).color), surface);
    const [hi, lo] = [lum(fg), lum(surface)].sort((a, b) => b - a);
    return Math.round((((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)) * 100) / 100;
  });
}

test.describe('G-67 tenant branding in the live shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  });

  test('shows the default theme and monogram when the tenant defines no brand', async ({
    page,
  }) => {
    await page.goto(LIST);
    await expect(page.locator('.shell')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('ORNEK-0001').first()).toBeVisible({ timeout: 15_000 });
    await settle(page);

    expect(await tokenColor(page, '--color-primary')).toBe('rgb(0, 170, 204)');
    await expect(page.locator('.shell-identity .shell-logo')).toBeVisible();
    await expect(page.locator('img.shell-logo-img')).toHaveCount(0);
    await noHorizontalOverflow(page);
  });

  test('renders the tenant logo without overflow at 320 px, applies primary colour and keeps focus rules', async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      sessionStorage.setItem(key, 'kiraci-markasi');
    }, MOCK_SCENARIO_KEY);

    await page.goto(LIST);
    await expect(page.locator('.shell')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('ORNEK-0001').first()).toBeVisible({ timeout: 15_000 });

    const headerLogo = page.locator('.shell-identity img.shell-logo-img');
    await expect(headerLogo).toBeVisible();
    await expect
      .poll(() => headerLogo.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    expect(await tokenColor(page, '--color-primary')).toBe('rgb(10, 125, 90)');
    await noHorizontalOverflow(page);

    const bounds = await headerLogo.evaluate((img) => {
      const rect = img.getBoundingClientRect();
      const header = img.closest('.shell-identity')?.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        right: rect.right,
        headerRight: header?.right ?? 0,
      };
    });
    expect(bounds.width).toBeGreaterThan(0);
    expect(bounds.height).toBeLessThanOrEqual(31);
    expect(bounds.right).toBeLessThanOrEqual(bounds.headerRight);

    // Links on the record list use the tenant link colour token with >= 4.5:1 contrast.
    const recordLink = page.getByRole('link', { name: 'ORNEK-0001' }).first();
    await expect(recordLink).toBeVisible();
    await expect(recordLink).toHaveCSS('color', await tokenColor(page, '--color-link'));
    expect(await measureContrast(recordLink)).toBeGreaterThanOrEqual(4.5);

    // Focus rules: keyboard mode draws a single underline, never a surrounding ring.
    await page.keyboard.press('Tab');
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
    const focusRgb = await tokenColor(page, '--focus-indicator-color');
    await recordLink.focus();
    await expect(recordLink).toBeFocused();
    await expect(recordLink).toHaveCSS('outline-style', 'none');
    await expect(recordLink).toHaveCSS('text-decoration-line', 'underline');
    await expect(recordLink).toHaveCSS('text-decoration-thickness', '2px');
    await expect(recordLink).toHaveCSS('text-decoration-color', focusRgb);

    // Open menu on narrow viewports to check the drawer logo and menu item focus underline too.
    const menuBtn = page.getByRole('button', { name: 'Menüyü aç' });
    if (await menuBtn.isVisible()) {
      await menuBtn.focus();
      await expect(menuBtn).toHaveCSS('outline-style', 'none');
      await expect
        .poll(() => menuBtn.evaluate((el) => getComputedStyle(el, '::after').opacity))
        .toBe('1');
      await menuBtn.click();
      await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
    }
    const sidebarLogo = page.locator('.shell-sb img.shell-logo-img');
    await expect(sidebarLogo).toBeVisible();
    await noHorizontalOverflow(page);

    // Primary buttons also use the tenant primary colour with >= 4.5:1 contrast.
    // The home page has no primary button (CW-P63), the "page not found" screen has one.
    await page.goto('/olmayan-sayfa');
    const primaryBtn = page.locator('main .ant-btn-primary:not(.ant-btn-dangerous)').first();
    await expect(primaryBtn).toBeVisible({ timeout: 15_000 });
    await expect(primaryBtn).toHaveCSS('background-color', 'rgb(10, 125, 90)');
    expect(await measureContrast(primaryBtn)).toBeGreaterThanOrEqual(4.5);
  });

  test('chooses readable button and link colours when the tenant colour has poor contrast (#ffeb3b)', async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      sessionStorage.setItem(key, 'kiraci-acik-renk');
    }, MOCK_SCENARIO_KEY);

    await page.goto('/');
    await expect(page.locator('.shell')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible({
      timeout: 15_000,
    });
    await expect.poll(() => tokenColor(page, '--color-primary')).toBe('rgb(255, 235, 59)');
    await settle(page);
    await noHorizontalOverflow(page);

    // Links do not render yellow-on-white; they use the darkened readable link token (>= 4.5:1).
    const linkRgb = await tokenColor(page, '--color-link');
    expect(linkRgb).not.toBe('rgb(255, 235, 59)');

    const axe = await new AxeBuilder({ page })
      .include('.shell')
      .withRules(['color-contrast'])
      .analyze();
    expect(axe.violations).toEqual([]);

    // The home page has no primary button (CW-P63), the "page not found" screen has one.
    await page.goto('/olmayan-sayfa');
    // Primary button uses the yellow brand background with dark readable text (>= 4.5:1).
    const primaryBtn = page.locator('main .ant-btn-primary:not(.ant-btn-dangerous)').first();
    await expect(primaryBtn).toBeVisible();
    await expect(primaryBtn).toHaveCSS('background-color', 'rgb(255, 235, 59)');
    expect(await measureContrast(primaryBtn)).toBeGreaterThanOrEqual(4.5);
  });
});
