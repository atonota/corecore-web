import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

/** The Color field writes `#rrggbb`, the only format that the Frappe Color field accepts. */
async function openPicker(page: Page) {
  await page.goto('/src/views/record/harness/');
  const trigger = page.locator('.ant-color-picker-trigger');
  await trigger.click();
  const panel = page.locator('.ant-color-picker:not(.ant-color-picker-trigger)');
  await expect(panel).toBeVisible();
  return {
    panel,
    value: page.locator('.rv-color-input'),
    swatch: trigger.locator('.ant-color-picker-color-block-inner'),
  };
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the hex box writes #rrggbb and the picker shows the colour', async ({ page }) => {
  const { panel, value, swatch } = await openPicker(page);
  await panel.locator('.ant-color-picker-hex-input input').fill('1a2b3c');

  await expect(value).toHaveValue('#1a2b3c');
  await expect(swatch).toHaveCSS('background-color', 'rgb(26, 43, 60)');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
});

test('a transparent colour loses its transparency', async ({ page }) => {
  const { panel, value, swatch } = await openPicker(page);
  // The hue slider is the only slider.
  await expect(panel.getByRole('slider')).toHaveCount(1);
  await expect(panel.locator('.ant-color-picker-alpha-input')).toHaveCount(0);
  await panel.locator('.ant-color-picker-hex-input input').fill('#1a2b3c80');

  await expect(value).toHaveValue('#1a2b3c');
  await expect(swatch).toHaveCSS('background-color', 'rgb(26, 43, 60)');
});

test('the colour area writes #rrggbb and the picker keeps the colour', async ({
  page,
  hasTouch,
}) => {
  const { panel, value, swatch } = await openPicker(page);
  await panel.locator('.ant-color-picker-hex-input input').fill('1a2b3c');
  const area = panel.locator('.ant-color-picker-select');
  const box = await area.boundingBox();
  if (!box) throw new Error('Missing colour area');
  const position = { x: box.width * 0.75, y: box.height * 0.25 };
  if (hasTouch) await area.tap({ position });
  else await area.click({ position });

  await expect(value).not.toHaveValue('#1a2b3c');
  await expect(value).toHaveValue(/^#[0-9a-f]{6}$/);
  const hex = await value.inputValue();
  const rgb = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  await expect(swatch).toHaveCSS('background-color', `rgb(${rgb.join(', ')})`);
});

test('the clear button empties the field', async ({ page }) => {
  const { panel, value } = await openPicker(page);
  await panel.locator('.ant-color-picker-hex-input input').fill('1a2b3c');
  await panel.locator('.ant-color-picker-operation .ant-color-picker-clear').click();

  await expect(value).toHaveValue('');
});
