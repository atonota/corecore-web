// CW-P37: operator mode and the read-only Customer 360 page in the browser.
// The e2e build turns the live operator setting on. The mock server stands in for the Press
// operator endpoints (`src/mocks/press-ops.ts`). The real Press server is never reached.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

const OPS = 'press_tr.api.ops.';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function useScenario(page: Page, scenario: string) {
  await page.addInitScript(
    (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
    scenario,
  );
}

/** Records every request the page sends to a Press operator endpoint. */
function watchOperatorCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(OPS)) calls.push(request.url());
  });
  return calls;
}

async function settle(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
}

async function expectReadable(page: Page, root = '.module-page') {
  await settle(page);
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  const sizes = await page.locator(root).evaluate((element) =>
    Array.from(element.querySelectorAll('p, h1, h2, dt, dd, th, td, a, button, label, li span'))
      .filter((child) => child.getBoundingClientRect().width > 0)
      .map((child) => Number.parseFloat(getComputedStyle(child).fontSize)),
  );
  expect(sizes.length).toBeGreaterThan(0);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  const font = await page.locator(root).evaluate((element) => getComputedStyle(element).fontFamily);
  expect(font.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
}

async function openCustomer(page: Page) {
  await page.goto('/operator');
  await page.getByRole('searchbox', { name: 'Takım adı' }).fill('örnek');
  await page.getByRole('search').getByRole('button', { name: 'Ara', exact: true }).click();
  const results = page.getByRole('list', { name: 'Arama sonuçları' });
  const hit = results.getByRole('link', { name: /Örnek Yazılım A\.Ş\./ });
  await expect(hit).toContainText('2 site');
  await hit.evaluate((link) => link.scrollIntoView({ block: 'center' }));
  await hit.focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Müşteri 360' });
  await expect(heading).toBeInViewport();
  await expect
    .poll(() =>
      heading.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return el.contains(
          document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
        );
      }),
    )
    .toBe(true);
  return page.getByRole('region', { name: 'Müşteri 360' });
}

