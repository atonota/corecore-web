import type { Locator, Page } from '../setup/playwright-fixtures';
import { inputs } from '../../scripts/journey-matrix';
import { SAMPLE_IDP_URL, sampleLoginUrl } from '../../src/mocks/fixtures';
import { isBottomBarOnly, splitShadows, tokenColor } from '../setup/odak-gostergesi';

import { expect, test } from '../setup/playwright-fixtures';

test('safe-area', async ({ page }) => {
  await page.goto('/');
  const identity = page.locator('.shell-identity');
  await expect(identity).toBeVisible();
  await page.locator('.shell').evaluate((el) => {
    el.style.setProperty('--shell-safe-left', '42px');
    el.style.setProperty('--shell-safe-right', '36px');
  });
  for (const dir of ['ltr', 'rtl']) {
    await page.locator('html').evaluate((el, d) => el.setAttribute('dir', d), dir);
    await expect(identity).toHaveCSS('padding-left', '42px');
    await expect(identity).toHaveCSS('padding-right', '36px');
  }
});

async function visibleFocus(target: Locator) {
  const color = await tokenColor(target.page(), '--focus-indicator-color');
  await expect(target).toBeFocused();
  await expect
    .poll(
      async () => {
        const { line, shadow } = await target.evaluate((el, color) => {
          // The menu draws the line in `::after`, the shared button in `::before`.
          // The shared number field draws it in `::before` of its own frame.
          const frame = el.closest('.ant-input-number') ?? el;
          const drawn = (pseudo: string) => {
            const bar = getComputedStyle(frame, pseudo);
            return (
              bar.content !== 'none' &&
              bar.display !== 'none' &&
              bar.visibility === 'visible' &&
              Number(bar.opacity) > 0 &&
              parseFloat(bar.height) > 0 &&
              bar.backgroundColor === color
            );
          };
          return {
            line: drawn('::after') || drawn('::before'),
            // The shared input draws the line on its own wrapper.
            shadow: getComputedStyle(el.closest('.ant-input-affix-wrapper') ?? el).boxShadow,
          };
        }, color);
        return line || splitShadows(shadow).some((s) => isBottomBarOnly(s, color));
      },
      { message: 'Visible keyboard focus' },
    )
    .toBe(true);
}

async function tabTo(target: Locator) {
  const page = target.page();
  await expect(target).toBeVisible();
  const key = page.context().browser()?.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press(key);
  }
  await visibleFocus(target);
}

async function customers(page: Page) {
  await page.addInitScript(() =>
    sessionStorage.setItem('atonota.mock-senaryo', 'rol-reseller-admin'),
  );
  await page.goto('/customers');
  return page.getByRole('button', { name: 'Yeni müşteri isteği', exact: true });
}

