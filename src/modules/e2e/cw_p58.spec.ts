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
