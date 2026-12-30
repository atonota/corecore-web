// CW-P70: the role matrix keeps the draft on a role switch and binds a save to the role it started on.
// The mock server is in `src/mocks/admin.ts`. The scenarios are in `src/mocks/scenarios.ts`.
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

const ROLE_A = 'Örnek Satış Rolü';
const ROLE_B = 'Employee';
const DELETE_BOX = 'Custom Field, düzey 0, Silme';
const READ_BOX = 'Workspace, düzey 0, Okuma';

interface Write {
  role: string;
  doctype: string;
}

const OPEN_DROPDOWN = '.ant-select-dropdown:not(.ant-select-dropdown-hidden)';

/** Picks an antd Select option with the keyboard only: focus, down arrow and Enter. */
async function chooseByKeyboard(page: Page, option: string) {
  // A dropdown that is still closing would take the keys. Wait until it is gone.
  await expect(page.locator(OPEN_DROPDOWN)).toHaveCount(0);
  const input = page.getByLabel('Rol', { exact: true });
  await input.focus();
  await page.keyboard.press('ArrowDown');
  const item = page.locator('.ant-select-item-option', { hasText: option }).last();
  await expect(item).toBeVisible();
  // Just after the list opens, antd moves the active row back to the current value. An arrow key
  // pressed before that is lost, so wait until the opening motion ends.
  await expect(page.locator(OPEN_DROPDOWN)).not.toHaveClass(/-(enter|appear)/);
  for (let step = 0; step < 10; step += 1) {
    if ((await item.getAttribute('class'))?.includes('ant-select-item-option-active')) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(item).toHaveClass(/ant-select-item-option-active/);
  await page.keyboard.press('Enter');
  await expect(page.locator(OPEN_DROPDOWN)).toHaveCount(0);
}

async function useScenario(page: Page, name: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    name,
  ] as const);
}

function recordWrites(page: Page): Write[] {
  const writes: Write[] = [];
  page.on('request', (request) => {
    if (request.url().includes('set_role_permission'))
      writes.push(JSON.parse(request.postData() ?? '{}') as Write);
  });
  return writes;
}

async function openRole(page: Page, role: string) {
  await page.goto('/administration');
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible();
  await chooseByKeyboard(page, role);
  const matrix = page.getByRole('region', { name: `Rol matrisi: ${role}` });
  await expect(matrix).toBeVisible();
  return matrix;
}

async function pressButton(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
}

async function expectNoSidewaysOverflow(page: Page) {
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
}

test('CW-P70-A: cancelling a switch keeps role A and its draft', async ({ page }, testInfo) => {
  const matrix = await openRole(page, ROLE_A);
  const box = matrix.getByRole('checkbox', { name: DELETE_BOX });
  await box.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('1 değişiklik var')).toBeVisible();

  await chooseByKeyboard(page, ROLE_B);
  const ask = page.getByRole('dialog', {
    name: `${ROLE_A} rolündeki kaydedilmemiş değişiklikler silinsin mi?`,
  });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText(`${ROLE_B} rolünü açarsanız bu değişiklikler silinir.`);
  await expectNoSidewaysOverflow(page);
  await testInfo.attach('switch-dialog', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  // At 200 % text size the decision buttons stay on screen and the page does not overflow.
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expect(ask.getByRole('button', { name: `${ROLE_A} rolünde kal` })).toBeInViewport();
  await expectNoSidewaysOverflow(page);
  await testInfo.attach('switch-dialog-200', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));
  // Escape keeps role A. Focus returns to the role list.
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  await expect(page.getByLabel('Rol', { exact: true })).toBeFocused();
  await expect(matrix).toBeVisible();
  await expect(box).toBeChecked();
  await expect(page.getByText('1 değişiklik var')).toBeVisible();

  // Confirming the switch opens B without A's draft.
  await chooseByKeyboard(page, ROLE_B);
  await expect(ask).toBeVisible();
  await pressButton(page, `Değişiklikleri sil ve ${ROLE_B} rolünü aç`);
  const matrixB = page.getByRole('region', { name: `Rol matrisi: ${ROLE_B}` });
  await expect(matrixB).toBeVisible();
  await expect(page.getByText(/değişiklik var/)).toHaveCount(0);
});

test('CW-P70-B: a slow save stays open and stays on role A', async ({ page }, testInfo) => {
  await useScenario(page, 'rol-kaydi-yavas');
  const writes = recordWrites(page);
  const matrix = await openRole(page, ROLE_A);
  await matrix.getByRole('checkbox', { name: DELETE_BOX }).focus();
  await page.keyboard.press('Space');
  await pressButton(page, 'Kaydet');
  await pressButton(page, 'Değişiklikleri kaydet');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`${ROLE_A} rolünün değişiklikleri kaydediliyor.`);
  await testInfo.attach('pending-save', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // Escape does not close the pending review. The role list is closed while the request waits.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(page.locator('.ant-select').filter({ has: page.getByLabel('Rol') })).toHaveClass(
    /ant-select-disabled/,
  );

  await expect(page.getByText(`${ROLE_A} rolündeki değişiklikler kaydedildi.`)).toBeVisible({
    timeout: 10_000,
  });
  expect(writes).toEqual([expect.objectContaining({ role: ROLE_A, doctype: 'Custom Field' })]);

  // The result of A does not show on B, and nothing is written for B.
  await chooseByKeyboard(page, ROLE_B);
  await expect(page.getByRole('region', { name: `Rol matrisi: ${ROLE_B}` })).toBeVisible();
  await expect(page.getByText(/rolündeki değişiklikler kaydedildi/)).toHaveCount(0);
  expect(writes.filter((write) => write.role === ROLE_B)).toEqual([]);
  await expectNoSidewaysOverflow(page);
});

test('CW-P70-C: only the failed row is sent again for role A', async ({ page }) => {
  await useScenario(page, 'rol-satiri-hata');
  const writes = recordWrites(page);
  const matrix = await openRole(page, ROLE_A);
  await matrix.getByRole('checkbox', { name: DELETE_BOX }).focus();
  await page.keyboard.press('Space');
  await matrix.getByRole('checkbox', { name: READ_BOX }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('2 değişiklik var')).toBeVisible();
  await pressButton(page, 'Kaydet');
  await pressButton(page, 'Değişiklikleri kaydet');

  const failed = page.getByRole('alert');
  await expect(failed).toContainText(`${ROLE_A} rolündeki bazı değişiklikler kaydedilmedi.`);
  await expect(failed).toContainText('Bu satır kaydedilmedi: Custom Field, düzey 0.');
  await expect(page.getByText('1 değişiklik var')).toBeVisible();
  expect(writes.map((write) => write.doctype).sort()).toEqual(['Custom Field', 'Workspace']);

  await pressButton(page, 'Kaydet');
  await pressButton(page, 'Değişiklikleri kaydet');
  await expect(page.getByText(`${ROLE_A} rolündeki değişiklikler kaydedildi.`)).toBeVisible();
  expect(writes).toHaveLength(3);
  expect(writes[2]).toEqual(expect.objectContaining({ role: ROLE_A, doctype: 'Custom Field' }));
  await expectNoSidewaysOverflow(page);
});