for (const input of inputs) {
  test.describe(input, () => {
    test.use({ hasTouch: input === 'touch' });
    async function activate(target: Locator) {
      if (input === 'touch') return target.tap();
      if (input === 'mouse') return target.click();
      await tabTo(target);
      await target.page().keyboard.press('Enter');
    }

    test('login / ' + input, async ({ page }) => {
      await page.route(SAMPLE_IDP_URL + '/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>idp pass</title>' }),
      );
      await page.addInitScript(() =>
        sessionStorage.setItem('atonota.mock-senaryo', 'oturum-kapali'),
      );
      await page.goto('/panel');
      const login = page.getByRole('button', { name: 'idp pass ile oturum aç' });
      await expect(login).toBeVisible();
      if (input === 'keyboard') {
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
      }
      await activate(login);
      await expect(page).toHaveURL(sampleLoginUrl.login_url);
      await expect(page).toHaveTitle('idp pass');
    });

    test('sidebar / ' + input, async ({ page }) => {
      await page.goto('/_demo/shell');
      const shell = page.locator('.shell');
      await expect(shell).toBeVisible();
      const compact = (await shell.getAttribute('data-layout')) === 'compact';
      const menu = page.getByRole('button', { name: 'Menüyü aç' });
      if (compact) {
        await activate(menu);
        if (input === 'keyboard') {
          await page.keyboard.press('Escape');
          await expect(menu).toBeFocused();
          await activate(menu);
        }
      } else await expect(page.locator('.shell-sb')).toHaveAttribute('data-wide', 'ready');
      const sales = page.getByRole('button', { name: 'Satış', exact: true });
      const orders = page.getByRole('link', { name: 'Siparişler' });
      if (input === 'keyboard') {
        await tabTo(sales);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
        await expect(orders).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(sales).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
      } else await activate(sales);
      await activate(orders);
      await expect(page).toHaveURL(/\/satis\/siparis$/);
    });

    test('list / ' + input, async ({ page }) => {
      await page.goto('/administration');
      const list = page.getByRole('list', { name: 'Kullanıcı listesi' });
      await activate(list.getByRole('button', { name: /Örnek Çalışan/ }));
      await expect(page.getByRole('heading', { name: 'Örnek Çalışan' })).toBeVisible();
    });

    test('form / ' + input, async ({ page }) => {
      await activate(await customers(page));
      for (const [name, value] of [
        ['Müşteri adı', 'Example'],
        ['İletişim adresi', 'example@example.test'],
      ] as const) {
        const field = page.getByLabel(name);
        if (input === 'keyboard') await tabTo(field);
        else await activate(field);
        await page.keyboard.insertText(value);
      }
      await activate(page.getByRole('button', { name: 'İsteği gönder' }));
      await expect(page.getByText(/İsteğiniz gönderildi.*RCR-0001/)).toBeVisible();
    });

    test('module-activation / ' + input, async ({ page }) => {
      await page.addInitScript(() =>
        sessionStorage.setItem('atonota.mock-senaryo', 'moduller-acik'),
      );
      await page.goto('/administration/modules');
      const row = page
        .getByRole('listitem')
        .or(page.getByRole('row'))
        .filter({ hasText: /^tasks/ });
      await expect(row).toBeVisible();
      const opener = row.getByRole('button', { name: /^tasks/ });
      // A narrow screen shows a list. A tap opens the module in the bottom sheet.
      const compact = await opener.isVisible();
      if (compact) await activate(opener);
      const module = compact ? page.getByRole('dialog', { name: 'tasks', exact: true }) : row;
      const enable = module.getByRole('button', { name: 'Etkinleştir', exact: true });
      await expect(enable).toBeEnabled();
      await activate(enable);
      const review = page.getByRole('region', { name: 'tasks modülünü etkinleştirin' });
      await expect(review.getByRole('heading')).toBeFocused();
      await activate(review.getByRole('button', { name: 'Onayla ve etkinleştir' }));
      await expect(page.getByText('tasks etkinleştirildi. Menü güncellendi.')).toBeVisible();
      const disable = module.getByRole('button', { name: 'Modülü kapat', exact: true });
      await expect(disable).toBeVisible();
      if (compact && input === 'keyboard') {
        await page.keyboard.press('Escape');
        await visibleFocus(opener);
      }
    });

    test('payment / ' + input, async ({ page }) => {
      // The live client has no payment calls yet. The demo page uses the fake payment client.
      await page.goto('/_demo/billing');
      const name = 'Son dört hanesi 5678 olan kart';
      await activate(page.getByRole('button', { name, exact: true }));
      const sheet = page.getByRole('dialog', { name, exact: true });
      await activate(sheet.getByRole('button', { name: 'Varsayılan yapın' }));
      await expect(page.getByText('Varsayılan kartınız değişti.')).toBeVisible();
      await expect(sheet).toBeHidden();
      const row = page.getByRole('button', { name: name + ', varsayılan' });
      await expect(row).toBeFocused();

      const budget = page.getByLabel('Bütçe uyarısı (TRY)');
      if (input === 'keyboard') {
        await visibleFocus(row);
        await tabTo(budget);
      } else await activate(budget);
      await budget.fill('3000');
      await activate(page.getByRole('button', { name: 'Bütçeyi kaydedin' }));
      await expect(page.getByText('Bütçe kaydedildi.')).toBeVisible();
      expect(await page.evaluate(() => window.__billingRequests)).toEqual([
        { method: 'set_as_default', body: 'card-b' },
        { method: 'saveBudget', body: { limitTry: 5000, warningTry: 3000 } },
      ]);
    });
  });
}

