// Focus and form data survive a layout switch (AJA-3668, design document AJA-3605 section 5).
// The page is not reloaded. Only the viewport changes, the same way a phone rotates or a window widens.
import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const CONTROLS = '/_demo/controls';

async function typeInField(page: Page) {
  const field = page.getByTestId('input-middle');
  await field.click();
  await field.fill('merhaba dünya');
  await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 7));
  // A marker on the element shows that the element itself was not rebuilt.
  await field.evaluate((el) => el.setAttribute('data-kept', 'yes'));
  return field;
}

async function expectKept(page: Page) {
  const field = page.getByTestId('input-middle');
  await expect(field).toHaveValue('merhaba dünya');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('data-kept', 'yes');
  const range = await field.evaluate((el: HTMLInputElement) => [
    el.selectionStart,
    el.selectionEnd,
  ]);
  expect(range).toEqual([2, 7]);
}

test.describe('kabuk türü değişimi', () => {
  test.beforeEach(({ page }) => {
    const v = page.viewportSize();
    test.skip(
      !v || v.width !== 320,
      'yalnız 320 px projesinde koşar; boyutu test kendisi değiştirir',
    );
  });

  test('telefon yatay dönünce yazılan metin, seçim ve odak korunur', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(CONTROLS);
    await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'compact');
    await typeInField(page);

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'compact');
    await expectKept(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await expectKept(page);
  });

  test('pencere genişleyince yazılan metin, seçim ve odak korunur', async ({ page }) => {
    await page.goto(CONTROLS);
    await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'compact');
    await typeInField(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'wide');
    await expectKept(page);

    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'compact');
    await expectKept(page);
  });

  test('açık çekmece pencere genişleyince kapanır; odak menüde kalır', async ({ page }) => {
    await page.goto(CONTROLS);
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
    const close = page.getByRole('button', { name: 'Menüyü kapat' });
    await expect(close).toBeFocused();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'wide');
    await expect(page.getByRole('main')).not.toHaveAttribute('inert');
    const focusedInMenu = await page
      .locator('.shell-aside')
      .evaluate((aside) => aside.contains(document.activeElement));
    expect(focusedInMenu).toBe(true);

    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.locator('#shell-drawer')).toHaveAttribute('data-open', 'false');
    await expect(page.getByRole('button', { name: 'Menüyü aç' })).toBeFocused();
  });
});
