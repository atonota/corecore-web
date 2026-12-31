import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';

const HARNESS = '/src/views/record/harness/';
const APP = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;

/** Two frames: the browser moves the page, then the record view corrects it. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Puts the top `hidden` pixels of the control under the header. Returns a visible point of it. */
async function underHeader(control: Locator, hidden: number) {
  // The web font changes the line heights when it arrives.
  await control.page().evaluate(() => document.fonts.ready);
  await settle(control.page());
  await control.evaluate((el, by) => {
    const edge = document.querySelector('.rv-header')?.getBoundingClientRect().height ?? 0;
    window.scrollBy(0, el.getBoundingClientRect().top - edge + by);
  }, hidden);
  await settle(control.page());
  return control.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { x: box.left + 40, y: box.bottom - 12, top: box.top };
  });
}

/** Presses `key` 40 times. Returns the controls the header covers. */
async function covered(page: Page, key: 'Tab' | 'Shift+Tab') {
  // WebKit on macOS reaches the buttons only with Alt.
  const webkit = page.context().browser()?.browserType().name() === 'webkit';
  const press = webkit ? `Alt+${key}` : key;
  await page.evaluate((forward) => {
    const all = [
      ...document.querySelectorAll<HTMLElement>('.rv-body :is(button, input):not(:disabled)'),
    ];
    (forward ? all[0] : all.at(-1))?.focus();
  }, key === 'Tab');
  const bad: string[] = [];
  let count = 0;
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press(press);
    await settle(page);
    const now = await page.evaluate(() => {
      const el = document.activeElement;
      const header = document.querySelector('.rv-header');
      if (!el?.closest('.rv-body') || !header) return null;
      const frame =
        el.closest('.ant-select, .ant-checkbox-wrapper, .ant-input-affix-wrapper') ?? el;
      const box = frame.getBoundingClientRect();
      // On a phone the identity strip sticks above the header and can be the taller one.
      const strip = document.querySelector('.shell-identity')?.getBoundingClientRect().bottom ?? 0;
      const hidden = Math.max(header.getBoundingClientRect().bottom, strip) - box.top;
      // A tab panel is taller than the screen, so its top edge may stay above.
      const tall = el.getAttribute('role') === 'tabpanel';
      return { bad: !tall && hidden > 0.5, name: `${el.tagName} ${el.className}: ${hidden}` };
    });
    if (!now) continue;
    count += 1;
    if (now.bad) bad.push(now.name);
  }
  return { count, bad };
}