test('CW-P37-A: operatör rolü olmayan kişi /operator sayfasını açamaz, operatör ucuna istek gitmez', async ({
  page,
}) => {
  const calls = watchOperatorCalls(page);
  await page.goto('/operator');
  await expect(page.getByText(/Bu sayfayı açma yetkiniz yok/)).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('note', { name: 'Operatör kipi' })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test('CW-P37-B: operatör bir müşteri açar, beş bölüm görünür ve yazma düğmesi yoktur', async ({
  page,
}) => {
  await useScenario(page, 'rol-operator');
  const calls = watchOperatorCalls(page);
  const customer = await openCustomer(page);
  await expect(page.getByRole('navigation', { name: 'Alt menü' })).toHaveCount(0);
  // The strip names the mode on every operator page.
  await expect(page.getByRole('note', { name: 'Operatör kipi' })).toBeVisible();
  for (const name of ['Takım', 'Siteler', 'Abonelik ve modüller', 'Tahsilat', 'Destek kayıtları']) {
    await expect(customer.getByRole('region', { name, exact: true })).toBeVisible();
  }
  await expect(customer.getByRole('region', { name: 'Tahsilat' })).toContainText('Gecikmiş');
  // Only read actions exist: site rows or site detail buttons.
  const buttons = await customer
    .getByRole('button')
    .evaluateAll((items) => items.map((b) => b.getAttribute('aria-label') ?? b.textContent ?? ''));
  expect(buttons.every((name) => /^(site-|shop-|Ayrıntı: )/.test(name))).toBe(true);
  expect(calls.some((url) => url.includes(`${OPS}search_customers`))).toBe(true);
  expect(calls.some((url) => url.includes(`${OPS}customer_overview`))).toBe(true);
  await expectReadable(page);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('müşteri açılınca odak başlıkta, tarayıcıda geri gidince arama ve sonuç yerinde', async ({
  page,
}) => {
  await useScenario(page, 'rol-operator');
  const customer = await openCustomer(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Müşteri 360' })).toBeFocused();
  await expect(
    customer.getByRole('list', { name: 'Siteler' }).or(customer.getByRole('table')),
  ).toContainText('Çalışıyor');
  // Tab return: the role is checked again, the page stays mounted.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(customer.getByRole('region', { name: 'Takım', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox', { name: 'Takım adı' })).toHaveValue('örnek');
  const results = page.getByRole('list', { name: 'Arama sonuçları' });
  await expect(results.getByRole('link', { name: /Örnek Yazılım A\.Ş\./ })).toBeFocused();
});

test('operatör kipinde menüde kiracı sayfaları görünmez', async ({ page }) => {
  await useScenario(page, 'rol-operator');
  await page.goto('/%4Fperator?q=örnek');
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(page.getByRole('note', { name: 'Operatör kipi' })).toBeVisible();
  if (isCompact(page)) {
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
    await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
  }
  const menu = page.locator('.shell-sb');
  await expect(menu.getByRole('link', { name: 'Operatör' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Hesap' })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Bekleyenler' })).toHaveCount(0);
  if (!isCompact(page)) {
    await menu.getByRole('button', { name: 'Dar görünüme geç' }).click();
    await expect(menu).toHaveAttribute('data-variant', 'rail');
  }
  await expect(menu.getByRole('region', { name: 'Komut alanı' })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Komut alanı' })).toHaveCount(0);
});

test('CW-P37-C: 320 px genişlikte site satırına dokununca alttan %80 pencere açılır', async ({
  page,
}) => {
  test.skip(!isCompact(page), 'yalnız telefon görünümü');
  await useScenario(page, 'rol-operator');
  const customer = await openCustomer(page);
  const row = customer
    .getByRole('list', { name: 'Siteler' })
    .getByRole('button', { name: /site-a\.example\.test/ });
  if ((await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)) === true) {
    await row.tap();
  } else {
    await row.click();
  }
  const sheet = page.getByRole('dialog', { name: 'site-a.example.test sitesi' });
  await expect(sheet).toBeVisible();
  await settle(page);
  const ratio = await sheet.evaluate(
    (element) => element.getBoundingClientRect().height / window.innerHeight,
  );
  expect(ratio).toBeGreaterThan(0.78);
  expect(ratio).toBeLessThan(0.82);
  // WebKit may start the slide-in transition a frame late, so wait until the sheet rests at the bottom.
  await expect
    .poll(() =>
      sheet.evaluate((element) =>
        Math.abs(element.getBoundingClientRect().bottom - window.innerHeight),
      ),
    )
    .toBeLessThan(1);
  await expect(sheet).toContainText('crm, helpdesk');
  await expectReadable(page, '.atonota-sheet');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect(page.getByRole('note', { name: 'Operatör kipi' })).toBeInViewport();
});

test('hareket azaltıldığında site penceresi hareket etmeden açılır', async ({ page }) => {
  test.skip(!isCompact(page), 'yalnız telefon görünümü');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useScenario(page, 'rol-operator');
  await page.goto('/operator?customer=team-ornek-yazilim');
  await page.getByRole('list', { name: 'Siteler' }).getByRole('button').first().click();
  const sheet = page.locator('.atonota-sheet');
  await expect(sheet).toBeVisible();
  const duration = await sheet.evaluate((element) => getComputedStyle(element).animationDuration);
  expect(Number.parseFloat(duration)).toBe(0);
});

test('geniş ekranda siteler tablodur ve tablo kendi kutusunda kayar', async ({ page }) => {
  test.skip(isCompact(page), 'yalnız geniş görünüm');
  await useScenario(page, 'rol-operator');
  await page.goto('/operator?customer=team-ornek-yazilim');
  const table = page.getByRole('table', { name: 'Siteler' });
  await expect(table).toBeVisible();
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 2000);
  await expect(page.getByRole('heading', { name: 'Destek kayıtları' })).toBeInViewport();
  await table.getByRole('button', { name: 'Ayrıntı: site-a.example.test' }).click();
  await expect(page.getByRole('dialog', { name: 'site-a.example.test sitesi' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expectReadable(page);
});
