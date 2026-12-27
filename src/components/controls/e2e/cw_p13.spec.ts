import { expect, test } from '../../../../tests/setup/playwright-fixtures';

test('IME yazımı bitene kadar menü sonuçlarını korur', async ({ page }) => {
  await page.goto('/_demo/controls');
  await page.getByRole('button', { name: 'searchable', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Menüde ara' });
  const edit = page.getByRole('menuitem', { name: 'Düzenle' });
  await expect(edit).toBeVisible();
  await input.dispatchEvent('compositionstart');
  for (const value of ['に', 'にほ', 'にほん']) {
    await input.fill(value);
    await expect(input).toHaveValue(value);
    await expect(edit).toBeVisible();
  }
  await input.dispatchEvent('compositionend', { data: 'にほん' });
  await expect(edit).toHaveCount(0);
  await input.fill('dü');
  await expect(edit).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Kopyala' })).toHaveCount(0);
});

test('menü klavye düzenindeki harfi ve eşleşmeyen tuşun adını gösterir', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'keyboard', {
      value: { getLayoutMap: async () => new Map([['KeyC', 'ç']]) },
    }),
  );
  await page.goto('/_demo/controls');
  await page.getByRole('button', { name: 'shortcut', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /Kopyala/ }).locator('kbd')).toHaveText('ç');
  await expect(page.getByRole('menuitem', { name: /Düzenle/ }).locator('kbd')).toHaveText('Enter');
});

test('bağlantı alanı yazım sırasında seçenekleri korur ve sonra arar', async ({ page }) => {
  await page.goto('/src/views/record/harness/');
  const field = page.locator('[data-fieldname="department"]');
  await field.locator('.ant-select-selector').click();
  const input = field.getByRole('combobox');
  const option = page.locator('.ant-select-dropdown').getByText('Mühendislik', { exact: true });
  await expect(option).toBeVisible();
  await input.dispatchEvent('compositionstart');
  await input.fill('にほん');
  await expect(input).toHaveValue('にほん');
  await expect(option).toBeVisible();
  await input.dispatchEvent('compositionend', { data: 'にほん' });
  await expect(option).toBeHidden();
  await expect(page.getByRole('option', { name: 'DEP-ENG', selected: true })).toHaveCount(1);
  await input.fill('mü');
  await expect(option).toBeVisible();
});

test('klavye düzeni okunamazsa tuş adını korur', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'keyboard', { value: undefined }),
  );
  await page.goto('/_demo/controls');
  await page.getByRole('button', { name: 'shortcut', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /Kopyala/ }).locator('kbd')).toHaveText('C');
});
