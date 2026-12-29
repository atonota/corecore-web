// CW-P66: technical names come from a permission-filtered search and the form shows a summary
// before saving. The sample server is `src/mocks/admin.ts`. All data is synthetic.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { isRingShadow, splitShadows } from '../../../tests/setup/odak-gostergesi';

const SECTION = 'Kullanıcı izinleri ve kurallar';
const BRANCH = 'Örnek Şube';
const SUMMARY = 'Kaydetmeden önce özet';
/** Options of the open dropdown. antd keeps closed dropdowns in the page, hidden. */
const OPEN_OPTION = '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option';

async function openDialog(page: Page, tab: 'permissions' | 'rules') {
  await page.goto('/administration');
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible();
  const section = page.getByRole('region', { name: SECTION });
  if (tab === 'rules') {
    // The tab is chosen with the keyboard: right arrow and Enter on the selected tab.
    await section.getByRole('tab', { name: 'Kullanıcı izinleri' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(section.getByRole('tab', { name: 'Erişim kuralları' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  }
  await section.getByRole('button', { name: tab === 'rules' ? 'Kural ekle' : 'İzin ekle' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Wait for the opening motion to end before the first click (AJA-4782).
  await expect(dialog).not.toHaveClass(/ant-zoom-/);
  return dialog;
}

/** Types into a picker and picks the option with the arrow keys and Enter. */
async function searchAndChoose(page: Page, label: string, text: string | null, option: string) {
  const input = page.getByRole('dialog').getByLabel(label, { exact: true });
  await input.focus();
  // A picker without search opens with the down arrow.
  if (text === null) await page.keyboard.press('ArrowDown');
  else await input.fill(text);
  const item = page.locator(OPEN_OPTION, { hasText: option }).last();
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

async function overflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function expectReadable(page: Page) {
  const texts = await page
    .getByRole('dialog')
    .locator('label, p, dt, dd, h3, .ant-select-selection-item')
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => (node.textContent ?? '').trim())
        .map((node) => {
          const style = getComputedStyle(node);
          return { size: Number.parseFloat(style.fontSize), family: style.fontFamily };
        }),
    );
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.every((entry) => entry.size >= 14)).toBe(true);
  expect(texts[0]?.family.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
}

test('CW-P66-A two similar records stay apart and the chosen technical name is sent', async ({
  page,
}) => {
  const sent: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/resource/User%20Permission'))
      sent.push(request.postDataJSON());
  });
  const dialog = await openDialog(page, 'permissions');
  await searchAndChoose(page, 'Kullanıcı', 'Örnek', 'ornek.calisan@example.test');
  await searchAndChoose(page, 'Kayıt türü', 'Şube', BRANCH);

  const value = dialog.getByLabel('Değer', { exact: true });
  await value.focus();
  await page.keyboard.press('ArrowDown');
  const options = page.locator(OPEN_OPTION, { hasText: BRANCH });
  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toContainText('SUBE-0001');
  await expect(options.nth(0)).toContainText('İstanbul');
  await expect(options.nth(1)).toContainText('SUBE-0002');
  await expect(options.nth(1)).toContainText('Ankara');
  await page.keyboard.press('Escape');
  await searchAndChoose(page, 'Değer', 'SUBE', 'SUBE-0002');

  const summary = dialog.getByRole('region', { name: SUMMARY });
  await expect(summary).toContainText('Örnek Çalışan · ornek.calisan@example.test');
  await expect(summary).toContainText(`${BRANCH}: ${BRANCH} · SUBE-0002`);
  await expect(summary).toContainText('Kesin erişim kararını kayıtta sunucu verir.');
  await expectReadable(page);
  expect(
    (await new AxeBuilder({ page }).include('.ant-modal').analyze()).violations.map(
      (violation) => violation.id,
    ),
  ).toEqual([]);

  await dialog.getByRole('button', { name: 'İzni kaydet' }).click();
  await expect(dialog).toBeHidden();
  expect(sent).toEqual([
    expect.objectContaining({
      user: 'ornek.calisan@example.test',
      allow: BRANCH,
      for_value: 'SUBE-0002',
    }),
  ]);
  await expect(page.getByRole('region', { name: SECTION })).toContainText(`${BRANCH}: SUBE-0002`);
});

test('CW-P66-B a new record type does not carry the old value', async ({ page }) => {
  const dialog = await openDialog(page, 'permissions');
  await searchAndChoose(page, 'Kullanıcı', 'Örnek', 'ornek.kisi@example.test');
  await searchAndChoose(page, 'Kayıt türü', 'Şube', BRANCH);
  await searchAndChoose(page, 'Değer', 'SUBE', 'SUBE-0001');
  await searchAndChoose(page, 'Kayıt türü', 'Customer', 'Customer');

  await expect(dialog.getByRole('status')).toHaveText(
    'Kayıt türü değişti. SUBE-0001 değeri eski türe aitti ve temizlendi. Yeni bir değer seçin.',
  );
  await expect(dialog.getByRole('button', { name: 'İzni kaydet' })).toBeDisabled();
  // The server refuses the search on "Customer": no name appears, the field shows the format.
  const value = dialog.getByRole('textbox', { name: 'Değer' });
  await expect(value).toHaveValue('');
  await expect(value).toHaveAccessibleDescription(
    'Bu alanda arama kullanılamıyor. Teknik adı tam yazın. Örnek: CUST-0001.',
  );
  await expect(dialog.getByRole('region', { name: SUMMARY })).not.toContainText('SUBE-0001');
  await expectReadable(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('CW-P66-C the summary follows the scope and the operations', async ({ page }) => {
  const dialog = await openDialog(page, 'rules');
  await dialog.getByLabel('Başlık', { exact: true }).fill('Örnek kural');
  await searchAndChoose(page, 'Kayıt türü', 'Custom', 'Custom Field');
  await searchAndChoose(page, 'Kuralın rolü', null, 'Örnek Satış Rolü');
  const summary = dialog.getByRole('region', { name: SUMMARY });
  await expect(summary).toContainText('Yok. Kural hiçbir işleme izin vermez.');

  // The scope picker has no search. The keyboard opens it with the down arrow.
  await searchAndChoose(page, 'Kapsam', null, 'Ekibinin kayıtları');
  await expect(summary).toContainText('Sınırlı: Ekibinin kayıtları');

  await dialog.getByRole('checkbox', { name: 'Okuma' }).check();
  await dialog.getByRole('checkbox', { name: 'Düzenleme' }).check();
  await expect(summary).toContainText('Okuma, Düzenleme');

  await searchAndChoose(page, 'Kapsam', null, 'Bütün kayıtlar');
  await expect(summary).toContainText('Bu türün bütün kayıtları. Sınır yok.');
  await expect(summary).not.toContainText('Sınırlı:');
  await expectReadable(page);
});

test('CW-P66 keyboard mode shows focus on the pickers without a ring', async ({ page }) => {
  const dialog = await openDialog(page, 'permissions');
  const user = dialog.getByLabel('Kullanıcı', { exact: true });
  await user.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
  await expect(user).toBeFocused();
  // The arrow keys keep focus in the field while the list is open.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(user).toBeFocused();
  await page.keyboard.press('Escape');
  const focus = await dialog
    .locator('.ant-select-focused .ant-select-selector')
    .first()
    .evaluate((el) => {
      const style = getComputedStyle(el);
      return { outline: style.outlineStyle, shadow: style.boxShadow };
    });
  expect(focus.outline).toBe('none');
  expect(splitShadows(focus.shadow).some(isRingShadow)).toBe(false);
  expect(focus.shadow).toContain('inset');
});
