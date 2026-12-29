// G-97 part 2 (AJA-2492, AJA-2534): customisation page browser tests. Written before the code.
// A tenant administrator adds fields, renames or hides fields, and arranges the side menu.
// Field label, visibility and menu changes go through server endpoints (AJA-2516).
// Mock handlers live in `src/mocks/customization.ts`.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '@/mocks/scenarios';

const PATH = '/administration/customization';
const TITLE = 'Özelleştirme';
const DOCTYPE = 'Örnek Kayıt';

/** Selects an antd Select option using only the keyboard: focus, ArrowDown and Enter. */
async function chooseByKeyboard(page: Page, label: string, option: string) {
  const input = page.getByLabel(label, { exact: true });
  // Move the stationary pointer out of the dropdown area so desktop hover never overrides active option state.
  await page.mouse.move(0, 0);
  await input.focus();
  await page.keyboard.press('ArrowDown');
  const item = page.locator('.ant-select-item-option', { hasText: option }).last();
  await expect(item).toBeVisible();
  // Wait for rc-select's open-time `setTimeout` hook that activates any previously selected option.
  await page.evaluate(
    () => new Promise((done) => setTimeout(() => requestAnimationFrame(done), 0)),
  );
  const activeClass = /ant-select-item-option-active/;
  for (let step = 0; step < 10; step += 1) {
    const active = await input.getAttribute('aria-activedescendant');
    if (activeClass.test((await item.getAttribute('class')) ?? '')) break;
    await page.keyboard.press('ArrowDown');
    await expect(input).not.toHaveAttribute('aria-activedescendant', active ?? '');
  }
  await expect(item).toHaveClass(activeClass);
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.ant-select', { has: input }).locator('.ant-select-selection-item'),
  ).toHaveText(option);
  await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
    0,
  );
}

/**
 * The page code, the permission check and the page itself load one after another.
 * WebKit on the CI runner can take longer than the default wait, so the first content gets more time.
 */
const FIRST_CONTENT = { timeout: 20_000 };

async function openPage(page: Page) {
  await page.goto(PATH);
  await expect(page.getByRole('heading', { name: TITLE, level: 1 })).toBeVisible(FIRST_CONTENT);
}

async function openDoctype(page: Page) {
  await openPage(page);
  await chooseByKeyboard(page, 'Belge türü', DOCTYPE);
  await expect(page.getByRole('list', { name: 'Alanlar', exact: true })).toBeVisible();
}

function fieldRow(page: Page, label: string) {
  return page
    .getByRole('list', { name: 'Alanlar', exact: true })
    .getByRole('listitem')
    .filter({ has: page.getByText(label, { exact: true }) });
}

async function expectNoPageOverflow(page: Page) {
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
}

test('yönetici alan listesini taşmadan görür ve axe geçer', async ({ page }) => {
  await openDoctype(page);
  await expect(fieldRow(page, 'Açıklama')).toBeVisible();
  await expectNoPageOverflow(page);
  const fontSizes = await page.locator('.module-page').evaluate((root) =>
    Array.from(root.querySelectorAll('p, h1, h2, h3, label, button, li'))
      .filter((element) => (element.textContent ?? '').trim().length > 0)
      .map((element) => parseFloat(getComputedStyle(element).fontSize)),
  );
  expect(Math.min(...fontSizes)).toBeGreaterThanOrEqual(14);
  const results = await new AxeBuilder({ page }).include('.module-page').analyze();
  expect(results.violations).toEqual([]);
});

test('sistem alanında değiştirme düğmesi yoktur (kabul ölçütü 3)', async ({ page }) => {
  await openDoctype(page);
  const system = fieldRow(page, 'Örnek başlık');
  await expect(system.getByText('Sistem alanı. Bu alan değiştirilemez.')).toBeVisible();
  await expect(system.getByRole('button')).toHaveCount(0);
});

