import { expect, test } from '../../../../tests/setup/playwright-fixtures';
import type { Page } from '../../../../tests/setup/playwright-fixtures';
import AxeBuilder from '@axe-core/playwright';
import { isPhone } from './phone-helpers';

const preview = '/src/views/collection/preview/';
const screenshotDir = process.env['AJA_SCREENSHOT_DIR'];
const phoneButtons = ['Süzgeç', 'Sırala', 'Seç'] as const;

async function noPageOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
}
/** The rule for splitting between letters is not used in the record text. */
async function forcedBreaks(page: Page) {
  return page.evaluate(
    () =>
      [...document.body.querySelectorAll<HTMLElement>('*')].filter(
        (element) =>
          getComputedStyle(element).wordBreak === 'break-all' ||
          getComputedStyle(element).overflowWrap === 'anywhere',
      ).length,
  );
}

test('row height has three token levels and coarse pointers get at least 48 px', async ({
  page,
}) => {
  test.skip(isPhone(page), 'Telefonda tablo yoktur. Satırlar liste olarak görünür (CW-P1).');
  const expected = { sm: 36, md: 42, lg: 48 } as const;
  for (const level of ['sm', 'md', 'lg'] as const) {
    await page.goto(preview + '?row=' + level);
    await expect(page.getByText('ORNEK-0001', { exact: true })).toBeVisible();
    const coarse = await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
    const heights = await page
      .getByRole('table')
      .getByRole('row')
      .filter({ has: page.getByRole('cell') })
      .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    for (const height of heights) {
      if (coarse) expect(height).toBeGreaterThanOrEqual(48);
      else expect(Math.round(height)).toBe(expected[level]);
    }
  }
});

test('phone shows record cards and one tool row without a table toggle', async ({ page }) => {
  test.skip(!isPhone(page), 'Kart görünümü yalnız dar ekranda vardır.');
  await page.goto(preview);
  const first = page.getByText('ORNEK-0001', { exact: true });
  await expect(first).toBeVisible();
  // At least one record is visible on the first screen.
  const cards = page.getByRole('list', { name: 'Örnek kayıtlar kayıtları' });
  await expect(cards).toBeVisible();
  const card = cards.getByRole('listitem').first();
  const viewport = page.viewportSize();
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport?.height ?? 0);
  await expect(page.getByRole('region', { name: 'Kayıt tablosu yatay kaydırma' })).toHaveCount(0);

  // The three buttons are on one line. Each touch area is at least 48 px.
  const tools = page.getByRole('group', { name: 'Liste araçları' });
  const sizes = await Promise.all(
    phoneButtons.map((name) =>
      tools.getByRole('button', { name: new RegExp('^' + name) }).evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return {
          top: Math.round(rect.top),
          height: rect.height,
          width: rect.width,
          font: parseFloat(getComputedStyle(button).fontSize),
          // The touch layer spills outside the button. So the bounds of the text part are measured.
          clipped: [...button.querySelectorAll('span')].some((part) => {
            const inner = part.getBoundingClientRect();
            return inner.left < rect.left - 0.5 || inner.right > rect.right + 0.5;
          }),
        };
      }),
    ),
  );
  for (const size of sizes) {
    expect(size.top).toBe(sizes[0]?.top);
    expect(size.height).toBeGreaterThanOrEqual(48);
    expect(size.width).toBeGreaterThanOrEqual(48);
    expect(size.font).toBeGreaterThanOrEqual(14);
    expect(size.clipped).toBe(false);
  }
  expect(await noPageOverflow(page)).toBe(true);
  expect(await forcedBreaks(page)).toBe(0);
  const axe = await new AxeBuilder({ page }).include('.collection').analyze();
  expect(axe.violations).toEqual([]);

  // "Filter" and "Sort" open their own areas.
  const filter = tools.getByRole('button', { name: /^Süzgeç/ });
  await expect(page.getByRole('textbox', { name: 'Kayıt ara' })).toBeHidden();
  await filter.click();
  await expect(filter).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('textbox', { name: 'Kayıt ara' })).toBeVisible();
  const sort = tools.getByRole('button', { name: 'Sırala', exact: true });
  await sort.click();
  await expect(sort).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('combobox', { name: 'Sıralama alanı' })).toBeVisible();
  await filter.click();
  await sort.click();
  await expect(page.getByRole('combobox', { name: 'Sıralama alanı' })).toBeHidden();

  // A sideways scrolling table is not offered on a phone (CW-P1).
  await expect(tools.getByRole('button', { name: 'Tablo', exact: true })).toHaveCount(0);
});

test('root font 200% keeps buttons and records readable', async ({ page }) => {
  test.skip(!isPhone(page), 'Kök yazı denetimi telefon genişliğinde yapılır.');
  await page.goto(preview);
  await expect(page.getByText('ORNEK-0001', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expect(page.getByText('ORNEK-0001', { exact: true })).toBeVisible();
  const tools = page.getByRole('group', { name: 'Liste araçları' });
  for (const name of phoneButtons) {
    const button = tools.getByRole('button', { name: new RegExp('^' + name) });
    await expect(button).toBeVisible();
    const clipped = await button.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return [...element.querySelectorAll('span')].some((part) => {
        const inner = part.getBoundingClientRect();
        return inner.left < rect.left - 0.5 || inner.right > rect.right + 0.5;
      });
    });
    expect(clipped).toBe(false);
  }
  expect(await noPageOverflow(page)).toBe(true);
  expect(await forcedBreaks(page)).toBe(0);
});

test('captures phone and desktop screenshots', async ({ page }, testInfo) => {
  test.skip(!screenshotDir, 'AJA_SCREENSHOT_DIR verilmedi.');
  test.skip(testInfo.project.name !== 'chromium-desktop', 'Görüntü yalnız bir projede alınır.');
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(preview);
    await expect(page.getByText('ORNEK-0001', { exact: true })).toBeVisible();
    await page.screenshot({
      path: `${screenshotDir}/AJA-1195-liste-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
});
