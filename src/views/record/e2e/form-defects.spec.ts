import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

/** Currency code, missing coordinate, number box height and the dark theme of the record form. */
const FORMATS = {
  locale: 'de-DE',
  date_format: 'dd.mm.yyyy',
  time_format: 'HH:mm',
  hour_cycle: 'h23',
  number_format: '#.###,##',
  first_day_of_the_week: 'Monday',
  paper_size: 'A4',
};
const openHarness = (page: Page, theme = 'light') =>
  page.goto(
    `/src/views/record/harness/?${new URLSearchParams({ scenario: 'country', lang: 'en', theme, formats: JSON.stringify(FORMATS) })}`,
  );
/** The live record page of the panel, with the mock server. */
const RECORD = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the currency code comes from the record and is absent without one', async ({ page }) => {
  await openHarness(page);
  const box = (name: string) =>
    page.locator('.ant-input-number-affix-wrapper', {
      has: page.getByRole('spinbutton', { name }),
    });
  await expect(box('Amount')).toHaveText('EUR');
  await expect(box('Cost')).toHaveText('EUR');
  await expect(box('Price')).toHaveText('');
  await page.getByRole('textbox', { name: 'Currency' }).fill('USD');
  await expect(box('Amount')).toHaveText('USD');
});

test('one coordinate alone is not saved, and the message names the empty box', async ({ page }) => {
  await openHarness(page);
  const latitude = page.getByRole('spinbutton', { name: 'Latitude' });
  const longitude = page.getByRole('spinbutton', { name: 'Longitude' });
  await latitude.fill('52,52');
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(longitude).toBeFocused();
  await expect(longitude).toHaveAccessibleDescription(
    'Longitude is empty. Fill in both boxes or clear both.',
  );
  await expect(latitude).toHaveValue('52,5200');
  await expect(page.locator('main')).toHaveAttribute('data-saved', '');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).include('.rv-root').analyze();
  expect(axe.violations).toEqual([]);
  await longitude.fill('0');
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.locator('main')).toHaveAttribute('data-saved', /\[0,52\.52\]/);
});

test('number boxes have the full touch height on a phone or a touch screen', async ({ page }) => {
  await openHarness(page);
  await expect(page.getByRole('spinbutton', { name: 'Amount' })).toBeVisible();
  const touch = await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
  const phone = (await page.locator('.rv-root').getAttribute('data-rv-viewport')) === 'phone';
  test.skip(!touch && !phone, 'A mouse on a wide screen keeps the visible control size.');
  const heights = await page.evaluate(() => {
    const height = (el: Element | null) => Math.round(el?.getBoundingClientRect().height ?? 0);
    return {
      target: parseFloat(
        getComputedStyle(document.querySelector('.rv-root') ?? document.body).getPropertyValue(
          '--rv-hit-target',
        ),
      ),
      inputs: [...document.querySelectorAll('.ant-input-number-input')].map(height),
    };
  });
  expect(heights.target).toBe(48);
  // Amount, Price, Cost, Count, Rate, Latitude and Longitude.
  expect(heights.inputs).toHaveLength(7);
  for (const height of heights.inputs) expect(height).toBeGreaterThanOrEqual(heights.target);
});

/** Contrast of the visible texts, and of the values and placeholders that axe does not measure. */
const lowContrast = (page: Page, scope: string) =>
  page.evaluate((selector) => {
    type Rgba = [number, number, number, number];
    const parse = (color: string): Rgba => {
      const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b, a];
    };
    const over = (top: Rgba, under: Rgba): Rgba =>
      [...([0, 1, 2] as const).map((i) => top[i] * top[3] + under[i] * (1 - top[3])), 1] as Rgba;
    const ground = (el: Element | null): Rgba => {
      if (!el) return [255, 255, 255, 1];
      const own = parse(getComputedStyle(el).backgroundColor);
      return own[3] === 1 ? own : over(own, ground(el.parentElement));
    };
    const light = (color: Rgba) => {
      const [r, g, b] = ([0, 1, 2] as const).map((i) => {
        const x = color[i] / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const low: string[] = [];
    const check = (el: Element, color: string, text: string) => {
      const under = ground(el);
      const [a, b] = [light(over(parse(color), under)), light(under)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) low.push(`${ratio.toFixed(2)} ${el.className} "${text.slice(0, 30)}"`);
    };
    for (const root of document.querySelectorAll(selector))
      for (const el of root.querySelectorAll('*')) {
        if (el.getClientRects().length === 0 || el.closest(':disabled, [class*="-disabled"]'))
          continue;
        const { color, visibility, opacity } = getComputedStyle(el);
        if (visibility !== 'visible' || opacity === '0') continue;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
          if (el.value) check(el, color, el.value);
          else if (el.placeholder)
            check(el, getComputedStyle(el, '::placeholder').color, el.placeholder);
        } else {
          const own = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
          const text = own
            .map((node) => node.textContent)
            .join('')
            .trim();
          if (text) check(el, color, text);
        }
      }
    return low;
  }, scope);

test('the form on the record page follows a theme change while the user writes', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto(RECORD);
  const title = page.getByRole('textbox', { name: /Örnek başlık/ });
  await expect(title).toHaveValue('Örnek veri 3');
  const form = page.locator('.rv-root');
  await expect(form).toHaveAttribute('data-theme', 'dark');
  await title.fill('Yarım kalan');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(form).toHaveAttribute('data-theme', colorScheme);
    await expect(title).toHaveValue('Yarım kalan');
    await expect(title).toBeFocused();
  }
  expect(await lowContrast(page, '.rv-root')).toEqual([]);
  const axe = await new AxeBuilder({ page }).include('.rv-root').analyze();
  expect(axe.violations).toEqual([]);

  // The list is outside the form in the page, but it has the form's theme.
  await page.getByRole('combobox', { name: /İlgili kayıt/ }).focus();
  await page.keyboard.press('ArrowDown');
  const list = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
  await expect(list.getByText('Örnek veri 1', { exact: true })).toBeVisible();
  const panel = await form.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--rv-color-elevated').trim(),
  );
  const listColor = await list.evaluate((el) => getComputedStyle(el).backgroundColor);
  const probe = await page.evaluate((value) => {
    const el = document.createElement('i');
    el.style.color = value;
    document.body.append(el);
    const { color } = getComputedStyle(el);
    el.remove();
    return color;
  }, panel);
  expect(listColor).toBe(probe);
  expect(await lowContrast(page, '.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toEqual(
    [],
  );
  // The browser draws the date picker itself. It reads this value.
  expect(await title.evaluate((el) => getComputedStyle(el).colorScheme)).toBe('dark');
  await testInfo.attach('dark-form', { body: await page.screenshot(), contentType: 'image/png' });
});

test('every field of the form is readable in the dark theme', async ({ page }) => {
  await openHarness(page, 'dark');
  await expect(page.getByRole('spinbutton', { name: 'Amount' })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Latitude' }).fill('52,52');
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByText(/Longitude is empty/)).toBeVisible();
  // The save button changes its colour in a short transition after the click.
  await expect.poll(() => lowContrast(page, '.rv-root')).toEqual([]);
  await page.goto('/src/views/record/harness/?theme=dark');
  await expect(page.locator('.rv-header-title')).toBeVisible();
  expect(await lowContrast(page, '.rv-root')).toEqual([]);
});