async function layout(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await expect(page.locator('.shell')).toHaveAttribute(
    'data-layout',
    width < 768 || height < 500 ? 'compact' : 'wide',
  );
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);
}

test('orientation', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  await (await customers(page)).click();
  const field = page.getByLabel('Müşteri adı');
  await field.fill('Example');
  await layout(page, height, width);
  await expect(field).toHaveValue('Example');
  await expect(field).toBeFocused();
  await layout(page, width, height);
  await expect(field).toHaveValue('Example');
});

test('virtual-keyboard', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  await (await customers(page)).click();
  const field = page.getByLabel('İletişim adresi');
  await field.fill('example@example.test');
  await page.setViewportSize({ width, height: Math.floor(height * 0.6) });
  await expect(field).toBeFocused();
  await field.scrollIntoViewIfNeeded();
  await expect(field).toBeInViewport();
  await page.setViewportSize({ width, height });
  await expect(field).toHaveValue('example@example.test');
});

test('zoom-200', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1024 });
  await page.goto('/');
  await expect(page.locator('.shell-home')).toBeVisible();
  await page.evaluate(() => (document.documentElement.style.zoom = '2'));
  await expect(page.locator('html')).toHaveCSS('zoom', '2');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);
  await expect(page.getByRole('heading', { name: 'Bekleyenler', level: 1 })).toBeInViewport();
});

test('reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/_demo/shell');
  const control = page.locator('.shell .shell-iconbtn:visible').first();
  await expect(control).toBeVisible();
  await control.hover();
  await expect(control).toHaveCSS('transition-duration', '0s');
  await expect(control).toHaveCSS('animation-name', 'none');
});

async function columns(container: Locator, selector: string, point: number, before: number) {
  const grid = container.locator(selector).first();
  await expect(grid).toBeVisible();
  for (const width of [point - 1, point, point + 1]) {
    const count = await container.evaluate(
      (el, { width, selector }) => {
        Object.assign(el.style, {
          boxSizing: 'content-box',
          inlineSize: width + 'px',
          minInlineSize: width + 'px',
          maxInlineSize: width + 'px',
        });
        return getComputedStyle(el.querySelector(selector)!).gridTemplateColumns.split(' ').length;
      },
      { width, selector },
    );
    expect(count, selector + ' at ' + width).toBe(before + Number(width >= point));
  }
}

test('breakpoints', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.shell-home')).toBeVisible();
  for (const width of [767, 768, 769]) await layout(page, width, 800);
  for (const height of [499, 500, 501]) await layout(page, 844, height);
  await page.goto('/administration');
  const invite = page.locator('.users-primary').first();
  await expect(invite).toBeVisible();
  for (const width of [767, 768, 769]) {
    await layout(page, width, 800);
    // Below 48rem the button fills its column. From 48rem it keeps its own width.
    await expect
      .poll(
        () =>
          invite.evaluate((el) => {
            const parent = el.parentElement!;
            const box = getComputedStyle(parent);
            const inner =
              parent.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
            return el.getBoundingClientRect().width >= inner - 0.5;
          }),
        { message: 'invite button fills its column at ' + width },
      )
      .toBe(width < 768);
  }
  await layout(page, 1440, 900);
  await page.goto('/_demo/plan-detail');
  const comparison = page.locator('.plan-comparison').first();
  await expect(comparison).toBeVisible();
  // Two 20rem tracks and one gap fit at this width.
  const gap = await comparison.evaluate((el) => parseFloat(getComputedStyle(el).columnGap));
  await columns(comparison.locator('..'), '.plan-comparison', 640 + gap, 1);
  await columns(page.locator('.plan-card').first(), '.plan-card__grid', 576, 1);
});
