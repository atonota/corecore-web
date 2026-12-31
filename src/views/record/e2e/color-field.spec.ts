import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

/** The Color field writes `#rrggbb`, the only format that the Frappe Color field accepts. */
async function openPicker(page: Page) {
  await page.goto('/src/views/record/harness/');
  const trigger = page.getByRole('button', { name: /Etiket Rengi/ });
  await trigger.click();
  const panel = page.locator('.ant-color-picker');
  await expect(panel).toBeVisible();
  return {
    panel,
    value: page.locator('.rv-color-input'),
    swatch: trigger.locator('.rv-color-swatch'),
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

test('the clear button empties the field', async ({ page, hasTouch }) => {
  const { panel, value } = await openPicker(page);
  await panel.locator('.ant-color-picker-hex-input input').fill('1a2b3c');
  const clear = panel.getByRole('button', { name: 'Rengi temizle' });
  if (hasTouch) await clear.tap();
  else await clear.click();

  await expect(value).toHaveValue('');
});

test('renk kutusu klavyeden açılır ve Escape ile odağı geri alır', async ({
  page,
  browserName,
}) => {
  await page.goto('/src/views/record/harness/');
  const trigger = page.getByRole('button', { name: /Etiket Rengi/ });
  await page.locator('.rv-color-input').focus();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveCSS('outline-style', 'none');
  await expect(trigger).toHaveCSS('box-shadow', /inset/);
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const code = page.getByRole('textbox', { name: 'Renk kodu' });
    await expect(code).toBeFocused();
    await code.fill('1a2b3c');
    if (key === 'Enter') {
      await page.keyboard.press('Escape');
    } else {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(page.getByRole('button', { name: 'Rengi temizle' })).toBeFocused();
      await page.keyboard.press('Tab');
    }
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const input = page.locator('.rv-color-input');
    await expect(key === 'Enter' ? trigger : input).toBeFocused();
    await expect(input).toHaveValue('#1a2b3c');
  }
});

test('renk tonu, biçimi ve temizleme düğmesi klavyeyle kullanılır', async ({
  page,
  browserName,
}, testInfo) => {
  await page.goto('/src/views/record/harness/');
  const trigger = page.getByRole('button', { name: 'Etiket Rengi' });
  await trigger.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Etiket Rengi' });
  const hue = panel.getByRole('slider');
  const format = panel.getByRole('combobox');
  const clear = panel.getByRole('button', { name: 'Rengi temizle' });
  await expect.soft(hue).toHaveAccessibleName('Renk tonu');
  await expect.soft(format).toHaveAccessibleName('Renk biçimi');
  await expect(clear).toBeDisabled();
  const code = panel.getByRole('textbox', { name: 'Renk kodu' });
  await expect(code).toBeFocused();
  await code.fill('1a2b3c');
  await expect(page.locator('.rv-color-input')).toHaveValue('#1a2b3c');
  await expect(clear).toBeEnabled();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(clear).toBeFocused();
  await expect(clear).toHaveCSS('outline-style', 'none');
  await expect(clear).toHaveCSS('box-shadow', /inset/);
  // The picker scales in. Measure the rendered target after it reaches its full size.
  await expect
    .poll(async () => {
      const size = await clear.boundingBox();
      return size ? Math.min(size.width, size.height) : 0;
    })
    .toBeGreaterThanOrEqual(48);
  await expect(clear).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('color-clear.png') });
  await expect(clear).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('.rv-color-input')).toHaveValue('');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('renk biçimi değiştiğinde yeni alanlar kendi adlarını alır', async ({ page }) => {
  const { panel } = await openPicker(page);
  await panel.getByRole('textbox', { name: 'Renk kodu' }).fill('1a2b3c');
  const hue = panel.getByRole('slider', { name: 'Renk tonu' });
  const before = await hue.getAttribute('aria-valuenow');
  await hue.press('ArrowRight');
  await expect(hue).not.toHaveAttribute('aria-valuenow', before ?? '');
  const format = panel.getByRole('combobox', { name: 'Renk biçimi' });
  const active = page.locator('.ant-select-item-option-active:visible');
  for (const { current, next, names } of [
    { current: 'HEX', next: 'HSB', names: ['Renk tonu', 'Doygunluk', 'Parlaklık'] },
    { current: 'HSB', next: 'RGB', names: ['Kırmızı', 'Yeşil', 'Mavi'] },
  ]) {
    await format.press('Enter');
    await expect(format).toHaveAttribute('aria-expanded', 'true');
    await expect(active).toHaveText(current);
    await format.press('ArrowDown');
    await expect(active).toHaveText(next);
    await format.press('Enter');
    await expect(format).toHaveAttribute('aria-expanded', 'false');
    for (const name of names) await expect(panel.getByRole('spinbutton', { name })).toBeVisible();
  }
});

test('renk seçici ekranın içinde kalır', async ({ page, hasTouch }, testInfo) => {
  await page.goto('/src/views/record/harness/');
  const trigger = page.getByRole('button', { name: /Etiket Rengi/ });
  await trigger.evaluate((el) => {
    const box = el.getBoundingClientRect();
    window.scrollBy(0, box.top + (box.height - window.innerHeight) / 2);
  });
  if (hasTouch) await trigger.tap();
  else await trigger.click();
  const panel = page.locator('.ant-color-picker');
  await expect(panel).toBeVisible();
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await expect(panel).toHaveCSS('opacity', '1');
  await page.screenshot({ path: testInfo.outputPath('color-picker.png') });
  const rect = await panel.evaluate((el) => el.getBoundingClientRect());
  const fontSize = await panel
    .locator('.ant-color-picker-hex-input input')
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(14);
  expect.soft(rect.top).toBeGreaterThanOrEqual(-0.5);
  expect.soft(rect.bottom).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) + 0.5);
  expect.soft(rect.left).toBeGreaterThanOrEqual(-0.5);
  expect.soft(rect.right).toBeLessThanOrEqual((page.viewportSize()?.width ?? 0) + 0.5);
  if (hasTouch) {
    const box = await trigger.boundingBox();
    expect.soft(box?.width).toBeGreaterThanOrEqual(48);
    expect.soft(box?.height).toBeGreaterThanOrEqual(48);
  }
});

test('geçersiz renk kodu kaydedilmez ve kullanıcı kodu düzeltebilir', async ({
  page,
}, testInfo) => {
  await page.goto('/src/views/record/harness/');
  const input = page.getByRole('textbox', { name: 'Etiket Rengi' });
  const save = page.getByRole('button', { name: 'Kaydet' });
  await input.fill('rgb(1,2,3)');
  await save.click();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toBeFocused();
  await expect(input).toHaveAccessibleDescription(/#00aacc/);
  const error = page.locator('.rv-field-error').filter({ hasText: '#00aacc' });
  await expect(error).toBeInViewport({ ratio: 1 });
  expect(
    await error.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  await expect(page.locator('main')).not.toHaveAttribute('data-last-saved');
  await page.screenshot({ animations: 'disabled', path: testInfo.outputPath('color-error.png') });
  await input.fill('#1a2B3C');
  await save.click();
  await expect(page.locator('main')).toHaveAttribute('data-last-saved', /"#1a2B3C"/);
});
