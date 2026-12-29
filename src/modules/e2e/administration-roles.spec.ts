// G-98 (AJA-794): the role matrix, user permissions, access rules, change log and
// "Explain access" form of the "Administration" page. The mock server is in `src/mocks/admin.ts`.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

const PATH = '/administration';
const ROLE = 'Örnek Satış Rolü';

/** Picks an antd Select option with the keyboard only: focus, down arrow and Enter. */
async function chooseByKeyboard(page: Page, label: string, option: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.focus();
  await page.keyboard.press('ArrowDown');
  const item = page.locator('.ant-select-item-option', { hasText: option }).last();
  await expect(item).toBeVisible();
  for (let step = 0; step < 10; step += 1) {
    if ((await item.getAttribute('class'))?.includes('ant-select-item-option-active')) break;
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  // Wait until the dropdown closing motion ends, so the panel does not skew the overflow check.
  await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
    0,
  );
}

/** Searches a picker inside the dialog and picks the option with the keyboard (CW-P66). */
async function searchAndChoose(page: Page, label: string, text: string, option: string) {
  const input = page.getByRole('dialog').getByLabel(label, { exact: true });
  await input.focus();
  await input.fill(text);
  const item = page.locator('.ant-select-item-option', { hasText: option }).last();
  await expect(item).toBeVisible();
  for (let step = 0; step < 10; step += 1) {
    if ((await item.getAttribute('class'))?.includes('ant-select-item-option-active')) break;
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
    0,
  );
}

/** antd moves focus into the dialog when it opens. The keyboard test waits for that moment. */
async function waitForDialogFocus(page: Page) {
  await expect
    .poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('.ant-modal'))))
    .toBe(true);
}

async function open(page: Page) {
  await page.goto(PATH);
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible();
}

async function openMatrix(page: Page) {
  await open(page);
  await chooseByKeyboard(page, 'Rol', ROLE);
  const matrix = page.getByRole('region', { name: `Rol matrisi: ${ROLE}` });
  await expect(matrix).toBeVisible();
  return matrix;
}

test('the old "cannot manage roles" text is gone', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { name: 'Roller', level: 2 })).toBeVisible();
  await expect(page.getByText('Bu ekrandan henüz rolleri yönetemezsiniz.')).toHaveCount(0);
});

