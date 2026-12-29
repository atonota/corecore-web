import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

const PRODUCTS = [
  ['Posta', '/mail'],
  ['Takvim', '/calendar'],
  ['Dosyalar', '/drive'],
  ['Belgeler', '/writer'],
  ['Tablolar', '/sheets'],
  ['Sunumlar', '/slides'],
  ['Çizimler', '/drive/recent?type=drawing'],
  ['Görüntülü görüşme', '/meet'],
] as const;

async function openMenu(page: Page, scenario: string) {
  await page.addInitScript(
    (name) => sessionStorage.setItem('atonota.mock-senaryo', name),
    scenario,
  );
  await page.goto('/');
  await expect(page.locator('.shell')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole('navigation', { name: 'Ana gezinme' });
}

test('the products are menu links that fit the screen', async ({ page }) => {
  const nav = await openMenu(page, 'urunler-acik');
  const links = nav.getByRole('list', { name: 'Ofis araçları' }).getByRole('link');
  await expect(links).toHaveText(PRODUCTS.map(([name]) => name));
  for (const [i, [, path]] of PRODUCTS.entries()) {
    await expect(links.nth(i)).toHaveAttribute('href', path);
  }
  const sizes = await links.evaluateAll((all) =>
    all.map((link) => {
      const label = link.querySelector('.shell-lb') as HTMLElement;
      return {
        height: link.getBoundingClientRect().height,
        font: parseFloat(getComputedStyle(label).fontSize),
        cut: label.scrollWidth > label.clientWidth,
      };
    }),
  );
  for (const size of sizes) {
    expect(size.height).toBeGreaterThanOrEqual(44);
    expect(size.font).toBeGreaterThanOrEqual(14);
    expect(size.cut).toBe(false);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  const { violations } = await new AxeBuilder({ page }).include('.shell-sb').analyze();
  expect(violations).toEqual([]);
});

test('Tab shows one underline indicator and no ring on a product', async ({ page }) => {
  const nav = await openMenu(page, 'urunler-acik');
  const mail = nav.getByRole('link', { name: 'Posta' });
  await mail.focus();
  await page.keyboard.press('Tab');
  const calendar = nav.getByRole('link', { name: 'Takvim' });
  await expect(calendar).toBeFocused();
  const style = await calendar.evaluate((el) => ({
    outline: getComputedStyle(el).outlineStyle,
    shadow: getComputedStyle(el).boxShadow,
  }));
  expect(style.outline).toBe('none');
  expect(style.shadow).toBe('none');
  await expect
    .poll(() => calendar.evaluate((el) => getComputedStyle(el, '::after').opacity))
    .toBe('1');
});

test('a product opens with a full page load', async ({ page }) => {
  const nav = await openMenu(page, 'urunler-acik');
  await page.evaluate(() => Object.assign(window, { samePage: true }));
  await nav.getByRole('link', { name: 'Posta' }).click();
  await page.waitForURL('**/mail');
  await page.waitForLoadState();
  expect(await page.evaluate(() => 'samePage' in window)).toBe(false);
});

test('a closed module leaves the rest of the menu in place', async ({ page }) => {
  const nav = await openMenu(page, 'urunler-kapali');
  await expect(nav.getByRole('link', { name: 'Genel ayarlar' })).toBeVisible();
  await expect(nav.getByText('Ofis araçları')).toHaveCount(0);
});

const settle = (page: Page) =>
  page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );

/** The menu part that really scrolls. */
async function scrollArea(page: Page) {
  const area = await page.evaluateHandle(() => {
    const sidebar = document.querySelector('.shell-sb') as HTMLElement;
    const all = [sidebar, ...sidebar.querySelectorAll<HTMLElement>('*')];
    return all.find(
      (el) => getComputedStyle(el).overflowY === 'auto' && el.scrollHeight > el.clientHeight,
    ) as HTMLElement;
  });
  return area.asElement();
}

for (const [name, width, height] of [
  ['wide menu', 1280, 800],
  ['phone menu', 320, 568],
] as const) {
  test(`a shadow at the edge of the ${name} shows that more rows follow`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const nav = await openMenu(page, 'urunler-acik');
    await expect(nav.getByRole('link', { name: 'Görüntülü görüşme' })).toBeAttached();
    if (width === 1280) {
      await expect(page.locator('.shell-sb')).toHaveAttribute('data-wide', 'ready');
    }
    await settle(page);
    const area = await scrollArea(page);
    const box = await area.boundingBox();
    const header = await page.locator('.shell-sb-top').boundingBox();
    if (!box || !header) throw new Error('The menu has no box.');
    const top = Math.ceil(Math.max(box.y, header.y + header.height)) + 1;
    // Two small samples in the side padding, where no row is drawn.
    const sample = async (edge: 'top' | 'bottom') => {
      const y = edge === 'top' ? top : Math.floor(box.y + box.height) - 4;
      const clip = { x: box.x + box.width - 8, y, width: 6, height: 3 };
      return (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
    };
    const scrollTo = (part: number) =>
      area.evaluate(
        (el, at) => el.scrollTo(0, Math.ceil((el.scrollHeight - el.clientHeight) * at)),
        part,
      );
    const plain = await sample('top');
    expect(await sample('bottom'), 'start, bottom edge').not.toBe(plain);
    await scrollTo(0.5);
    await expect.poll(() => sample('top'), 'middle, top edge').not.toBe(plain);
    expect(await sample('bottom'), 'middle, bottom edge').not.toBe(plain);
    await scrollTo(1);
    await expect.poll(() => sample('bottom'), 'end, bottom edge').toBe(plain);
    expect(await sample('top'), 'end, top edge').not.toBe(plain);
  });
}

for (const [site, zoom] of [
  ['127.0.0.1', 1],
  ['ornek-musteri.atonota.net', 1],
  ['ornek-musteri.atonota.net', 2],
] as const) {
  test(`the header of the phone menu stays clear of the rows: ${site}, text x${zoom}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const nav = await openMenu(page, 'urunler-acik');
    const calendar = nav.getByRole('link', { name: 'Takvim' });
    await expect(calendar).toBeAttached();
    const title = page.locator('.shell-sb-top .shell-ws-t b');
    await title.evaluate((el, text) => {
      el.textContent = text;
    }, site);
    // Text-only zoom: the browser makes the letters bigger, not the boxes.
    await title.evaluate((el, by) => {
      el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * by}px`;
    }, zoom);
    await page.locator('.shell-sec, .shell-item').evaluateAll((all, by) => {
      const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize) * by);
      all.forEach((el, i) => ((el as HTMLElement).style.fontSize = `${sizes[i]}px`));
    }, zoom);
    const rows = await page.locator('.shell-sec, .shell-item').evaluateAll((all) =>
      all.map((el) => {
        const { fontSize, lineHeight } = getComputedStyle(el);
        return parseFloat(lineHeight) / parseFloat(fontSize);
      }),
    );
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(1.2);
    // The lines of the name do not run into each other.
    const line = await title.evaluate((el) => {
      const { fontSize, lineHeight } = getComputedStyle(el);
      return parseFloat(lineHeight) / parseFloat(fontSize);
    });
    expect(line).toBeGreaterThanOrEqual(1.2);
    await settle(page);
    const rect = async (selector: string) => {
      const box = await page.locator(selector).boundingBox();
      if (!box) throw new Error(`No box: ${selector}`);
      return { ...box, right: box.x + box.width, bottom: box.y + box.height };
    };
    // The name stays inside the header and does not touch the close button.
    const name = await rect('.shell-sb-top .shell-ws-t b');
    const header = await rect('.shell-sb-top');
    const close = await rect('[data-drawer-close]');
    expect(name.right).toBeLessThanOrEqual(close.x);
    expect(name.bottom).toBeLessThanOrEqual(header.bottom);
    expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    // The rows start below the header and the close button. They are cut there when they scroll.
    const area = await scrollArea(page);
    const box = await area.boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(Math.max(header.bottom, close.bottom));
    // A focused row scrolls into view below the header.
    await area.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await calendar.focus();
    await page.keyboard.press('Shift+Tab');
    const mail = nav.getByRole('link', { name: 'Posta' });
    await expect(mail).toBeFocused();
    expect((await mail.boundingBox())?.y).toBeGreaterThanOrEqual(header.bottom);
  });
}

