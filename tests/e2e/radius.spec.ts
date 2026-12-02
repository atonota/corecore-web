import { expect, test, type Locator, type Page } from '../setup/playwright-fixtures';

// Karar 45 köşe değerlerini tarayıcıda ölçer (radius.md, AJA-5884).
// Kaynak denetimi `src/design/radius.test.ts` dosyasıdır. Bu dosya yalnız çizilen sonucu ölçer.
// Kendi bileşenlerimiz rol, etiket ya da data-testid ile bulunur (AJA-1433).
// Ant Design iç parçasının rolü yoktur. Test önce bileşeni bulur, sonra iç parçayı sınıf adıyla seçer.

/** Açık Select kutusunu combobox'ın denetlediği liste üzerinden bulur. */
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
      // `has` iç bulucuyu dış öğeye göre arar. Bu yüzden iç bulucu `page` ile başlar.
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
    // antd onay kutusunu `borderRadiusSM` ile çizer. Karar 45 bu değeri kontrol köşesi (5 px) yapar.
  ).toHaveCSS('border-radius', '5px');

  const middle = page.getByTestId('row-middle');
  const combobox = middle.getByRole('combobox', { name: 'Durum' });
  await middle
    .locator('.ant-select-selector', { has: page.getByRole('combobox', { name: 'Durum' }) })
    .click();
  const popup = await selectPopup(page, combobox);
  await expect(popup).toBeVisible();
  // Kutunun açıldığı yönü geometriden ölçer. Sınıf adına güvenmez.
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
  // Kutu kontrole bitişiktir. Kontrole bakan iki köşe düzdür, öteki iki köşe kontrol köşesidir.
  // 9 px yalnız ayrık antd kutusunun köşesidir (`popupRadiusSelectors`, foundation.spec.ts).
  expect(corners).toEqual(
    opensDown
      ? { top: ['0px', '0px'], bottom: ['5px', '5px'] }
      : { top: ['5px', '5px'], bottom: ['0px', '0px'] },
  );
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
});

// Klavye odağı alt kenarda düz bir çizgidir. Çizgi yuvarlak köşeyi izlerse kıvrılır.
// Bu yüzden çizginin değdiği alt köşeler odakta 0 px olur. Üst köşeler 5 px kalır.
test('kullanıcı satırında klavye odağı düz bir alt çizgidir', async ({ page }) => {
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
    await page.keyboard.press('Tab');
    if (await row.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(row).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');

  const focused = await read();
  // Çevreleyen halka yoktur. Tek gösterge alt kenardaki iç çizgidir.
  expect(focused.outline).toBe('none');
  expect(focused.shadow).toMatch(/ 0px -2px 0px 0px inset$/);
  expect(focused.shadow.split('inset').length - 1).toBe(1);
  expect(focused.top).toEqual(['5px', '5px']);
  expect(focused.bottom).toEqual(['0px', '0px']);

  // Fare kullanılınca görünür odak kapanır ve köşeler geri gelir.
  // Olay doğrudan gönderilir. Gerçek tıklama yatay telefonda menü bağlantısına denk gelebilir.
  await page.locator('html').dispatchEvent('pointerdown');
  await expect(page.locator('html')).not.toHaveAttribute('data-focus-mode', 'keyboard');
  expect((await read()).bottom).toEqual(['5px', '5px']);
});
