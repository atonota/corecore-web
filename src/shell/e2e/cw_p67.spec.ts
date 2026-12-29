import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';
import { isRingShadow, splitShadows } from '../../../tests/setup/odak-gostergesi';

async function openCommand(page: Page, path = '/') {
  await page.addInitScript(
    (key) => sessionStorage.setItem(key, 'rol-tenant-admin'),
    MOCK_SCENARIO_KEY,
  );
  await page.goto(path);
  if (path === '/')
    await expect(page.getByRole('heading', { name: 'Açabileceğiniz bölümler' })).toBeVisible({
      timeout: 20000,
    });
  const shell = page.locator('.shell');
  await expect(shell).toBeVisible({ timeout: 20000 });
  if ((await shell.getAttribute('data-layout')) === 'compact') {
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
  } else {
    await page.getByRole('button', { name: 'Dar görünüme geç' }).click();
    await page.getByRole('button', { name: 'Komut alanı', exact: true }).click();
  }
  return page.getByRole('region', { name: 'Komut alanı' });
}

test('search is ready before typing and examples keep drafts private', async ({ page }, info) => {
  const box = await openCommand(page);
  const search = box.getByRole('radio', { name: 'Ara' });
  await expect(search).toBeChecked();
  const field = box.getByRole('searchbox', { name: 'Kayıtlarda ara' });
  await expect(field).toHaveAccessibleDescription(/Asistan yanıt veremiyor/);
  await info.attach('command', {
    body: await box.screenshot({ path: info.outputPath('command.png') }),
    contentType: 'image/png',
  });
  await field.fill('örnek veri');
  await page.keyboard.press('Shift+Tab');
  await expect(search).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(box.getByRole('status')).toContainText('Örnek soru');
  await expect(field).toHaveCount(0);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
  });
  const selected = box.locator('.ant-segmented-item:focus-within');
  await expect(selected).toHaveText('Soru');
  await expect(selected).toHaveCSS('box-shadow', /inset/);
  const shadow = await selected.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(splitShadows(shadow).some(isRingShadow)).toBe(false);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('örnek veri');
  await field.press('Enter');
  const results = box.getByRole('list', { name: 'Arama sonuçları' });
  await expect(results.getByRole('link').first()).toBeVisible();
  await expect(results).not.toContainText('GIZLI-0001');
  expect((await new AxeBuilder({ page }).include('.shell-cmd').analyze()).violations).toEqual([]);
});

test('missing connections leave menu navigation available', async ({ page }) => {
  const box = await openCommand(page, '/src/shell/identity/harness/');
  await expect(box.locator('input, textarea')).toHaveCount(0);
  await expect(box).toContainText('Menüden bir sayfa seçin.');
});

test('command text fits at double size', async ({ page }) => {
  const box = await openCommand(page);
  await expect(box.getByRole('searchbox')).toBeVisible();
  const body = box.locator('p').first();
  await expect(body).toHaveCSS('font-family', /^["']?Outfit/);
  expect(
    await body.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});
