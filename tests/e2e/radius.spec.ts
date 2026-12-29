import { expect, test, type Locator, type Page } from '../setup/playwright-fixtures';

// Measures the decision 45 corner values in the browser (radius.md, AJA-5884).
// The source check is `src/design/radius.test.ts`. This file only measures the rendered result.
// Our own components are found by role, label or data-testid (AJA-1433).
// Ant Design inner parts have no role. The test finds the component first, then picks the inner part by class name.

/** Finds the open Select popup through the list the combobox controls. */
async function selectPopup(page: Page, combobox: Locator) {
  const listId = await combobox.getAttribute('aria-controls');
  expect(listId).toBeTruthy();
  return page.locator('.ant-select-dropdown', { has: page.locator(`[id="${listId}"]`) });
}

const userRows = (page: Page) =>
  page.getByRole('list', { name: 'Kullanıcı listesi' }).getByRole('button');

test('kart 21 px, GenUI kartı 17 px, kullanıcı satırı 5 px köşe alır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  for (const [path, find, radius] of [
    ['/administration', userRows, '5px'],
    ['/_demo/controls', (p: Page) => p.getByTestId('card'), '21px'],
    ['/_demo/genui', (p: Page) => p.getByRole('group', { name: 'Değişiklik önerisi' }), '17px'],
  ] as const) {
    await page.goto(path);
    await expect(find(page).first(), path).toHaveCSS('border-radius', radius);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      path,
    ).toBe(true);
  }
});

test('kontrol her boyutta 5 px kalır, bitişik Select kutusu da 5 px alır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.goto('/_demo/controls');
  for (const size of ['small', 'middle', 'large']) {
    const row = page.getByTestId(`row-${size}`);
    await expect(row.getByTestId(`button-${size}`)).toHaveCSS('border-radius', '5px');
    for (const part of [
      // `has` resolves the inner locator relative to the outer element. So the inner locator starts from `page`.
      row.locator('.ant-input-affix-wrapper', { has: page.getByRole('textbox', { name: 'Ad' }) }),
      row.locator('.ant-select-selector', { has: page.getByRole('combobox', { name: 'Durum' }) }),
      row.locator('.ant-input-number', { has: page.getByRole('spinbutton', { name: 'Adet' }) }),
    ]) {
      await expect(part, size).toHaveCSS('border-radius', '5px');
    }
  }
  await expect(
    page
      .locator('.ant-checkbox', { has: page.getByRole('checkbox', { name: 'Seç' }) })
      .locator('.ant-checkbox-inner'),
    // antd draws the checkbox with `borderRadiusSM`. Decision 45 sets this value to the control radius (5 px).
  ).toHaveCSS('border-radius', '5px');

  const middle = page.getByTestId('row-middle');
  const combobox = middle.getByRole('combobox', { name: 'Durum' });
  await middle
    .locator('.ant-select-selector', { has: page.getByRole('combobox', { name: 'Durum' }) })
    .click();
  const popup = await selectPopup(page, combobox);
  await expect(popup).toBeVisible();
  // Measures the direction the popup opens from geometry. It does not trust the class name.
  const control = middle.locator('.ant-select-selector', {
    has: page.getByRole('combobox', { name: 'Durum' }),
  });
  const controlBox = await control.boundingBox();
  const popupBox = await popup.boundingBox();
  expect(controlBox).toBeTruthy();
  expect(popupBox).toBeTruthy();
  const opensDown = popupBox!.y >= controlBox!.y + controlBox!.height / 2;
  const corners = await popup.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      top: [style.borderTopLeftRadius, style.borderTopRightRadius],
      bottom: [style.borderBottomLeftRadius, style.borderBottomRightRadius],
    };
  });
  // The popup touches the control. The two corners facing the control are square; the other two use the control radius.
  // 9 px is only the radius of a detached antd popup (`popupRadiusSelectors`, foundation.spec.ts).
  expect(corners).toEqual(
    opensDown
      ? { top: ['0px', '0px'], bottom: ['5px', '5px'] }
      : { top: ['5px', '5px'], bottom: ['0px', '0px'] },
  );
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
});

// Keyboard focus is a straight line on the bottom edge. The line would curve if it followed a rounded corner.
// So the bottom corners the line touches become 0 px on focus. The top corners stay 5 px.
test('kullanıcı satırında klavye odağı düz bir alt çizgidir', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.goto('/administration');
  const row = userRows(page).first();
  await expect(row).toBeVisible();
  const read = () =>
    row.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        top: [style.borderTopLeftRadius, style.borderTopRightRadius],
        bottom: [style.borderBottomLeftRadius, style.borderBottomRightRadius],
        shadow: style.boxShadow,
        outline: style.outlineStyle,
      };
    });
  expect(await read()).toEqual({
    top: ['5px', '5px'],
    bottom: ['5px', '5px'],
    shadow: 'none',
    outline: 'none',
  });

  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    if (await row.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(row).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');

  const focused = await read();
  // There is no surrounding ring. The only indicator is the inner line on the bottom edge.
  expect(focused.outline).toBe('none');
  expect(focused.shadow).toMatch(/ 0px -2px 0px 0px inset$/);
  expect(focused.shadow.split('inset').length - 1).toBe(1);
  expect(focused.top).toEqual(['5px', '5px']);
  expect(focused.bottom).toEqual(['0px', '0px']);

  // When the mouse is used, the visible focus turns off and the corners come back.
  // The event is dispatched directly. A real click could land on a menu link on a landscape phone.
  await page.locator('html').dispatchEvent('pointerdown');
  await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode', 'keyboard');
  expect((await read()).bottom).toEqual(['5px', '5px']);
});
