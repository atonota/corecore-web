import { expect, test } from '../setup/playwright-fixtures';

/**
 * Visual regression gate (G-74, AJA-6429). Each demo page is compared with its reference image.
 * References come only from the Linux CI runner. On macOS the test is skipped.
 * The refresh procedure is in AGENTS.md ("Görsel regresyon kapısı").
 */
/** Pages show the time (for example "Güncel · 10:42"). The clock is fixed so the image does not change. */
const FIXED_TIME = new Date('2026-11-30T07:00:00Z');

const PAGES = [
  { name: 'foundation', path: '/_demo/foundation' },
  { name: 'controls', path: '/_demo/controls' },
  { name: 'shell', path: '/_demo/shell' },
] as const;

test.skip(process.platform !== 'linux', 'Görsel referanslar yalnız Linux koşucusunda geçerlidir.');

for (const { name, path } of PAGES) {
  test(`görsel: ${name}`, async ({ page }) => {
    // Motion stops before the page opens, so the theme is not rebuilt during the capture.
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.clock.setFixedTime(FIXED_TIME);
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('body')).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}
