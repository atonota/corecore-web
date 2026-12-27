import { expect, test } from '../setup/playwright-fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/_demo/controls');
  await page.locator('.controls-demo').waitFor();
});

test('CW-P24-A keeps Japanese punctuation with the preceding character', async ({ page }) => {
  const sample = page.getByText('日本語。', { exact: true });
  await sample.evaluate((el) => {
    // Measure the installed fallback font without assuming a full em per glyph.
    const prefix = document.createRange();
    prefix.setStart(el.firstChild!, 0);
    prefix.setEnd(el.firstChild!, 3);
    el.style.inlineSize = `${Math.ceil(prefix.getBoundingClientRect().width)}px`;
  });
  await expect(sample).toHaveCSS('line-break', 'strict');
  const [first, last, stop] = await sample.evaluate((el) =>
    [0, 2, 3].map((i) => {
      const range = document.createRange();
      range.setStart(el.firstChild!, i);
      range.setEnd(el.firstChild!, i + 1);
      return range.getBoundingClientRect().top;
    }),
  );
  expect(last).toBeGreaterThan(first!);
  expect(stop).toBe(last);
});

test('CW-P24-B replaces inherited Chinese and Korean italics with emphasis', async ({ page }) => {
  for (const lang of ['zh-Hant', 'ko']) {
    const sample = page.locator(`.controls-demo span[lang="${lang}"]`);
    await expect(sample.locator('em')).toHaveCSS('font-style', 'normal');
    await expect(sample.locator('em')).toHaveCSS('text-emphasis-style', /dot/);
    await expect(sample.locator('em')).toHaveCSS('line-break', 'strict');
  }
});

test('CW-P24-C exposes the base and reading separately in vertical text', async ({ page }) => {
  const ruby = page.locator('.controls-demo ruby');
  await expect(ruby).toHaveCSS('writing-mode', 'vertical-rl');
  await expect(ruby.locator('rt')).toHaveText('にほん');
  expect(
    await ruby.locator('rt').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  expect(await ruby.ariaSnapshot()).toMatch(/日本\n.*にほん/);
});
