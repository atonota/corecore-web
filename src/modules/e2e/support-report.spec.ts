// CC-P361: the company administrator gives, sees and takes back the support report permission.
// The mock server is in `src/mocks/admin.ts`. The scenarios are in `src/mocks/scenarios.ts`.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

const TITLE = 'Destek çalışanına rapor izni';
const REASON = 'Örnek giriş sorununu incele.';
const API = 'platform_core.api.support_consent.';

async function open(page: Page, scenario: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    scenario,
  ] as const);
  const writes: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (request.method() === 'POST' && url.includes(API)) writes.push(url.split(API)[1] ?? '');
  });
  await page.goto('/administration');
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible();
  return { writes, area: page.getByRole('region', { name: TITLE }) };
}

async function openForm(page: Page) {
  await page.getByRole('button', { name: 'İzin ver', exact: true }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The buttons of the form do not touch each other.
  const gap = await dialog.locator('form').evaluate((form) => getComputedStyle(form).rowGap);
  expect(Number.parseFloat(gap)).toBeGreaterThan(0);
  await expect
    .poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('.ant-modal'))))
    .toBe(true);
  return dialog;
}

/** No sideways overflow, no text below 14 px and no axe finding in the given area. */
async function expectReadable(page: Page, selector: string) {
  const layout = await page.evaluate(
    (root) => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      small: [...document.querySelectorAll(`${root} :is(p, h2, label, button, dt, dd)`)]
        // The close button of the dialog has an icon and no text.
        .filter((element) => element.textContent && element.getBoundingClientRect().width > 0)
        .filter((element) => Number.parseFloat(getComputedStyle(element).fontSize) < 14)
        .map((element) => element.textContent),
    }),
    selector,
  );
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  expect(layout.small).toEqual([]);
  expect((await new AxeBuilder({ page }).include(selector).analyze()).violations).toEqual([]);
}

test('gives a permission with the keyboard, shows it and takes it back', async ({ page }) => {
  const { writes, area } = await open(page, 'rapor-izni-yavas');
  await expect(area.getByText(/^Açık izin yok/)).toBeVisible();
  await expectReadable(page, `section[aria-label="${TITLE}"]`);

  const dialog = await openForm(page);
  await dialog.getByLabel('Gerekçe').fill(REASON);
  await dialog.getByLabel('İzin süresi').focus();
  await page.keyboard.press('ArrowDown');
  const active = page.locator('.ant-select-item-option-active');
  await expect(active).toHaveText('1 saat');
  await page.keyboard.press('ArrowDown');
  await expect(active).toHaveText('2 saat');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
    0,
  );
  await expect(dialog.locator('.ant-select-selection-item')).toHaveText('2 saat');
  await expectReadable(page, '.atonota-dialog');

  // Two presses, one request. The form stays while the request waits.
  await dialog.getByRole('button', { name: 'İzin ver' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('button', { name: 'Vazgeç' })).toBeDisabled();
  await expect(dialog).toBeHidden();
  await expect(area.getByText('İzin verdiniz.')).toBeVisible();
  await expect(area.getByText('destek@example.test')).toBeVisible();
  await expect(area.getByText(REASON)).toBeVisible();
  await expect(area.locator('time')).toBeVisible();
  expect(writes).toEqual(['allow_operator_audit_report']);
  await expect(area.getByRole('button', { name: 'Yeni izin ver' })).toBeFocused();
  await expectReadable(page, `section[aria-label="${TITLE}"]`);

  await area.getByRole('button', { name: 'İzni geri al' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(area.getByText(/^İzin kapandı/)).toBeVisible();
  await expect(area.getByText(/^Açık izin yok/)).toBeVisible();
  await expect(area.getByText('destek@example.test')).toHaveCount(0);
  expect(writes).toHaveLength(2);
  await expect(page.getByRole('heading', { name: TITLE })).toBeFocused();
});

test('keeps the reason when the result is unknown, also at 200 % text size', async ({ page }) => {
  const { writes, area } = await open(page, 'rapor-izni-belirsiz');
  const dialog = await openForm(page);
  await dialog.getByLabel('Gerekçe').fill(REASON);
  const send = dialog.getByRole('button', { name: /İzin ver$/ });
  await send.focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('Yeni izin listede görünmüyor.');
  await expect(dialog.getByLabel('Gerekçe')).toHaveValue(REASON);
  await expectReadable(page, '.atonota-dialog');
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expectReadable(page, '.atonota-dialog');
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport();
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));

  // After the answer the form closes, keeps the reason and opens again without the old error.
  await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog).toBeHidden();
  await openForm(page);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByLabel('Gerekçe')).toHaveValue(REASON);
  await send.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(area.getByText('destek@example.test')).toBeVisible();
  expect(writes).toHaveLength(2);
});

test('says that the time is over when the open permission ends', async ({ page }) => {
  const { area } = await open(page, 'rapor-izni-bitiyor');
  await expect(area.getByText('destek@example.test')).toBeVisible();
  await expect(area.getByText(/^İznin süresi doldu/)).toBeVisible({ timeout: 15_000 });
  await expect(area.getByText('destek@example.test')).toHaveCount(0);
});

test('a person without the right does not see the section', async ({ page }) => {
  const { area } = await open(page, 'rol-tenant-admin-assistant');
  await expect(page.locator('.module-page').getByRole('alert').first()).toBeVisible();
  await expect(area).toHaveCount(0);
});

test('the dark theme passes axe in the section and in the form', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('atonota.theme-mode', 'dark'));
  const { area } = await open(page, 'rapor-izni-acik');
  await expect(area.getByText('destek@example.test')).toBeVisible();
  await expectReadable(page, `section[aria-label="${TITLE}"]`);
  await area.getByRole('button', { name: 'Yeni izin ver' }).click();
  await expect(page.getByRole('dialog')).toContainText('Yeni izin, açık olan iznin yerine geçer.');
  // The colours are final when the opening motion ends.
  await expect(page.locator('.atonota-dialog [class*="zoom-"]')).toHaveCount(0);
  await expectReadable(page, '.atonota-dialog');
});

test('every button is at least the touch target', async ({ page }) => {
  const { area } = await open(page, 'rapor-izni-acik');
  const coarse = await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
  test.skip(!coarse, 'Only touch profiles have the 48 px target.');
  const check = async (buttons: ReturnType<typeof area.getByRole>, count: number) => {
    await expect(buttons).toHaveCount(count);
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(48);
    }
  };
  await check(area.getByRole('button'), 2);
  await area.getByRole('button', { name: 'Yeni izin ver' }).click();
  const form = page.getByRole('dialog').locator('form');
  await expect(page.locator('.atonota-dialog [class*="zoom-"]')).toHaveCount(0);
  await check(form.getByRole('button'), 2);
});