test.describe('sabit başlık odaktaki alanı örtmez', () => {
  for (const [name, url] of [
    ['kayıt formu', HARNESS],
    ['uygulama içinde', APP],
    ['ayar sayfası', '/settings'],
  ] as const)
    for (const key of ['Tab', 'Shift+Tab'] as const)
      test(`${name}, ${key}`, async ({ page }) => {
        await page.goto(url);
        await expect(page.locator('.rv-root .rv-field').first()).toBeVisible();
        const seen = await covered(page, key);
        expect(seen.count).toBeGreaterThan(2);
        expect(seen.bad).toEqual([]);
      });

  // In a low window these forms are longer than the page, so the box around the module page scrolls.
  for (const path of ['/settings', '/settings/branding'])
    for (const key of ['Tab', 'Shift+Tab'] as const)
      test(`alçak pencerede ${path}, ${key}`, async ({ page }) => {
        await page.setViewportSize({ width: page.viewportSize()?.width ?? 320, height: 520 });
        await page.goto(path);
        await expect(page.locator('.rv-root .rv-field').first()).toBeVisible();
        const seen = await covered(page, key);
        expect(seen.count).toBeGreaterThan(2);
        expect(seen.bad).toEqual([]);
      });

  test('tarayıcı payı uygulamasa da uygulama içinde alan örtülmez', async ({ page }) => {
    // A low window: the short sample form must have room to scroll.
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 320, height: 520 });
    await page.goto(APP);
    const field = page.locator('.rv-body').getByRole('textbox', { name: /Örnek başlık/ });
    await expect(field).toBeVisible();
    await settle(page);
    const hidden = () =>
      field.evaluate(
        (el) =>
          (document.querySelector('.rv-header')?.getBoundingClientRect().bottom ?? 0) -
          el.getBoundingClientRect().top,
      );
    // The box around the form scrolls on a wide screen, the page on a narrow one.
    // The first steps only bring the header to its sticky place.
    await expect(async () => {
      await field.evaluate(
        (el, by) => {
          const inner = el.closest('.shell[data-layout="wide"] .shell-body');
          (inner ?? document.documentElement).scrollBy(0, by);
        },
        20 - (await hidden()),
      );
      await settle(page);
      expect(await hidden()).toBeCloseTo(20, 0);
    }).toPass({ timeout: 5_000 });
    await field.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await settle(page);
    expect(await hidden()).toBeLessThanOrEqual(0.5);
  });

  test('kaydedince form kullanıcının bıraktığı yerde kalır', async ({ page }) => {
    // On a phone the identity strip can cover the record name. Then the form moves to show it (next test).
    test.skip((page.viewportSize()?.width ?? 0) < 1280, 'Form yalnız geniş ekranda yerinde kalır.');
    await page.goto(APP);
    const field = page.locator('.rv-body').getByRole('textbox', { name: /Örnek başlık/ });
    await expect(field).toBeVisible();
    await field.fill('Yeni örnek başlık');
    await field.evaluate((el) => {
      const inner = el.closest('.shell[data-layout="wide"] .shell-body');
      (inner ?? document.documentElement).scrollTop = 200;
    });
    await settle(page);
    const top = () => field.evaluate((el) => el.getBoundingClientRect().top);
    const before = await top();
    // `click()` moves the page to the button first. A user presses the button where it is.
    const save = await page.getByRole('button', { name: 'Kaydet' }).first().boundingBox();
    await page.mouse.click((save?.x ?? 0) + 10, (save?.y ?? 0) + 10);
    await expect(page.locator('.rv-header-title')).toBeFocused();
    await settle(page);
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  });

  test('kaydedince odak alan kayıt adı kimlik şeridinin altında kalmaz', async ({ page }) => {
    const width = page.viewportSize()?.width ?? 320;
    await page.setViewportSize({ width, height: width > 500 ? 390 : 568 });
    await page.goto(APP);
    const field = page.locator('.rv-body').getByRole('textbox', { name: /Örnek başlık/ });
    await expect(field).toBeVisible();
    await field.fill('Yeni örnek başlık');
    await page.evaluate(() => (document.documentElement.scrollTop = 260));
    await settle(page);
    // The keyboard press on the button: it scrolls nothing.
    await page
      .getByRole('button', { name: 'Kaydet' })
      .first()
      .evaluate((el: HTMLElement) => {
        el.focus({ preventScroll: true });
        el.click();
      });
    const title = page.locator('.rv-header-title');
    await expect(title).toBeFocused();
    await settle(page);
    const seen = await title.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + 1, box.top + box.height / 2);
      return hit !== null && (el.contains(hit) || hit.contains(el));
    });
    expect(seen).toBe(true);
  });

  test('başlık uzayınca da örtmez', async ({ page }) => {
    await page.goto(HARNESS);
    await page
      .locator('.rv-header')
      .evaluate((el: HTMLElement) => (el.style.paddingBlockEnd = '96px'));
    await expect(page.locator('.rv-root .rv-field').first()).toBeVisible();
    const seen = await covered(page, 'Shift+Tab');
    expect(seen.count).toBeGreaterThan(20);
    expect(seen.bad).toEqual([]);
  });

  for (const [how, hold] of [
    ['kısa', 0],
    ['uzun', 1200],
  ] as const)
    test(`kısmen örtülü alana ${how} basınca sayfa oynamaz`, async ({ page }) => {
      await page.goto(HARNESS);
      const field = page.locator('.rv-body textarea').first();
      await expect(field).toBeVisible();
      const place = await underHeader(field, 20);
      await page.mouse.move(place.x, place.y);
      await page.mouse.down();
      if (hold) await page.waitForTimeout(hold);
      await page.mouse.up();
      await expect(field).toBeFocused();
      await settle(page);
      const { top } = await field.evaluate((el) => el.getBoundingClientRect());
      expect(Math.abs(top - place.top)).toBeLessThanOrEqual(1);
    });

  test('telefon klavyesinin oku gibi, tuşsuz gelen odak da örtülmez', async ({ page }) => {
    await page.goto(HARNESS);
    const pressed = page.locator('.rv-body textarea').first();
    const next = page.locator('.rv-body .ant-input-number-input').first();
    await expect(pressed).toBeVisible();
    await pressed.click();
    await underHeader(next, 20);
    await next.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await settle(page);
    const hidden = await next.evaluate(
      (el) =>
        (document.querySelector('.rv-header')?.getBoundingClientRect().bottom ?? 0) -
        el.getBoundingClientRect().top,
    );
    expect(hidden).toBeLessThanOrEqual(0.5);
  });

  test('soru açıkken başlık sabit değildir, sayfa fazladan kaymaz', async ({ page }) => {
    await page.goto(HARNESS);
    const header = page.locator('.rv-header');
    const room = () =>
      page.evaluate(() => document.documentElement.style.getPropertyValue('--record-header-block'));
    await expect.poll(room).not.toBe('0px');
    await header.evaluate((el: HTMLElement) => {
      el.style.position = 'static';
      el.style.paddingBlockEnd = '40px';
    });
    await expect.poll(room).toBe('0px');
  });
});