test('yönetici yeni alan ekler (kabul ölçütü 1)', async ({ page }) => {
  await openDoctype(page);
  await page.getByRole('button', { name: 'Alan ekle' }).click();
  await expect(page.getByRole('heading', { name: 'Yeni alan' })).toBeVisible();
  await page.getByLabel(/^Etiket/).fill('Müşteri numarası');
  await page.getByRole('button', { name: 'Alanı ekle' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alan eklendi.' })).toBeVisible();
  await expect(fieldRow(page, 'Müşteri numarası')).toBeVisible();
  await expectNoPageOverflow(page);
});

test('yönetici alanı yeniden adlandırır (kabul ölçütü 2)', async ({ page }) => {
  await openDoctype(page);
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).click();
  await expect(page.getByRole('heading', { name: 'Alanı yeniden adlandır' })).toBeVisible();
  await page.getByLabel(/^Yeni ad/).fill('Not');
  await page.getByRole('button', { name: 'Adı kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alanın adı değişti.' })).toBeVisible();
  await expect(fieldRow(page, 'Not')).toBeVisible();
});

test('yönetici alanı klavyeyle gizler ve yeniden gösterir (kabul ölçütü 2)', async ({ page }) => {
  await openDoctype(page);
  const hide = fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' });
  await hide.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Alan gizlendi.' })).toBeVisible();
  const row = fieldRow(page, 'Açıklama');
  await expect(row.getByText('Gizli', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Göster' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alan görünür oldu.' })).toBeVisible();
  await expect(fieldRow(page, 'Açıklama').getByText('Gizli', { exact: true })).toHaveCount(0);
});

test('menü formunda yalnız gizlilik ve sıra görünür (AJA-2534 kabul ölçütü 3)', async ({
  page,
}) => {
  await openPage(page);
  const menu = page.getByRole('list', { name: 'Çalışma alanları' });
  const row = menu.getByRole('listitem').filter({ hasText: 'İnsan kaynakları' });
  await row.getByRole('button', { name: 'Düzenle' }).click();
  const form = page.getByRole('region', { name: 'İnsan kaynakları' });
  await expect(form.getByRole('textbox')).toHaveCount(1);
  await expect(form.getByLabel('Sıra', { exact: true })).toBeVisible();
  await expect(form.getByRole('checkbox')).toHaveCount(1);
  await expect(form.getByLabel(/^Başlık/)).toHaveCount(0);
  await form.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await form.getByLabel('Sıra', { exact: true }).fill('5');
  await form.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
  const saved = menu.getByRole('listitem').filter({ hasText: 'İnsan kaynakları' });
  await expect(saved.getByText('Gizli', { exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
});

test('operatörün sayfası düzenlenmez', async ({ page }) => {
  await openPage(page);
  const row = page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'Depo raporları' });
  await expect(row.getByText('Bu sayfayı yalnız operatör değiştirir.')).toBeVisible();
  await expect(row.getByRole('button')).toHaveCount(0);
});

test('sunucunun 403 yanıtı anlaşılır hata olur (AJA-2534 kabul ölçütü 2)', async ({ page }) => {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'ozellestirme-gelistirici-kipi',
  ] as const);
  await openPage(page);
  const row = page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' });
  await row.getByRole('button', { name: 'Düzenle' }).click();
  await page.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await page.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Sunucu bu değişikliği kabul etmedi. Bu ayarı değiştirme izniniz yok.',
  );
});

test('gizleme notu ekranda okunur (AJA-2534 kabul ölçütü 4)', async ({ page }) => {
  await openPage(page);
  const note = page.getByText(
    'Gizlemek bir güvenlik ayarı değildir. Gizli alan sunucuda yine okunur.',
  );
  await expect(note).toBeVisible();
  const box = await note.boundingBox();
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true);
  expect(
    parseFloat(await note.evaluate((el) => getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  await expectNoPageOverflow(page);
});

test('ekran Property Setter ve Workspace kayıt yoluna yazmaz (AJA-2534 kabul ölçütü 1)', async ({
  page,
}) => {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(new URL(request.url()).pathname);
  });
  await openDoctype(page);
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alan gizlendi.' })).toBeVisible();
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).click();
  await page.getByLabel(/^Yeni ad/).fill('Not');
  await page.getByRole('button', { name: 'Adı kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alanın adı değişti.' })).toBeVisible();
  // Menu saves also go through the server endpoint `set_workspace_layout`.
  const row = page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' });
  await row.getByRole('button', { name: 'Düzenle' }).click();
  const form = page.getByRole('region', { name: 'İnsan kaynakları' });
  await form.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await form.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
  expect(writes.length).toBeGreaterThan(0);
  expect(writes.some((path) => path.endsWith('.customization.set_field_property'))).toBe(true);
  expect(writes.some((path) => path.endsWith('.customization.set_workspace_layout'))).toBe(true);
  for (const path of writes) {
    expect(path).not.toMatch(/\/api\/resource\/(Property%20Setter|Workspace)/);
  }
});

