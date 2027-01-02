import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';
import { findClippedButtons, scaleRootText, settle } from '../../../testing/gilt/playwright';

/** Submit, Cancel and Amend with the keyboard at 200% text size. The harness has no live system. */
const open = async (page: Page, query = '') => {
  await page.goto(`/src/views/record/harness/?scenario=lifecycle${query}`);
  await expect(page.locator('.rv-header-title')).toBeVisible();
  await scaleRootText(page, 2);
};

/** The page does not scroll sideways, the element is inside the screen and no button text is cut. */
async function expectFits(page: Page, element: Locator) {
  await expect(element).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const box = await element.evaluate((el) => {
    const { left, right } = el.getBoundingClientRect();
    return { left, right, screen: window.innerWidth };
  });
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(box.screen + 0.5);
  for (const scope of ['.rv-header', '.rv-banner', '.atonota-modal']) {
    if ((await page.locator(scope).count()) === 0) continue;
    expect(await findClippedButtons(page, { scope })).toEqual([]);
  }
}

/** macOS WebKit does not Tab to buttons. Alt+Tab is used there (same as login.spec.ts). */
const tabKey = (page: Page) =>
  page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';

/** Moves the focus with Tab only, as a keyboard user does. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey(page));
  }
  await expect(target).toBeFocused();
}

/** A button of the form header. The dialog has buttons with similar names. */
const button = (page: Page, name: string) =>
  page.locator('.rv-header-actions').getByRole('button', { name });

/** The dialog takes the focus after its open step. A Tab before that would move in the page. */
async function expectDialogFocus(page: Page) {
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.atonota-modal :focus')).toHaveCount(1);
  await settle(page);
}

/** Presses the header button and the confirm button of its dialog. */
async function confirmWithKeyboard(page: Page, action: string, confirm: string) {
  await tabTo(page, button(page, action));
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expectDialogFocus(page);
  const yes = dialog.getByRole('button', { name: confirm });
  await tabTo(page, yes);
  await expectFits(page, yes);
  await page.keyboard.press('Enter');
}

/** One line at the bottom edge shows the focus. A ring around the element is not allowed. */
async function expectTitleFocus(page: Page) {
  const title = page.locator('.rv-header-title');
  await expect(title).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title).toBeFocused();
  const look = await title.evaluate((el) => {
    const style = getComputedStyle(el);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(look.outline).toBe('none');
  expect(look.shadow).toContain('inset');
}

/** The contrast rule of WCAG does not cover a disabled control. axe does not see antd's select as one. */
async function expectNoAxeViolations(page: Page) {
  await settle(page);
  const axe = await new AxeBuilder({ page })
    .include('.rv-root')
    .exclude('.ant-select-disabled .ant-select-selection-item')
    .analyze();
  expect(axe.violations).toEqual([]);
}

test('submit works with the keyboard and fits at 200% text size', async ({ page }, testInfo) => {
  await open(page);
  await expectFits(page, button(page, 'Kesinleştir'));

  // Escape closes the dialog without the action, and the focus goes back to the button.
  await tabTo(page, button(page, 'Kesinleştir'));
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expectDialogFocus(page);
  await expectFits(page, page.locator('.atonota-modal'));
  await expect(dialog.getByText('Kesinleşen kayıt düzenlenemez.')).toBeVisible();
  await testInfo.attach('dialog', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button(page, 'Kesinleştir')).toBeFocused();

  await confirmWithKeyboard(page, 'Kesinleştir', 'Kaydı kesinleştir');
  await expect(page.getByRole('status').filter({ hasText: 'Kayıt kesinleşti.' })).toHaveCount(1);
  await expectTitleFocus(page);
  await expectFits(page, page.locator('.rv-pill--success'));
  await expectFits(page, button(page, 'İptal et'));
  await testInfo.attach('submitted', { body: await page.screenshot(), contentType: 'image/png' });
  await expectNoAxeViolations(page);
});

test('cancel and amend work with the keyboard and fit at 200% text size', async ({ page }) => {
  await open(page);
  await confirmWithKeyboard(page, 'Kesinleştir', 'Kaydı kesinleştir');
  await expectTitleFocus(page);

  await confirmWithKeyboard(page, 'İptal et', 'Kaydı iptal et');
  await expect(page.getByRole('status').filter({ hasText: 'Kayıt iptal edildi.' })).toHaveCount(1);
  await expectTitleFocus(page);
  await expectNoAxeViolations(page);

  await expectFits(page, button(page, 'Değiştir'));
  await tabTo(page, button(page, 'Değiştir'));
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'Yeni taslak oluşturuldu.' }),
  ).toHaveCount(1);
  await expectTitleFocus(page);
  await expectFits(page, button(page, 'Kesinleştir'));
});

