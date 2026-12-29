import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

const HARNESS = '/src/views/record/harness/';
const APP = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;

/** Two frames: the browser moves the page, then the record view corrects it. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Presses `key` 40 times. Returns the controls the header covers. */
async function covered(page: Page, key: 'Tab' | 'Shift+Tab') {
  await page.evaluate((forward) => {
    const all = [
      ...document.querySelectorAll<HTMLElement>('.rv-body :is(button, input):not(:disabled)'),
    ];
    (forward ? all[0] : all.at(-1))?.focus();
  }, key === 'Tab');
  const bad: string[] = [];
  let count = 0;
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press(key);
    await settle(page);
    const now = await page.evaluate(() => {
      const el = document.activeElement;
      const header = document.querySelector('.rv-header');
      if (!el?.closest('.rv-body') || !header) return null;
      const frame =
        el.closest('.ant-select, .ant-checkbox-wrapper, .ant-input-affix-wrapper') ?? el;
      const box = frame.getBoundingClientRect();
      const hidden = header.getBoundingClientRect().bottom - box.top;
      // A tab panel is taller than the screen, so its top edge may stay above.
      const tall = el.getAttribute('role') === 'tabpanel';
      return { bad: !tall && hidden > 0.5, name: `${el.tagName} ${el.className}: ${hidden}` };
    });
    if (!now) continue;
    count += 1;
    if (now.bad) bad.push(now.name);
  }
  return { count, bad };
}

test.describe('sabit başlık odaktaki alanı örtmez', () => {
  for (const [name, url] of [
    ['kayıt formu', HARNESS],
    ['uygulama içinde', APP],
  ] as const)
    for (const key of ['Tab', 'Shift+Tab'] as const)
      test(`${name}, ${key}`, async ({ page }) => {
        await page.goto(url);
        await expect(page.locator('.rv-root .rv-field').first()).toBeVisible();
        const seen = await covered(page, key);
        expect(seen.count).toBeGreaterThan(2);
        expect(seen.bad).toEqual([]);
      });

  test('başlık uzayınca da örtmez', async ({ page }) => {
    await page.goto(HARNESS);
    await page
      .locator('.rv-header')
      .evaluate((el: HTMLElement) => (el.style.paddingBlockEnd = '96px'));
    await expect(page.locator('.rv-root .rv-field').first()).toBeVisible();
    expect((await covered(page, 'Shift+Tab')).bad).toEqual([]);
  });

  test('fareyle tıklanan alan yerinden oynamaz', async ({ page }) => {
    await page.goto(HARNESS);
    const button = page.locator('.rv-body button:not(:disabled)').last();
    await button.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await button.dispatchEvent('pointerdown');
    await button.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await settle(page);
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });
});
