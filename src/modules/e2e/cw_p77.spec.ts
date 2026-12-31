import AxeBuilder from '@axe-core/playwright';

import { expect, test, type Locator, type Page } from '../../../tests/setup/playwright-fixtures';

// CW-P77: a failed role profile write is checked inside the dialog. The mock server scenario
// chooses how the next write fails (`src/mocks/user-admin.ts`). Only sample data is used.
const SCENARIO_KEY = 'atonota.mock-senaryo';

async function useScenario(page: Page, name: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    SCENARIO_KEY,
    name,
  ] as const);
}

/** Opens the sample worker record and assigns the leave approver profile with the keyboard. */
async function assignOnce(page: Page, browserName: string): Promise<Locator> {
  await page.goto('/administration');
  const list = page.getByRole('list', { name: 'Kullanıcı listesi' });
  await list.getByRole('button', { name: /Örnek Çalışan/ }).click();
  await page.getByRole('button', { name: 'Rol profilini değiştir' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveClass(/ant-zoom-/);
  await dialog.getByRole('combobox', { name: 'Rol profili' }).focus();
  await page.keyboard.press('ArrowDown');
  const option = page.locator('.ant-select-item-option', { hasText: 'İzin Onaycısı' });
  await expect(option).toBeVisible();
  for (let step = 0; step < 5; step += 1) {
    if ((await option.getAttribute('class'))?.includes('ant-select-item-option-active')) break;
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await expect(dialog.getByText('Leave Approver')).toBeVisible();
  // WebKit uses Option+Tab to include buttons in the keyboard order.
  const assign = dialog.getByRole('button', { name: 'Profili ata' });
  for (
    let step = 0;
    step < 5 && !(await assign.evaluate((el) => el === document.activeElement));
    step += 1
  )
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(assign).toBeFocused();
  await page.keyboard.press('Enter');
  return dialog;
}

/** The focused control shows the bottom line indicator and no surrounding ring. */
async function expectFocusLine(page: Page, control: Locator) {
  await expect(control).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
  const style = await control.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { shadow: computed.boxShadow, outline: computed.outlineStyle };
  });
  expect(style.shadow).toMatch(/inset/);
  expect(style.outline).toBe('none');
}

/** No horizontal page overflow, also with 200% text size. */
async function expectFits(page: Page) {
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
}

function countWrites(page: Page) {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('set_user_role_profiles')) writes.push(request.url());
  });
  return writes;
}

test('CW-P77-A applied after a lost answer: the profile is confirmed, no second write', async ({
  page,
  browserName,
}, testInfo) => {
  await useScenario(page, 'rol-profili-yanit-kaybi');
  const writes = countWrites(page);
  const dialog = await assignOnce(page, browserName);
  await expect(dialog.getByText('Profil zaten atanmış. İstek yeniden gönderilmedi.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: /ata$/ })).toHaveCount(0);
  await expectFocusLine(page, dialog.getByRole('button', { name: 'Kapat', exact: true }));
  await expectFits(page);
  expect((await new AxeBuilder({ page }).include('.ant-modal').analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('cw-p77-a.png') });
  await page.keyboard.press('Enter');
  await expect(page.getByText('Rol profili atandı.')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rol profilini değiştir' })).toBeFocused();
  expect(writes).toHaveLength(1);
});

test('CW-P77-B not applied: a fresh difference and a new confirmation allow one write', async ({
  page,
  browserName,
}, testInfo) => {
  await useScenario(page, 'rol-profili-uygulanmadi');
  const writes = countWrites(page);
  const dialog = await assignOnce(page, browserName);
  await expect(
    dialog.getByText('Profil atanmadı. Güncel farkı inceleyin ve yeniden onaylayın.'),
  ).toBeVisible();
  await expect(dialog.getByText('Sales User kalkar.')).toBeVisible();
  const again = dialog.getByRole('button', { name: 'Onayla ve yeniden ata' });
  await expectFocusLine(page, again);
  // Shift+Tab and Tab keep the focus line visible on the way back.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expectFocusLine(page, again);
  await expectFits(page);
  await page.screenshot({ path: testInfo.outputPath('cw-p77-b.png') });
  expect(writes).toHaveLength(1);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Rol profili atandı.')).toBeVisible();
  expect(writes).toHaveLength(2);
});

test('CW-P77-C right removed: writing stays closed with the reason and the next step', async ({
  page,
  browserName,
}) => {
  await useScenario(page, 'rol-profili-yetki-kalkti');
  const writes = countWrites(page);
  const dialog = await assignOnce(page, browserName);
  await expect(dialog.getByRole('alert')).toContainText(
    'Bu kullanıcının rol profilini artık değiştiremezsiniz. Yetkiniz kalkmış olabilir.',
  );
  await expect(dialog.getByRole('alert')).toContainText(
    'Pencereyi kapatın. Yetkinizi başka bir yöneticiye denetletin.',
  );
  await expect(dialog.getByRole('button', { name: /ata$/ })).toHaveCount(0);
  await expectFocusLine(page, dialog.getByRole('button', { name: 'Kapat', exact: true }));
  await expectFits(page);
  expect(writes).toHaveLength(1);
});

test('CW-P77-C read fails: writing stays closed until a read succeeds', async ({
  page,
  browserName,
}) => {
  await useScenario(page, 'rol-profili-okuma-hatasi');
  const writes = countWrites(page);
  const dialog = await assignOnce(page, browserName);
  await expect(dialog.getByRole('alert')).toContainText('Güncel rolleri okuyamadık.');
  await expect(dialog.getByRole('button', { name: /ata$/ })).toHaveCount(0);
  const reread = dialog.getByRole('button', { name: 'Rolleri yeniden oku' });
  await expectFocusLine(page, reread);
  await expectFits(page);
  await page.keyboard.press('Enter');
  await expect(
    dialog.getByText('Profil atanmadı. Güncel farkı inceleyin ve yeniden onaylayın.'),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
});