/** Enables delayed rename and workspace save responses (ProPR finding, PR 33). */
async function slowWrites(page: Page) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'ozellestirme-yavas-kayit',
  ] as const);
}

test('geciken menü kaydı sonradan açılan başka menü formunu kapatmaz', async ({ page }) => {
  await slowWrites(page);
  await openPage(page);
  const menu = page.getByRole('list', { name: 'Çalışma alanları' });
  const second = page.getByRole('region', { name: 'Ana sayfa' });
  await afterResponse(page, '.customization.set_workspace_layout', async () => {
    await menu
      .getByRole('listitem')
      .filter({ hasText: 'İnsan kaynakları' })
      .getByRole('button', { name: 'Düzenle' })
      .click();
    const first = page.getByRole('region', { name: 'İnsan kaynakları' });
    await first.getByRole('checkbox', { name: 'Menüde gizle' }).check();
    await first.getByRole('button', { name: 'Menüyü kaydet' }).click();
    await first.getByRole('button', { name: 'Formu kapat' }).click();
    await menu
      .getByRole('listitem')
      .filter({ hasText: 'Ana sayfa' })
      .getByRole('button', { name: 'Düzenle' })
      .click();
    await second.getByLabel('Sıra', { exact: true }).fill('7');
  });
  await expect(second).toBeVisible();
  await expect(second.getByLabel('Sıra', { exact: true })).toHaveValue('7');
  // Do not display an older form's save notice beside a newly opened form (ProPR finding, 0e43f3d).
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toHaveCount(0);
  // The list still refreshes so the saved workspace appears hidden.
  await expect(
    menu.getByRole('listitem').filter({ hasText: 'İnsan kaynakları' }).getByText('Gizli', {
      exact: true,
    }),
  ).toBeVisible();
});

test('geciken ad kaydı sonradan açılan alan formunu kapatmaz', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  const add = page.getByRole('region', { name: 'Yeni alan' });
  await afterResponse(page, '.customization.set_field_property', async () => {
    await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).click();
    const rename = page.getByRole('region', { name: 'Alanı yeniden adlandır' });
    await rename.getByLabel(/^Yeni ad/).fill('Not');
    await rename.getByRole('button', { name: 'Adı kaydet' }).click();
    await rename.getByRole('button', { name: 'Formu kapat' }).click();
    await page.getByRole('button', { name: 'Alan ekle' }).click();
    await expect(add).toBeVisible();
  });
  await expect(add).toBeVisible();
  // Do not display an older form's save notice beside a newly opened form; still refresh the list.
  await expect(page.getByRole('status').filter({ hasText: 'Alanın adı değişti.' })).toHaveCount(0);
  await expect(fieldRow(page, 'Not')).toBeVisible();
});

/** Holds field writes until the test explicitly releases them so DocType-switch tests stay deterministic. */
async function heldFieldWrites(page: Page) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'ozellestirme-bekleyen-alan-kaydi',
  ] as const);
}

/** Releases all held field writes on the mock server. */
async function releaseFieldWrites(page: Page) {
  await page.evaluate(async () => {
    await fetch('/__mock/ozellestirme/birak', { method: 'POST' });
  });
}

