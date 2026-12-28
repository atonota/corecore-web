import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem('atonota.mock-senaryo', 'rol-tenant-admin'),
  );
});

const record = '/ornek/örnek-kayıt/ORNEK-0003';
const title = (page: Page) => page.getByRole('textbox', { name: /Örnek başlık/ });
const stay = (page: Page) => page.getByRole('button', { name: 'Düzenlemeye devam et' });
const link = (page: Page) => page.getByRole('link', { name: 'ORNEK-0002' });
const warned = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

// The dialog takes focus after the opening transition. Measure contrast at full opacity.
async function waitForDecision(page: Page) {
  const dialog = page.getByRole('dialog').filter({ has: stay(page) });
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await expect(dialog).toHaveAccessibleName(/kaydedilmemiş/i);
}

test('CW-P65-A: cancelling menu navigation restores the edited field', async ({ page }, info) => {
  await page.goto(record);
  await title(page).fill('Taslak');
  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'Hesap', exact: true }).click();
  await waitForDecision(page);
  await stay(page).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowLeft');
  await expect(stay(page)).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
  await expect(stay(page)).toHaveCSS('outline-style', 'none');
  expect(
    (await new AxeBuilder({ page }).include('.atonota-dialog-box').analyze()).violations,
  ).toEqual([]);
  for (const size of ['100%', '200%']) {
    await page.evaluate((value) => {
      document.documentElement.style.fontSize = value;
    }, size);
    await expect(stay(page)).toHaveCSS('font-size', size === '200%' ? '32px' : '16px');
    expect(
      await stay(page).evaluate((button) => {
        const label = button.querySelector('span');
        return label && label.getBoundingClientRect().height <= button.clientHeight;
      }),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await info.attach('draft-' + size, { body: await page.screenshot(), contentType: 'image/png' });
  }
  await page.keyboard.press('Enter');
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveValue('Taslak');
  await link(page).click();
  await waitForDecision(page);
  await page.keyboard.press('Escape');
  await expect(title(page)).toBeFocused();
});

test('CW-P65-B: confirmed Back returns once without a write', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/resource/') && req.method() !== 'GET') writes.push(req.method());
  });
  await page.goto(record);
  await link(page).click();
  await expect(title(page)).toHaveValue('Örnek veri 2');
  await title(page).fill('Taslak');
  await page.evaluate(() => history.back());
  await waitForDecision(page);
  await page.getByRole('button', { name: 'Vazgeç ve geç' }).click();
  await expect(title(page)).toHaveValue('Örnek veri 3', { timeout: 15000 });
  await expect(page).toHaveURL(/ORNEK-0003$/);
  expect(writes).toEqual([]);
});

test('CW-P65-C: failed save keeps the guard until a successful retry', async ({ page }) => {
  await page.goto(record);
  await expect(title(page)).toHaveValue('Örnek veri 3', { timeout: 15000 });
  expect(await warned(page)).toBe(false);
  await page.evaluate(() => {
    const send = window.fetch;
    let fail = true;
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (fail && request.method === 'PUT' && request.url.includes('/api/resource/')) {
        fail = false;
        return Response.json({ exc_type: 'ValidationError' }, { status: 417 });
      }
      return send(request);
    };
  });
  await title(page).fill('Taslak');
  const save = page.getByRole('button', { name: 'Kaydet', exact: true });
  await save.click();
  await expect(page.locator('.rv-root [role=alert]').first()).toBeVisible();
  expect(await warned(page)).toBe(true);
  await link(page).click();
  await waitForDecision(page);
  if (test.info().project.use.hasTouch) await stay(page).tap();
  else await stay(page).click();
  await expect(stay(page)).toBeHidden();
  await expect(title(page)).toBeFocused();
  await save.click();
  await expect(page.locator('.rv-sync-badge--dirty')).toHaveCount(0);
  expect(await warned(page)).toBe(false);
  await link(page).click();
  await expect(title(page)).toHaveValue('Örnek veri 2');
});
