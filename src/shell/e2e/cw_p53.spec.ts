/**
 * CW-P53: the assist panel talks to the conductor. The mock server sends fake conductor replies
 * (`src/mocks/conductor.ts`). The panel is opened from the product shell, not from a demo page.
 */
import type { Page } from '@playwright/test';

import { isRingShadow, splitShadows } from '../../../tests/setup/odak-gostergesi';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/** The first load builds the shell chunk. On a busy machine it takes longer than 5 seconds. */
const FIRST_LOAD = { timeout: 30_000 };
const panel = (page: Page) => page.locator('#shell-assist');

// The first load alone may take 30 seconds on a busy machine.
test.describe.configure({ timeout: 90_000 });

async function openChat(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Asistan', exact: true }).click(FIRST_LOAD);
  const field = panel(page).getByRole('textbox', { name: 'Şef’e ileti' });
  await expect(field).toBeVisible(FIRST_LOAD);
  return field;
}

async function ask(page: Page, text: string) {
  const field = await openChat(page);
  await field.fill(text);
  await panel(page).getByRole('button', { name: 'Gönder' }).click();
  return panel(page).getByRole('article', { name: 'Şef' });
}

test('CW-P53-A iki uzmanlı yanıt tek yanıt, kaynak ve çalışan araçlarla görünür', async ({
  page,
}) => {
  const answer = await ask(page, 'Bu ay satış ve stok ne durumda?');
  await expect(answer).toHaveCount(1);
  await expect(answer).toContainText('Bu ay satış 120.000 TL. Depoda 42 ürün var.');
  const tools = answer.getByRole('list', { name: 'Çalışan araçlar' });
  await expect(tools.getByRole('listitem')).toHaveText([
    'sales_reader: tamam',
    'stock_reader: tamam',
  ]);
  await expect(answer.getByRole('list', { name: 'Kaynaklar' })).toContainText('Sales Summary');
  await expect(panel(page).getByText('Şirket', { exact: true })).toBeVisible();
  await expect(panel(page).getByRole('combobox', { name: 'Kip' })).toBeAttached();
});

test('CW-P53-B kapalı uzmanın işi eksik kalan iş olarak yazılır', async ({ page }) => {
  const answer = await ask(page, 'Stok uzmanı kapalı mı?');
  await expect(answer.getByRole('list', { name: 'Eksik kalan iş' })).toContainText(
    'Stok uzmanı kapalı. Stok bilgisi alınamadı.',
  );
});

test('CW-P53-C yazma önerisi önizlenir, onaysız istek gitmez', async ({ page }) => {
  const decisions: string[] = [];
  page.on('request', (request) => {
    if (/approve_proposal|reject_proposal|get_proposal/.test(request.url())) {
      decisions.push(request.url());
    }
  });
  const answer = await ask(page, 'Bitiş tarihini değiştir');
  await expect(answer.getByText('12.12.2026')).toBeVisible();
  await expect(answer.getByText('11.12.2026')).toBeVisible();
  await expect(answer.getByRole('button', { name: 'Onayla' })).toBeEnabled();
  expect(decisions).toEqual([]);
  await answer.getByRole('button', { name: 'Onayla' }).click();
  await expect.poll(() => decisions.some((url) => url.includes('get_proposal'))).toBe(true);
});

test('süren istek Durdur ile durur', async ({ page }) => {
  await ask(page, 'Lütfen bekle');
  await panel(page).getByRole('button', { name: 'Durdur' }).click();
  await expect(panel(page).getByText('İsteği durdurdunuz.')).toBeVisible();
  await expect(panel(page).getByRole('textbox', { name: 'Şef’e ileti' })).toBeFocused();
});

test('CW-P53-D sohbet 320 px genişlikte taşmaz, odak kaybolmaz', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const answer = await ask(page, 'Bitiş tarihini değiştir');
  await expect(answer).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const styles = await panel(page)
    .locator('.conductor')
    .evaluate((root) =>
      [...root.querySelectorAll('p, li, dt, dd, h3, button, textarea')].map((el) => {
        const style = getComputedStyle(el);
        return { size: Number.parseFloat(style.fontSize), family: style.fontFamily };
      }),
    );
  for (const { size, family } of styles) {
    expect(size).toBeGreaterThanOrEqual(14);
    expect(family.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
  }
  // Keyboard focus moves through the chat and stays visible without a surrounding ring.
  const field = panel(page).getByRole('textbox', { name: 'Şef’e ileti' });
  await field.focus();
  await page.keyboard.press('Shift+Tab');
  const focused = page.locator(':focus');
  await expect(focused).toBeVisible();
  const shadow = await focused.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(splitShadows(shadow).some(isRingShadow)).toBe(false);
  expect(await focused.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('solid');
});

// The chat chunk may arrive while the panel closes. A late chat stylesheet kept WebKit from
// moving focus back to the assist button, so the chat styles ship with the shell.
test('geç gelen sohbet parçası odağı Asistan düğmesinden almaz', async ({ page }) => {
  const sheets: string[] = [];
  page.on('request', (request) => {
    if (/ConductorChat[^/]*\.css/.test(request.url())) sheets.push(request.url());
  });
  await page.route('**/assets/ConductorChat-*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Asistan', exact: true });
  await trigger.focus(FIRST_LOAD);
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('button', { name: 'Asistanı kapat' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeHidden();
  await expect(panel(page).locator('.conductor')).toBeAttached();
  await expect(trigger).toBeFocused();
  expect(sheets).toEqual([]);
});