/** Waits for the mock server response and subsequent React commit frames. */
async function afterResponse(page: Page, endpoint: string, action: () => Promise<void>) {
  const response = page.waitForResponse((item) => item.url().endsWith(endpoint));
  await action();
  await response;
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

test('geciken menü kaydı aynı menünün yeniden açılan formunu kapatmaz', async ({ page }) => {
  await slowWrites(page);
  await openPage(page);
  const menu = page.getByRole('list', { name: 'Çalışma alanları' });
  const edit = menu
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' })
    .getByRole('button', { name: 'Düzenle' });
  const form = page.getByRole('region', { name: 'İnsan kaynakları' });
  await afterResponse(page, '.customization.set_workspace_layout', async () => {
    await edit.click();
    await form.getByRole('checkbox', { name: 'Menüde gizle' }).check();
    await form.getByRole('button', { name: 'Menüyü kaydet' }).click();
    await form.getByRole('button', { name: 'Formu kapat' }).click();
    await edit.click();
    await form.getByLabel('Sıra', { exact: true }).fill('7');
  });
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Sıra', { exact: true })).toHaveValue('7');
});

test('eski türün geciken kayıt bildirimi yeni seçilen türde görünmez', async ({ page }) => {
  await heldFieldWrites(page);
  await openDoctype(page);
  await afterResponse(page, '.customization.set_field_property', async () => {
    await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' }).click();
    await chooseByKeyboard(page, 'Belge türü', 'İkinci Kayıt');
    await releaseFieldWrites(page);
  });
  await expect(page.getByRole('status').filter({ hasText: 'Alan gizlendi.' })).toHaveCount(0);
});

test('alan ekleme formu klavyeyle kapanınca odak "Alan ekle" düğmesine döner', async ({ page }) => {
  await openDoctype(page);
  const add = page.getByRole('button', { name: 'Alan ekle' });
  await add.focus();
  await page.keyboard.press('Enter');
  const form = page.getByRole('region', { name: 'Yeni alan' });
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Formu kapat' }).focus();
  await page.keyboard.press('Enter');
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Alan ekle' })).toBeFocused();
});

test('menü kaydından sonra odak aynı satırın "Düzenle" düğmesine döner', async ({ page }) => {
  await openPage(page);
  const menu = page.getByRole('list', { name: 'Çalışma alanları' });
  const edit = () =>
    menu
      .getByRole('listitem')
      .filter({ hasText: 'İnsan kaynakları' })
      .getByRole('button', { name: 'Düzenle' });
  await edit().focus();
  await page.keyboard.press('Enter');
  const form = page.getByRole('region', { name: 'İnsan kaynakları' });
  await form.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await form.getByRole('button', { name: 'Menüyü kaydet' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
  await expect(edit()).toBeFocused();
});

test('ad kaydından sonra odak aynı alanın düğmesine döner', async ({ page }) => {
  await openDoctype(page);
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel(/^Yeni ad/).fill('Not');
  await page.getByRole('button', { name: 'Adı kaydet' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Alanın adı değişti.' })).toBeVisible();
  await expect(
    fieldRow(page, 'Not').getByRole('button', { name: 'Yeniden adlandır' }),
  ).toBeFocused();
});

test('gizlemeden sonra odak aynı alanın "Göster" düğmesine döner', async ({ page }) => {
  await openDoctype(page);
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Alan gizlendi.' })).toBeVisible();
  await expect(fieldRow(page, 'Açıklama').getByRole('button', { name: 'Göster' })).toBeFocused();
});

test('alan gizlemek açık yeni alan formundaki taslağı silmez', async ({ page }) => {
  await openDoctype(page);
  await page.getByRole('button', { name: 'Alan ekle' }).click();
  const form = page.getByRole('region', { name: 'Yeni alan' });
  await form.getByLabel(/^Etiket/).fill('Müşteri numarası');
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Alan gizlendi.' })).toBeVisible();
  await expect(fieldRow(page, 'Açıklama').getByText('Gizli', { exact: true })).toBeVisible();
  // Wait for any pending network activity before asserting the preserved draft.
  await page.waitForLoadState('networkidle');
  await expect(form.getByLabel(/^Etiket/)).toHaveValue('Müşteri numarası');
});

test('eski menü isteğinin geç hatası son kaydın bildirimini değiştirmez', async ({ page }) => {
  await slowWrites(page);
  await openPage(page);
  const menu = page.getByRole('list', { name: 'Çalışma alanları' });
  const edit = (title: string) =>
    menu.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Düzenle' });
  // Saving the home workspace resolves late and fails in this scenario.
  const failing = page.waitForResponse(
    (item) => item.url().endsWith('.customization.set_workspace_layout') && item.status() === 417,
  );
  await edit('Ana sayfa').click();
  const first = page.getByRole('region', { name: 'Ana sayfa' });
  await first.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await first.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await first.getByRole('button', { name: 'Formu kapat' }).click();
  await edit('İnsan kaynakları').click();
  const second = page.getByRole('region', { name: 'İnsan kaynakları' });
  await second.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await second.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
  await failing;
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('geç biten alan ekleme sonra başlayan menü kaydının bildirimini silmez', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  // Adding a field resolves slower than saving a workspace in this scenario.
  const added = page.waitForResponse(
    (item) => item.request().method() === 'POST' && item.url().includes('/Custom%20Field'),
  );
  await page.getByRole('button', { name: 'Alan ekle' }).click();
  const form = page.getByRole('region', { name: 'Yeni alan' });
  await form.getByLabel(/^Etiket/).fill('Müşteri numarası');
  await form.getByRole('button', { name: 'Alanı ekle' }).click();
  await page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' })
    .getByRole('button', { name: 'Düzenle' })
    .click();
  const menuForm = page.getByRole('region', { name: 'İnsan kaynakları' });
  await menuForm.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await menuForm.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
  await added;
  await expect(fieldRow(page, 'Müşteri numarası')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Menü kaydedildi.' })).toBeVisible();
});

test('belge türü değişse de bekleyen menü kaydının hatası görünür', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  // Saving the home workspace resolves late and fails in this scenario.
  const failing = page.waitForResponse(
    (item) => item.url().endsWith('.customization.set_workspace_layout') && item.status() === 417,
  );
  await page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'Ana sayfa' })
    .getByRole('button', { name: 'Düzenle' })
    .click();
  const form = page.getByRole('region', { name: 'Ana sayfa' });
  await form.getByRole('checkbox', { name: 'Menüde gizle' }).check();
  await form.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await chooseByKeyboard(page, 'Belge türü', 'İkinci Kayıt');
  // The second DocType's field list fails to load in this scenario, showing one alert initially.
  await expect(page.getByRole('alert')).toHaveCount(1);
  await failing;
  // Once the workspace save fails, its error appears as a second alert.
  await expect(page.getByRole('alert')).toHaveCount(2);
});

test('kayıt sürerken ad ve menü kutuları değiştirilemez', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).click();
  const rename = page.getByRole('region', { name: 'Alanı yeniden adlandır' });
  await rename.getByLabel(/^Yeni ad/).fill('Not');
  await rename.getByRole('button', { name: 'Adı kaydet' }).click();
  await expect(rename.getByLabel(/^Yeni ad/)).not.toBeEditable();
  await expect(page.getByRole('status').filter({ hasText: 'Alanın adı değişti.' })).toBeVisible();

  await page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' })
    .getByRole('button', { name: 'Düzenle' })
    .click();
  const menu = page.getByRole('region', { name: 'İnsan kaynakları' });
  await menu.getByLabel('Sıra', { exact: true }).fill('5');
  await menu.getByRole('button', { name: 'Menüyü kaydet' }).click();
  await expect(menu.getByLabel('Sıra', { exact: true })).not.toBeEditable();
  await expect(menu.getByRole('checkbox', { name: 'Menüde gizle' })).toBeDisabled();
});

test('alan formu açıkken başka satırın ad formu açılamaz', async ({ page }) => {
  await openDoctype(page);
  const rename = fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' });
  await expect(rename).toBeEnabled();
  await page.getByRole('button', { name: 'Alan ekle' }).click();
  await page
    .getByRole('region', { name: 'Yeni alan' })
    .getByLabel(/^Etiket/)
    .fill('Numara');
  await expect(rename).toBeDisabled();
});

test('kaydı süren menü yanıt gelene kadar yeniden açılamaz', async ({ page }) => {
  await slowWrites(page);
  await openPage(page);
  const edit = page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' })
    .getByRole('button', { name: 'Düzenle' });
  await afterResponse(page, '.customization.set_workspace_layout', async () => {
    await edit.click();
    const form = page.getByRole('region', { name: 'İnsan kaynakları' });
    await form.getByRole('checkbox', { name: 'Menüde gizle' }).check();
    await form.getByRole('button', { name: 'Menüyü kaydet' }).click();
    await form.getByRole('button', { name: 'Formu kapat' }).click();
    await expect(edit).toBeDisabled();
  });
  await expect(edit).toBeEnabled();
});

test('adı kaydedilen alan yanıt gelene kadar yeniden adlandırılamaz', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  const rename = fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' });
  await afterResponse(page, '.customization.set_field_property', async () => {
    await rename.click();
    const form = page.getByRole('region', { name: 'Alanı yeniden adlandır' });
    await form.getByLabel(/^Yeni ad/).fill('Not');
    await form.getByRole('button', { name: 'Adı kaydet' }).click();
    await form.getByRole('button', { name: 'Formu kapat' }).click();
    await expect(rename).toBeDisabled();
  });
  await expect(
    fieldRow(page, 'Not').getByRole('button', { name: 'Yeniden adlandır' }),
  ).toBeEnabled();
});

test('türden çıkıp dönünce biten gizleme kaydı listede görünür', async ({ page }) => {
  await heldFieldWrites(page);
  await openDoctype(page);
  await afterResponse(page, '.customization.set_field_property', async () => {
    await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' }).click();
    await chooseByKeyboard(page, 'Belge türü', 'İkinci Kayıt');
    await chooseByKeyboard(page, 'Belge türü', DOCTYPE);
    await expect(fieldRow(page, 'Açıklama')).toBeVisible();
    await releaseFieldWrites(page);
  });
  await expect(fieldRow(page, 'Açıklama').getByText('Gizli', { exact: true })).toBeVisible();
});

test('türden çıkıp dönünce kaydı süren alan kilitli kalır', async ({ page }) => {
  await heldFieldWrites(page);
  await openDoctype(page);
  const row = () => fieldRow(page, 'Açıklama');
  await afterResponse(page, '.customization.set_field_property', async () => {
    await row().getByRole('button', { name: 'Yeniden adlandır' }).click();
    const form = page.getByRole('region', { name: 'Alanı yeniden adlandır' });
    await form.getByLabel(/^Yeni ad/).fill('Not');
    await form.getByRole('button', { name: 'Adı kaydet' }).click();
    await chooseByKeyboard(page, 'Belge türü', 'İkinci Kayıt');
    await chooseByKeyboard(page, 'Belge türü', DOCTYPE);
    await expect(row().getByRole('button', { name: 'Yeniden adlandır' })).toBeDisabled();
    await expect(row().getByRole('button', { name: 'Gizle' })).toBeDisabled();
    await releaseFieldWrites(page);
  });
  await expect(
    fieldRow(page, 'Not').getByRole('button', { name: 'Yeniden adlandır' }),
  ).toBeEnabled();
});

test('geciken alan kaydı menü formundaki odağı almaz', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  const order = page.getByRole('region', { name: 'İnsan kaynakları' }).getByLabel('Sıra', {
    exact: true,
  });
  await afterResponse(page, '.customization.set_field_property', async () => {
    await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Gizle' }).click();
    await page
      .getByRole('list', { name: 'Çalışma alanları' })
      .getByRole('listitem')
      .filter({ hasText: 'İnsan kaynakları' })
      .getByRole('button', { name: 'Düzenle' })
      .click();
    await order.focus();
  });
  await expect(fieldRow(page, 'Açıklama').getByText('Gizli', { exact: true })).toBeVisible();
  await expect(order).toBeFocused();
});

