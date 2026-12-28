import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';
import { showTable } from './phone-helpers';

const preview = '/src/views/collection/preview/';
const NOTE =
  'Toplu onay henüz bağlı değil. Seçili kayıtları silebilir veya seçimi kaldırabilirsiniz.';

/** Records every request that would change data. Reads (GET) are allowed. */
function watchWrites(page: Page) {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`);
  });
  return writes;
}

async function noHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
}

/** Keyboard focus is shown with the underline shadow, never with an outline ring. */
async function focusIndicator(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement;
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
}

async function openSelection(page: Page) {
  await page.goto(preview);
  await expect(page.getByText('ORNEK-0001', { exact: true })).toBeVisible();
  await showTable(page);
  const toggle = page.getByRole('button', { name: 'Seç', exact: true });
  await toggle.click();
  return toggle;
}

test('CW-P64-A: the approval constraint is clear before selection and asks for no review', async ({
  page,
}, testInfo) => {
  const writes = watchWrites(page);
  const toggle = await openSelection(page);
  const note = page.getByText(NOTE);
  await expect(note).toBeVisible();
  await expect(toggle).toHaveAccessibleDescription(NOTE);
  await page.getByRole('checkbox', { name: 'ORNEK-0001 seç', exact: true }).check();
  const bar = page.getByRole('region', { name: 'Toplu işlem', exact: true });
  await expect(bar).toHaveAccessibleDescription(NOTE);
  await expect(bar.getByRole('button', { name: /onayla/i })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Önizlemeyi okudum.' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Toplu işlem önizlemesi' })).toHaveCount(0);
  const fontSize = await note.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(14);
  const fontFamily = await note.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(fontFamily).toMatch(/^"?Outfit/);
  expect(await noHorizontalOverflow(page)).toBe(true);
  const axe = await new AxeBuilder({ page }).include('.collection').analyze();
  expect(axe.violations).toEqual([]);
  await testInfo.attach(`cw-p64-a-${testInfo.project.name}.png`, {
    body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
    contentType: 'image/png',
  });
  expect(writes).toEqual([]);
});

test('CW-P64-B: keyboard reaches the bulk area, the limit is readable and nothing is written', async ({
  page,
  browserName,
}) => {
  const writes = watchWrites(page);
  const toggle = await openSelection(page);
  const row = page.getByRole('checkbox', { name: 'ORNEK-0001 seç', exact: true });
  await row.focus();
  await page.keyboard.press('Space');
  const bar = page.getByRole('region', { name: 'Toplu işlem', exact: true });
  await expect(bar).toContainText('1 kayıt seçildi');
  const remove = bar.getByRole('button', { name: 'Seçilenleri sil' });
  const clear = bar.getByRole('button', { name: 'Seçimi kaldır' });
  // WebKit does not Tab to a button by default, as in Safari.
  if (browserName === 'webkit') await remove.focus();
  else {
    await toggle.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(toggle).toBeFocused();
    await remove.focus();
  }
  await page.keyboard.press('Tab');
  if (browserName === 'webkit') await clear.focus();
  await expect(clear).toBeFocused();
  const focus = await focusIndicator(page);
  expect(focus.outline).toBe('none');
  expect(focus.shadow).not.toBe('none');
  await page.keyboard.press('Shift+Tab');
  if (browserName === 'webkit') await remove.focus();
  await expect(remove).toBeFocused();
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText(/onaylandı|silindi/)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('CW-P64-C: cancelling the delete preview keeps the record and returns focus', async ({
  page,
}) => {
  const writes = watchWrites(page);
  await openSelection(page);
  await page.getByRole('checkbox', { name: 'ORNEK-0001 seç', exact: true }).check();
  const opener = page.getByRole('button', { name: 'Seçilenleri sil' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const box = page.getByRole('region', { name: 'Toplu işlem önizlemesi' });
  await expect(box).toContainText('1 kayıt silinir: ORNEK-0001.');
  await box.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(box).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.getByText('ORNEK-0001', { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});

test('CW-P64: the note wraps at 200% text size without page overflow', async ({ page }) => {
  await openSelection(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await page.getByRole('checkbox', { name: 'ORNEK-0001 seç', exact: true }).check();
  await expect(page.getByText(NOTE)).toBeVisible();
  expect(await noHorizontalOverflow(page)).toBe(true);
});