test('the fields are locked while the record is submitted', async ({ page }) => {
  await open(page, '&hold=1');
  await confirmWithKeyboard(page, 'Kesinleştir', 'Kaydı kesinleştir');
  const submit = button(page, 'Kesinleştir');
  await expect(submit).toHaveClass(/ant-btn-loading/);
  await expect(submit).toBeFocused();
  await expectFits(page, submit);
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press(tabKey(page));
    expect(await page.evaluate(() => !!document.activeElement?.closest('.rv-fields'))).toBe(false);
  }
  await page.evaluate(() => window.dispatchEvent(new Event('harness:finish')));
  await expect(page.locator('.rv-pill--success')).toBeVisible();
  await expect(page.locator('.rv-fields')).not.toHaveAttribute('inert');
});

test('a refused action keeps the form, and the button has the focus again', async ({
  page,
}, testInfo) => {
  await open(page, '&result=forbidden');
  await confirmWithKeyboard(page, 'Kesinleştir', 'Kaydı kesinleştir');
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('Bu işlem için yetkiniz yok.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, 'Kesinleştir')).toBeFocused();
  await expect(page.locator('.rv-fields')).toBeVisible();
  await expectFits(page, alert);
  await testInfo.attach('refused', { body: await page.screenshot(), contentType: 'image/png' });
});

test('a conflict without a draft has one way on, and it fits', async ({ page }, testInfo) => {
  await open(page, '&result=conflict');
  await confirmWithKeyboard(page, 'Kesinleştir', 'Kaydı kesinleştir');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Devam etmek için sunucu sürümünü yükleyin.');
  await expect(alert.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const load = alert.getByRole('button', { name: 'Sunucu sürümünü yükle' });
  await expectFits(page, load);
  await testInfo.attach('conflict', { body: await page.screenshot(), contentType: 'image/png' });
  await tabTo(page, load);
  await page.keyboard.press('Enter');
  await expect(alert).toHaveCount(0);
  await expectTitleFocus(page);
});

for (const result of ['forbidden', 'conflict']) {
  test(`the ${result} banner comes into view below the sticky header`, async ({ page }) => {
    await open(page, `&result=${result}`);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await confirmWithKeyboard(page, 'Kesinleştir', 'Kaydı kesinleştir');
    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const place = await alert.evaluate((el) => ({
      top: el.getBoundingClientRect().top,
      header: document.querySelector('.rv-header')?.getBoundingClientRect().bottom ?? 0,
    }));
    expect(place.top).toBeGreaterThanOrEqual(place.header - 1);
    // Right below the header. A second room of the same height would push it down.
    expect(place.top).toBeLessThan(place.header + 48);
  });
}

test('Save keeps the focus while it runs, then the title has it', async ({ page }) => {
  await open(page, '&hold=1');
  await page.getByRole('textbox', { name: /Çalışan Adı/ }).fill('Yeni Kişi');
  const save = button(page, 'Kayde');
  // The header is before the field, so the way back is shorter.
  for (let i = 0; i < 12 && !(await save.evaluate((el) => el === document.activeElement)); i += 1) {
    await page.keyboard.press(`Shift+${tabKey(page)}`);
  }
  await page.keyboard.press('Enter');
  await expect(save).toHaveClass(/ant-btn-loading/);
  await expect(save).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event('harness:finish')));
  await expect(page.getByRole('status').filter({ hasText: 'Kayıt kaydedildi.' })).toHaveCount(1);
  await expectTitleFocus(page);
});