const homeList = (page: Page) =>
  page.getByRole('main').getByRole('list', { name: 'Açabileceğiniz bölümler' });

test('the home page lists the open products from the same request', async ({ page }) => {
  let calls = 0;
  page.on('request', (request) => {
    if (request.url().includes('app_modules.call')) calls += 1;
  });
  await page.addInitScript(() => sessionStorage.setItem('atonota.mock-senaryo', 'urunler-acik'));
  await page.goto('/');
  for (const [name, path] of PRODUCTS) {
    await expect(homeList(page).getByRole('link', { name, exact: true })).toHaveAttribute(
      'href',
      path,
    );
  }
  // WebKit does not report requests that the service worker answers.
  expect(calls).toBeLessThanOrEqual(1);
});

for (const scenario of ['urunler-kapali', 'yok']) {
  test(`the home page shows no product and no error: ${scenario}`, async ({ page }) => {
    await page.addInitScript(
      (name) => sessionStorage.setItem('atonota.mock-senaryo', name),
      scenario,
    );
    await page.goto('/');
    await expect(homeList(page).getByRole('link', { name: 'Genel ayarlar' })).toBeVisible();
    await page.waitForTimeout(700);
    await expect(homeList(page).getByRole('link', { name: 'Posta' })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  });
}

test('a failed product list shows a message and the retry brings the products', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('atonota.mock-senaryo', 'urunler-hata'));
  await page.goto('/');
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('Ofis araçları yüklenemedi.');
  const retry = alert.getByRole('button', { name: 'Yeniden dene' });
  expect((await retry.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await retry.press('Enter');
  await expect(homeList(page).getByRole('link', { name: 'Posta' })).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
});

test('products that come 2 seconds late do not move the administration group', async ({ page }) => {
  const nav = await openMenu(page, 'urunler-gec');
  const settings = nav.getByRole('link', { name: 'Genel ayarlar' });
  await expect(settings).toBeVisible();
  await settle(page);
  const products = nav.getByRole('list', { name: 'Ofis araçları' });
  await expect(products).toHaveCount(0);
  const before = await settings.boundingBox();
  await expect(products).toHaveCount(1);
  expect((await settings.boundingBox())?.y).toBe(before?.y);
});

test('a product link asks before it drops an unsaved record change', async ({ page }) => {
  await page.route('**/mail', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>mail</title>' }),
  );
  await page.addInitScript(() => sessionStorage.setItem('atonota.mock-senaryo', 'urunler-acik'));
  await page.goto(`/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`);
  const title = page.getByRole('main').getByRole('textbox', { name: /Örnek başlık/ });
  await expect(title).toHaveValue('Örnek veri 3', { timeout: 20_000 });
  await title.fill('Yarım kalan değişiklik');
  const openMail = async () => {
    const menu = page.getByRole('button', { name: 'Menüyü aç' });
    if (await menu.isVisible()) await menu.click();
    const nav = page.getByRole('navigation', { name: 'Ana gezinme' });
    await nav.getByRole('link', { name: 'Posta' }).click({ noWaitAfter: true });
  };
  // The click waits for the answer, so the answer is given in the listener.
  const questions: string[] = [];
  page.on('dialog', (dialog) => {
    questions.push(dialog.type());
    void dialog.dismiss();
  });
  await openMail();
  await expect.poll(() => questions).toEqual(['beforeunload']);
  await expect(title).toHaveValue('Yarım kalan değişiklik');
  expect(new URL(page.url()).pathname).toContain('ORNEK-0003');
});