test('the role matrix saves a change after a before and after review', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('set_role_permission')) writes.push(request.method());
  });
  const matrix = await openMatrix(page);
  // AJA-3608: the fake server returns 403 for this type. Only this type is hidden and no warning appears.
  await expect(matrix.getByRole('rowheader', { name: 'Reseller Customer Link' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  const box = matrix.getByRole('checkbox', { name: 'Custom Field, düzey 0, Silme' });
  await expect(box).not.toBeChecked();
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
  await expect(page.getByText('1 değişiklik var')).toBeVisible();
  expect(writes).toEqual([]);

  // Buttons are opened with the keyboard. WebKit does not focus a clicked button; nor does Safari.
  const save = page.getByRole('button', { name: 'Kaydet', exact: true });
  await save.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Custom Field, Silme: önce kapalı, sonra açık');
  await waitForDialogFocus(page);
  // Escape closes the dialog and focus returns to the opening button. Nothing is sent.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(save).toBeFocused();
  expect(writes).toEqual([]);

  await save.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveClass(/ant-zoom-/);
  await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
  await expect(page.getByText('Değişiklikler kaydedildi.')).toBeVisible();
  expect(writes).toEqual(['POST']);
  // The panel re-reads the matrix from the server. The server also keeps the change.
  await expect(box).toBeChecked();
  await expect(page.getByText('1 değişiklik var')).toHaveCount(0);
});

test('a type that is not on the server does not break the matrix (AJA-3762)', async ({ page }) => {
  const matrix = await openMatrix(page);
  await page.getByLabel('Kayıt türü ekle', { exact: true }).fill('Olmayan Kayıt Türü');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  // The fake server returns 404 for this type. The matrix stays open and a short note appears.
  await expect(page.getByText('Bu kayıt türü bulunamadı: Olmayan Kayıt Türü.')).toBeVisible();
  await expect(matrix.getByRole('rowheader', { name: 'Custom Field' }).first()).toBeVisible();
  await expect(matrix.getByRole('rowheader', { name: 'Olmayan Kayıt Türü' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
});

test('adding a hidden starting type that is not on the server shows a note (AJA-3947)', async ({
  page,
}) => {
  // In this scenario the fake server returns 404 for the "Reseller Customer Link" type from the starting list.
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'rol-matrisi-eksik-tur',
  ] as const);
  const matrix = await openMatrix(page);
  const note = page.getByText('Bu kayıt türü bulunamadı: Reseller Customer Link.');
  await expect(note).toHaveCount(0);
  await page.getByLabel('Kayıt türü ekle', { exact: true }).fill('Reseller Customer Link');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await expect(note).toBeVisible();
  await expect(page.getByLabel('Kayıt türü ekle', { exact: true })).toHaveValue('');
  await expect(matrix.getByRole('rowheader', { name: 'Custom Field' }).first()).toBeVisible();
  await expect(matrix.getByRole('rowheader', { name: 'Reseller Customer Link' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  // The note stays inside the screen, its text is at least 14 px and the page does not overflow sideways.
  const layout = await note.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      left: box.left,
      right: box.right,
      fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
    };
  });
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  expect(layout.left).toBeGreaterThanOrEqual(0);
  expect(layout.right).toBeLessThanOrEqual(layout.viewport);
  expect(layout.fontSize).toBeGreaterThanOrEqual(14);
});

test('a standard role is read only', async ({ page }) => {
  await open(page);
  await chooseByKeyboard(page, 'Rol', 'Tenant Admin');
  await expect(
    page.getByText('Bu rol standart roldür. İzinlerini değiştiremezsiniz.'),
  ).toBeVisible();
  const matrix = page.getByRole('region', { name: 'Rol matrisi: Tenant Admin' });
  await expect(matrix.getByRole('checkbox').first()).toBeDisabled();
});

test('the role matrix scrolls in its own box and the page does not', async ({ page }) => {
  const matrix = await openMatrix(page);
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  if (layout.viewport <= 390) {
    const box = await matrix.evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    expect(box.scroll).toBeGreaterThan(box.client);
    await expect(page.getByText('Tablo sağa kayar.')).toBeVisible();
    // The box takes keyboard focus and scrolls with the arrow key.
    await matrix.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => matrix.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    // The "Record type" column stays visible while scrolling.
    const header = matrix.getByRole('columnheader', { name: 'Kayıt türü' });
    const left = await header.evaluate((cell) => cell.getBoundingClientRect().left);
    const boxLeft = await matrix.evaluate((element) => element.getBoundingClientRect().left);
    expect(Math.abs(left - boxLeft)).toBeLessThanOrEqual(1);
  }
  // A record type name is not broken mid-word.
  const cell = matrix.getByRole('rowheader', { name: 'Custom Field' }).first();
  const lines = await cell.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(range.getClientRects()).map((rect) => Math.round(rect.width));
  });
  expect(lines.length).toBeLessThanOrEqual(2);
  const fontSizes = await page.locator('.module-page').evaluate((root) =>
    Array.from(root.querySelectorAll('p, h1, h2, h3, label, button, td, th, dd, dt, a, span'))
      .filter((element) => element.getBoundingClientRect().width > 0)
      .filter((element) => (element.textContent ?? '').trim().length > 0)
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
  );
  expect(fontSizes.every((size) => size >= 14)).toBe(true);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('the account adds a user permission', async ({ page }) => {
  await open(page);
  const section = page.getByRole('region', { name: 'Kullanıcı izinleri ve kurallar' });
  await section.getByRole('button', { name: 'İzin ekle' }).click();
  const dialog = page.getByRole('dialog');
  // The dialog opens with a zoom motion. A click during the motion can miss the button
  // (AJA-2778, AJA-4782). antd removes the motion classes when the motion ends.
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveClass(/ant-zoom-/);
  await searchAndChoose(page, 'Kullanıcı', 'Örnek Kişi', 'ornek.kisi@example.test');
  // The sample server refuses the search on "Customer". The value field asks for the name.
  await searchAndChoose(page, 'Kayıt türü', 'Customer', 'Customer');
  await dialog.getByLabel('Değer', { exact: true }).fill('CUST-0001');
  await dialog.getByRole('button', { name: 'İzni kaydet' }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText('Customer: CUST-0001')).toBeVisible();
});

test('a second copy of a user permission says the permission exists (AJA-3611)', async ({
  page,
}) => {
  await open(page);
  const section = page.getByRole('region', { name: 'Kullanıcı izinleri ve kurallar' });
  for (const round of [1, 2]) {
    await section.getByRole('button', { name: 'İzin ekle' }).click();
    const dialog = page.getByRole('dialog');
    // Wait for the opening motion to end before the click (AJA-4782).
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveClass(/ant-zoom-/);
    await searchAndChoose(page, 'Kullanıcı', 'Örnek Kişi', 'ornek.kisi@example.test');
    // The sample server refuses the search on "Customer". The value field asks for the name.
    await searchAndChoose(page, 'Kayıt türü', 'Customer', 'Customer');
    await dialog.getByLabel('Değer', { exact: true }).fill('CUST-0001');
    await dialog.getByRole('button', { name: 'İzni kaydet' }).click();
    if (round === 1) await expect(dialog).toBeHidden();
  }
  const alert = page.getByRole('dialog').getByRole('alert');
  await expect(alert).toHaveText('Bu izin zaten var. Listedeki izni kullanın.');
  const box = await alert.boundingBox();
  expect(
    (box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= (page.viewportSize()?.width ?? 0),
  ).toBe(true);
});

test('the account adds an access rule', async ({ page }) => {
  await open(page);
  const section = page.getByRole('region', { name: 'Kullanıcı izinleri ve kurallar' });
  // The tab is chosen with the keyboard: focus on the selected tab, right arrow and Enter.
  await section.getByRole('tab', { name: 'Kullanıcı izinleri' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(section.getByRole('tab', { name: 'Erişim kuralları' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await section.getByRole('button', { name: 'Kural ekle' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveClass(/ant-zoom-/);
  await dialog.getByLabel('Başlık', { exact: true }).fill('Satış ekibi izinleri');
  await searchAndChoose(page, 'Kayıt türü', 'Custom', 'Custom Field');
  await chooseByKeyboard(page, 'Kuralın rolü', ROLE);
  await chooseByKeyboard(page, 'Kapsam', 'Ekibinin kayıtları');
  await dialog.getByRole('checkbox', { name: 'Okuma' }).check();
  await expect(dialog.getByRole('region', { name: 'Kaydetmeden önce özet' })).toContainText(
    'Sınırlı: Ekibinin kayıtları',
  );
  await dialog.getByRole('button', { name: 'Kuralı kaydet' }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText('Satış ekibi izinleri')).toBeVisible();
});

test('the account reads the permission log', async ({ page }) => {
  await open(page);
  const section = page.getByRole('region', { name: 'Değişiklik kaydı' });
  await expect(section.getByText('Role Profile: Örnek Profil')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Daha eski kayıtlar' })).toBeVisible();
});

test('the explain form gives a result instead of a permission error', async ({ page }) => {
  await open(page);
  const section = page.getByRole('region', { name: 'Erişimi açıkla' });
  await section.getByLabel('Kayıt türü', { exact: true }).fill('Örnek Kayıt');
  await section.getByLabel('Kayıt', { exact: true }).fill('ORNEK-0001');
  await section.getByRole('button', { name: 'Erişimi açıkla' }).click();
  await expect(section.getByText('Bu kayda erişebilirsiniz.')).toBeVisible();
  await expect(page.getByText('Bu işlem için yetkiniz yok.')).toHaveCount(0);
});
