// High contrast mode replaces every author colour. The chosen mode of the command box must still
// differ from the others, by a filled ground and by a mark that does not depend on colour (WCAG 1.4.1).
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const command = (page: Page) => page.getByRole('region', { name: 'Komut alanı' });

async function openCommand(page: Page, width: number) {
  if (width === 1280)
    await page.addInitScript(() => localStorage.setItem('atonota.shell.sidebar', 'rail'));
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/_demo/shell');
  await expect(page.locator('#main h1').first()).toBeVisible();
  if (width === 1280) {
    await expect(page.locator('.shell-sb[data-wide="ready"]')).toBeVisible();
    // The focus alone opens this flyout.
    await page.getByRole('button', { name: 'Komut alanı', exact: true }).focus();
  } else await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
  await expect(command(page)).toBeVisible();
}

/** The look of one choice. `system` turns a system colour name into the value of this theme. */
const look = (item: Locator) =>
  item.evaluate((el) => {
    const probe = document.createElement('i');
    probe.style.forcedColorAdjust = 'none';
    document.body.append(probe);
    const system = (name: string) => {
      probe.style.color = name;
      return getComputedStyle(probe).color;
    };
    const own = getComputedStyle(el);
    const label = el.querySelector('.ant-segmented-item-label') ?? el;
    // The place inside the control. The menu itself may still slide in.
    const box = el.getBoundingClientRect();
    const all = (el.closest('.ant-segmented') ?? el).getBoundingClientRect();
    const result = {
      ground: own.backgroundColor,
      text: getComputedStyle(label).color,
      mark: own.backgroundImage !== 'none',
      outline: `${own.outlineStyle} ${own.outlineWidth} ${own.outlineColor}`,
      box: [box.x - all.x, box.y - all.y, box.width, box.height].map(
        (n) => Math.round(n * 10) / 10,
      ),
      highlight: system('Highlight'),
      highlightText: system('HighlightText'),
      canvasText: system('CanvasText'),
      gray: system('GrayText'),
    };
    probe.remove();
    return result;
  });

test.describe('yüksek kontrastta seçili kip', () => {
  test.beforeEach(({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'yüksek kontrast yalnız Chromium ile denenir');
    test.skip(page.viewportSize()?.width !== 320, 'boyutu test kendisi değiştirir');
  });

  for (const width of [320, 1280])
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${width} px, ${colorScheme}: seçili kip zemin, yazı ve işaretle ayrılır`, async ({
        page,
      }) => {
        await page.emulateMedia({ forcedColors: 'active', colorScheme });
        await openCommand(page, width);
        const items = command(page).locator('.ant-segmented-item');
        const radios = command(page).getByRole('radio');
        await expect(items).toHaveCount(3);
        const places = await Promise.all(
          [0, 1, 2].map(async (i) => (await look(items.nth(i))).box),
        );

        for (const chosen of [0, 1, 2]) {
          await items.nth(chosen).click();
          await expect(radios.nth(chosen)).toBeChecked();
          await expect(items.nth(chosen)).toHaveClass(/ant-segmented-item-selected/);
          for (const i of [0, 1, 2]) {
            const now = await look(items.nth(i));
            expect(now.box, 'seçim yerleşimi kaydırmaz').toEqual(places[i]);
            expect(now.mark, `${i}. kipin işareti`).toBe(i === chosen);
            if (i === chosen) {
              expect(now.ground).toBe(now.highlight);
              expect(now.text).toBe(now.highlightText);
            } else {
              expect(now.ground).not.toBe(now.highlight);
              expect(now.text).toBe(now.canvasText);
              await expect(radios.nth(i)).not.toBeChecked();
            }
            expect(now.outline, 'fare odak çizgisi açmaz').toMatch(/^none/);
          }
        }

        // Keyboard: the arrow moves both the choice and the focus line.
        await page.keyboard.press('Tab');
        await radios.nth(2).focus();
        await page.keyboard.press('ArrowRight');
        await expect(radios.nth(0)).toBeChecked();
        await expect(items.nth(0)).toHaveClass(/ant-segmented-item-selected/);
        const focused = await look(items.nth(0));
        expect(focused.ground).toBe(focused.highlight);
        expect(focused.outline).toBe(`solid 2px ${focused.canvasText}`);
        expect(focused.box).toEqual(places[0]);
        // A strip of the page ground parts the line from the fill.
        expect(await items.nth(0).evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(
          /0px 0px 0px 2px inset/,
        );
        expect((await look(items.nth(1))).outline).toMatch(/^none/);
      });
    }

  test('devre dışı seçenek soluk sistem rengini alır', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openCommand(page, 320);
    const items = command(page).locator('.ant-segmented-item');
    await items.evaluateAll((els) =>
      els.slice(0, 2).forEach((el) => el.classList.add('ant-segmented-item-disabled')),
    );
    const chosen = await look(items.nth(0));
    expect(chosen.ground).toBe(chosen.gray);
    expect(chosen.mark).toBe(true);
    // The library fades the text colour.
    await expect
      .poll(async () => {
        const now = await look(items.nth(1));
        return now.text === now.gray;
      })
      .toBe(true);
    const other = await look(items.nth(1));
    expect(other.text).toBe(other.gray);
    expect(other.mark).toBe(false);
  });

  test('normal temada seçili kipte yüksek kontrast işareti yoktur', async ({ page }) => {
    await openCommand(page, 320);
    expect((await look(command(page).locator('.ant-segmented-item').first())).mark).toBe(false);
  });
});
