// CW-P58 (1/4): purchasing documents in the menu, opened in the shared list and record views.
// The `satin-alma` scenario makes the four types readable and serves made-up supplier rows
// (`src/mocks/purchasing.ts`). The real server is never reached.
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

const LINKS = ['Tedarikçiler', 'Teklif istekleri', 'Satın alma siparişleri', 'Alış faturaları'];

async function openMenu(page: Page) {
  const button = page.getByRole('button', { name: 'Menüyü aç' });
  const nav = page.getByRole('navigation', { name: 'Ana gezinme' });
  await expect(button.or(nav).first()).toBeVisible({ timeout: 30_000 });
  if (await button.isVisible()) await button.click();
  return page.getByRole('list', { name: 'Satın alma' });
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const texts = [...document.querySelectorAll('main *, nav *')].filter(
      (el) =>
        el.getBoundingClientRect().width > 0 &&
        [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()),
    );
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      font: getComputedStyle(document.body).fontFamily,
      small: texts
        .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) < 14)
        .map((el) => el.textContent?.trim().slice(0, 30)),
      nativeSelects: document.querySelectorAll('select').length,
    };
  });
}

test('CW-P58: purchasing menu opens suppliers in the shared list and record form', async ({
  page,
}) => {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'satin-alma',
  ] as const);
  await page.goto('/');

  const menu = await openMenu(page);
  await expect(menu.getByRole('link')).toHaveText(LINKS, { timeout: 30_000 });
  const menuLayout = await layout(page);
  expect(menuLayout.overflow).toBeLessThanOrEqual(0);
  expect(menuLayout.small).toEqual([]);

  await menu.getByRole('link', { name: 'Tedarikçiler' }).click();
  await expect(page).toHaveURL(/\/buying\/Supplier$/);
  const supplier = page.getByText('Örnek Tedarikçi A').first();
  await expect(supplier).toBeVisible({ timeout: 30_000 });
  const listLayout = await layout(page);
  expect(listLayout.overflow).toBeLessThanOrEqual(0);
  expect(listLayout.font.split(',')[0]).toMatch(/Outfit/);
  expect(listLayout.small).toEqual([]);
  expect(listLayout.nativeSelects).toBe(0);

  // The shared record form opens the supplier with its fields.
  await page.goto('/buying/Supplier/TED-0001');
  await expect(page.getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
    'Örnek Tedarikçi A',
    { timeout: 30_000 },
  );
  expect((await layout(page)).overflow).toBeLessThanOrEqual(0);

  // A type name with lower-case words opens its own list, not another type.
  await (await openMenu(page)).getByRole('link', { name: 'Teklif istekleri' }).click();
  await expect(page).toHaveURL(/\/buying\/Request%20for%20Quotation$/);
  await expect(page.getByText('Örnek teklif isteği').first()).toBeVisible({ timeout: 30_000 });
});

test('CW-P58: an account without purchasing access sees no purchasing menu', async ({ page }) => {
  await page.goto('/');
  await openMenu(page);
  const nav = page.getByRole('navigation', { name: 'Ana gezinme' });
  await expect(nav.getByRole('link', { name: 'Hesap', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('list', { name: 'Satın alma' })).toHaveCount(0);
});

test('CW-P58-A: a request for quotation is previewed and closing the preview sends nothing', async ({
  page,
}) => {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'satin-alma',
  ] as const);
  const sends: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/api/resource/Request'))
      sends.push(request.url());
  });
  await page.goto('/buying/Request%20for%20Quotation/TI-0001');
  const block = page.getByRole('region', { name: 'Teklif isteğini gönder' });
  const open = block.getByRole('button', { name: 'Önizle ve gönder' });
  await expect(open).toBeVisible({ timeout: 30_000 });

  const dialog = page.getByRole('dialog', { name: 'Teklif isteğini gönder' });
  // WebKit drops a click on a dialog that still zooms in. Clicks wait for the motion to end.
  const openPreview = async () => {
    await open.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveClass(/ant-zoom-appear|ant-zoom-enter/);
  };
  await openPreview();
  await expect(dialog.getByRole('list', { name: 'Alıcılar' }).getByRole('listitem')).toHaveText([
    'Örnek Tedarikçi A · a@example.test',
  ]);
  await expect(dialog.getByRole('list', { name: 'Kalemler' }).getByRole('listitem')).toHaveText([
    'Örnek kalem · 5 Adet',
  ]);
  const shown = await dialog.evaluate((box) => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    right: box.getBoundingClientRect().right - document.documentElement.clientWidth,
    small: [...box.querySelectorAll('li, p, h3, button span')]
      .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) < 14)
      .map((el) => el.textContent),
    font: getComputedStyle(box).fontFamily,
  }));
  expect(shown.overflow).toBeLessThanOrEqual(0);
  expect(shown.right).toBeLessThanOrEqual(0);
  expect(shown.small).toEqual([]);
  expect(shown.font.split(',')[0]).toMatch(/Outfit/);

  // Closing with the button or with Escape keeps the draft and sends nothing.
  await dialog.getByRole('button', { name: 'Taslak kalsın' }).click();
  await expect(dialog).toBeHidden();
  await openPreview();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(sends).toEqual([]);

  // Confirming sends the request once.
  await openPreview();
  await dialog.getByRole('button', { name: 'Teklif isteğini gönder' }).click();
  await expect(block.getByRole('status')).toHaveText('Tedarikçilere gönderildi.');
  expect(sends).toHaveLength(1);
});
