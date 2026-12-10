import { expect, test } from '../setup/playwright-fixtures';

const DEMO = '/_demo/foundation';

/**
 * The overlay blur (backdrop-filter) is very expensive in a software-rendered browser.
 * Linux WebKit in CI cannot paint a 1440 px wide frame for several seconds (AJA-2062).
 * When painting stalls, the transition stalls too and the colour stays at an intermediate value.
 * So the duration and easing test only disables the blur. The colour, duration and easing checks stay.
 * The blur itself is checked in the reduced-motion test. That test has no transition.
 */
const NO_BLUR_CSS =
  '.focus-dim-overlay { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }';

test.describe('odak perdesi hareketi', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.getByRole('heading', { level: 1, name: 'corecore' })).toBeVisible();
  });

  test('açılış ve kapanış merkezi süre ve eğriyle olur', async ({ page }) => {
    await page.addStyleTag({ content: NO_BLUR_CSS });
    const overlay = page.getByTestId('focus-dim-overlay');
    const toggle = page.getByTestId('dim-toggle');
    await expect(overlay).toHaveCSS('transition-property', /background-color/);
    await expect(overlay).toHaveCSS('transition-duration', '0.32s');
    await expect(overlay).toHaveCSS('transition-timing-function', 'cubic-bezier(0.65, 0, 0.35, 1)');
    await expect(overlay).toHaveCSS('background-color', /rgba\(\d+, \d+, \d+, 0\)/);

    await toggle.click();
    await expect(page.locator('body')).toHaveClass(/focus-dim-on/);
    await expect(toggle).toHaveClass(/focus-dim-source/);
    await expect(overlay).toHaveCSS('background-color', 'rgba(100, 116, 139, 0.33)');
    // The trigger element is above the overlay
    const [zOverlay, zSource] = await Promise.all([
      overlay.evaluate((el) => Number(getComputedStyle(el).zIndex)),
      toggle.evaluate((el) => Number(getComputedStyle(el).zIndex)),
    ]);
    expect(zSource).toBeGreaterThan(zOverlay);

    await toggle.click();
    await expect(page.locator('body')).not.toHaveClass(/focus-dim-on/);
    await expect(overlay).toHaveCSS('background-color', /rgba\(\d+, \d+, \d+, 0\)/);
  });

  test('koyu temada perde rengi koyu karardır', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('radiogroup', { name: 'Tema' }).getByText('Koyu', { exact: true }).click();
    await page.getByTestId('dim-toggle').click();
    await expect(page.getByTestId('focus-dim-overlay')).toHaveCSS(
      'background-color',
      'rgba(50, 58, 70, 0.66)',
    );
  });

  test('azaltılmış harekette geçiş yoktur', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const overlay = page.getByTestId('focus-dim-overlay');
    const duration = await overlay.evaluate((el) => getComputedStyle(el).transitionDuration);
    // WebKit returns an empty value for `transition: none`.
    expect(['0s', '']).toContain(duration);
    await expect(overlay).toHaveCSS('backdrop-filter', 'blur(0px)');
    await page.getByTestId('dim-toggle').click();
    await expect(overlay).toHaveCSS('background-color', 'rgba(100, 116, 139, 0.33)');
    // The open overlay blurs what is behind it. The value comes from the `--focus-dim-blur` variable.
    const blur = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--focus-dim-blur').trim(),
    );
    expect(blur).toMatch(/^[1-9]\d*px$/);
    await expect(overlay).toHaveCSS('backdrop-filter', `blur(${blur})`);
  });
});