test('geciken alan ekleme kaydı menü sırası kutusundaki odağı almaz', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  await page.getByRole('button', { name: 'Alan ekle' }).click();
  const form = page.getByRole('region', { name: 'Yeni alan' });
  await form.getByLabel(/^Etiket/).fill('Müşteri numarası');
  const order = page.getByRole('region', { name: 'İnsan kaynakları' }).getByLabel('Sıra', {
    exact: true,
  });
  await afterResponse(page, '/api/resource/Custom%20Field', async () => {
    await form.getByRole('button', { name: 'Alanı ekle' }).click();
    await page
      .getByRole('list', { name: 'Çalışma alanları' })
      .getByRole('listitem')
      .filter({ hasText: 'İnsan kaynakları' })
      .getByRole('button', { name: 'Düzenle' })
      .click();
    await order.focus();
  });
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Alan eklendi.' })).toBeVisible();
  await expect(order).toBeFocused();
});

test('ilk alan kaydının yanıtı ikinci kaydın bildirimini erken göstermez', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  const done = page.getByRole('status').filter({ hasText: 'Alan eklendi.' });
  const isAdd = (item: { url(): string; request(): { method(): string } }) =>
    item.url().endsWith('/api/resource/Custom%20Field') && item.request().method() === 'POST';
  const addField = async (label: string) => {
    await page.getByRole('button', { name: 'Alan ekle' }).click();
    const form = page.getByRole('region', { name: 'Yeni alan' });
    await form.getByLabel(/^Etiket/).fill(label);
    await form.getByRole('button', { name: 'Alanı ekle' }).click();
    // Close the form while the save is in flight; the mock server holds this request for 6 seconds.
    await form.getByRole('button', { name: 'Formu kapat' }).click();
    await expect(form).toHaveCount(0);
  };
  const first = page.waitForResponse(isAdd);
  await addField('Müşteri numarası');
  await addField('Sipariş numarası');
  await first;
  const second = page.waitForResponse(isAdd);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  // The second save is still in flight, so the success status waits for the second response.
  await expect(done).toHaveCount(0);
  await second;
  await expect(done).toBeVisible();
});

test('geciken menü kaydı ad formundaki odağı almaz', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  const menu = page.getByRole('region', { name: 'İnsan kaynakları' });
  const name = page.getByLabel(/^Yeni ad/);
  await afterResponse(page, '.customization.set_workspace_layout', async () => {
    await page
      .getByRole('list', { name: 'Çalışma alanları' })
      .getByRole('listitem')
      .filter({ hasText: 'İnsan kaynakları' })
      .getByRole('button', { name: 'Düzenle' })
      .click();
    await menu.getByRole('checkbox', { name: 'Menüde gizle' }).check();
    await menu.getByRole('button', { name: 'Menüyü kaydet' }).click();
    await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).click();
    await name.focus();
  });
  await expect(menu).toHaveCount(0);
  await expect(name).toBeFocused();
});

test('formlar açılınca odak ilk alana geçer, kapanınca düğmeye döner', async ({ page }) => {
  await openDoctype(page);
  // Workspace menu form
  const edit = page
    .getByRole('list', { name: 'Çalışma alanları' })
    .getByRole('listitem')
    .filter({ hasText: 'İnsan kaynakları' })
    .getByRole('button', { name: 'Düzenle' });
  await edit.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('region', { name: 'İnsan kaynakları' });
  await expect(menu.getByRole('checkbox', { name: 'Menüde gizle' })).toBeFocused();
  await menu.getByRole('button', { name: 'Formu kapat' }).focus();
  await page.keyboard.press('Enter');
  await expect(edit).toBeFocused();
  // Field rename form
  await fieldRow(page, 'Açıklama').getByRole('button', { name: 'Yeniden adlandır' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel(/^Yeni ad/)).toBeFocused();
  await page
    .getByRole('region', { name: 'Alanı yeniden adlandır' })
    .getByRole('button', { name: 'Formu kapat' })
    .click();
  // The add-field form renders its inputs once the DocType schema arrives.
  await page.getByRole('button', { name: 'Alan ekle' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Yeni alan' }).getByLabel(/^Etiket/)).toBeFocused();
});

test('form geç yüklenirken kullanıcının taşıdığı odak yerinde kalır', async ({ page }) => {
  await slowWrites(page);
  await openDoctype(page);
  // The `Custom Field` schema response is delayed in this scenario.
  const meta = page.waitForResponse((item) => {
    const url = new URL(item.url());
    return (
      url.pathname.endsWith('.get_doctype') && url.searchParams.get('doctype') === 'Custom Field'
    );
  });
  await page.getByRole('button', { name: 'Alan ekle' }).focus();
  await page.keyboard.press('Enter');
  const form = page.getByRole('region', { name: 'Yeni alan' });
  const close = form.getByRole('button', { name: 'Formu kapat' });
  await close.focus();
  await meta;
  await expect(form.getByLabel(/^Etiket/)).toBeVisible();
  await expect(close).toBeFocused();
});

test('yetkisi olmayan kullanıcı sayfayı açamaz (kabul ölçütü 5)', async ({ page }) => {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'rol-tenant-admin-assistant',
  ] as const);
  await page.goto(PATH);
  await expect(page.getByText(/Bu sayfayı açma yetkiniz yok/)).toBeVisible(FIRST_CONTENT);
  await expect(page.getByRole('heading', { name: TITLE, level: 1 })).toHaveCount(0);
});
