// CW-P40: the support access band, the open session indicator and the end button in the browser.
// The e2e build turns `VITE_SUPPORT_ACCESS` on. The mock server stands in for Press
// (`src/mocks/press-support.ts`). The `destek-istegi` scenario opens one pending request.
// The share uses the memory channel (`window.__cwScreenShare`). No live system is contacted.
import AxeBuilder from '@axe-core/playwright';

import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

test.describe.configure({ timeout: 90_000 });

/** The first load builds the shell chunk. On a busy machine it takes longer than 5 seconds. */
const FIRST_LOAD = { timeout: 30_000 };
const BAND = 'Destek erişimi isteği';
const INDICATOR = 'Açık destek oturumu';

async function withScenario(page: Page, scenario: string) {
  await page.addInitScript(
    (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
    scenario,
  );
}

/** The support calls other than the list read, oldest first. */
async function supportCalls(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch('/__mock/destek/kayit');
    const calls = (await response.json()) as { method: string; name?: string }[];
    return calls.filter((call) => call.method !== 'list_open_requests');
  });
}

/** The memory share hook of the e2e build (CW-P41). */
interface ShareHook {
  session: { status(): string };
  channels: { closed: boolean }[];
}

const shareState = (page: Page) =>
  page.evaluate(() => {
    const hook = (window as unknown as { __cwScreenShare?: ShareHook }).__cwScreenShare;
    return {
      status: hook?.session.status() ?? 'none',
      channels: hook?.channels.length ?? 0,
      closed: hook?.channels.at(-1)?.closed ?? null,
    };
  });

async function openBand(page: Page, scenario = 'destek-istegi') {
  await withScenario(page, scenario);
  await page.goto('/');
  const band = page.getByRole('region', { name: BAND });
  await expect(band).toBeVisible(FIRST_LOAD);
  return band;
}

test('CW-P40-A: destek isteği gelince bant görünür, onaydan önce paylaşım isteği gitmez', async ({
  page,
}) => {
  const band = await openBand(page);
  await expect(band).toContainText('Örnek Kişi destek ekibinden erişim istiyor.');
  await expect(band).toContainText('Sitenizi görüntüleme');
  await expect(band).toContainText('Fatura ekranındaki hatayı incelemek');
  await expect(band).toContainText('3 saat');
  const approve = band.getByRole('button', { name: 'Onayla' });
  const decline = band.getByRole('button', { name: 'Reddet' });
  const [a, d] = [await approve.boundingBox(), await decline.boundingBox()];
  expect(Math.abs((a?.width ?? 0) - (d?.width ?? -1))).toBeLessThanOrEqual(1);
  expect(Math.abs((a?.height ?? 0) - (d?.height ?? -1))).toBeLessThanOrEqual(1);
  expect(await approve.getAttribute('class')).toBe(await decline.getAttribute('class'));
  // Nothing is shared before the user approves.
  expect(await supportCalls(page)).toEqual([]);
  expect(await shareState(page)).toMatchObject({ status: 'idle', channels: 0 });
  // The band is not a trap: Tab leaves it for the page.
  await decline.focus();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.support-access'))).toBe(
    false,
  );
  const results = await new AxeBuilder({ page }).include('.support-access').analyze();
  expect(results.violations).toEqual([]);
});

test('CW-P40-A: operatörün adı yoksa genel bir ad görünür', async ({ page }) => {
  const band = await openBand(page, 'destek-istegi-adsiz');
  await expect(band).toContainText('Bir destek görevlisi destek ekibinden erişim istiyor.');
});

test('CW-P40-B: Oturumu bitir düğmesi revoke_access ister ve göstergeyi kapatır', async ({
  page,
}) => {
  const band = await openBand(page);
  await band.getByRole('button', { name: 'Onayla' }).click();
  const indicator = page.getByRole('region', { name: INDICATOR });
  await expect(indicator).toContainText('Destek oturumu açık: Örnek Kişi.');
  await expect(indicator.getByTestId('support-remaining')).toHaveText(
    /^Kalan süre: [23] sa \d+ dk$/,
  );
  await expect(page.getByRole('region', { name: BAND })).toHaveCount(0);
  await expect.poll(() => shareState(page)).toMatchObject({ status: 'approved', channels: 1 });
  // The share's own band stays hidden. The page has one end button.
  await expect(page.getByRole('region', { name: 'Destek oturumu', exact: true })).toHaveCount(0);
  await indicator.getByRole('button', { name: 'Oturumu bitir' }).click();
  await expect(indicator).toHaveCount(0);
  expect(await supportCalls(page)).toEqual([
    { method: 'approve_access', name: 'SUP-0001', allowed_for: '3' },
    { method: 'revoke_access', name: 'SUP-0001' },
  ]);
  expect(await shareState(page)).toMatchObject({ status: 'ended', closed: true });
});

test('CW-P40: bağlantı koparsa paylaşım hemen durur', async ({ page, context }) => {
  const band = await openBand(page);
  await band.getByRole('button', { name: 'Onayla' }).click();
  const indicator = page.getByRole('region', { name: INDICATOR });
  await expect.poll(() => shareState(page)).toMatchObject({ status: 'approved' });
  await context.setOffline(true);
  await expect.poll(() => shareState(page)).toMatchObject({ status: 'ended', closed: true });
  await expect(indicator).toContainText('Bağlantı koptu. Paylaşım durdu.');
  await expect(indicator.getByRole('button', { name: 'Oturumu bitir' })).toBeVisible();
  await context.setOffline(false);
});

test('CW-P40-C: 320 px genişlikte bant içeriği örtmez, düğmeler kesilmez', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const band = await openBand(page);
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const layout = await page.evaluate(() => {
    const frame = (document.querySelector('.support-access') as Element).getBoundingClientRect();
    const shell = (document.querySelector('.shell') as Element).getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.support-access button')].map((button) => {
      const rect = button.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        // The label must fit inside the button. The hit area pseudo-element is not the label.
        clipped: [...button.querySelectorAll('span')].some((label) => {
          const box = label.getBoundingClientRect();
          return (
            box.left < rect.left - 1 || box.right > rect.right + 1 || box.bottom > rect.bottom + 1
          );
        }),
      };
    });
    const sizes = [
      ...document.querySelectorAll(
        '.support-access p, .support-access dt, .support-access dd, .support-access button',
      ),
    ].map((node) => Number.parseFloat(getComputedStyle(node).fontSize));
    return {
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      frameBottom: frame.bottom,
      shellTop: shell.top,
      buttons,
      minFont: Math.min(...sizes),
      font: getComputedStyle(document.querySelector('.support-access') as Element).fontFamily,
    };
  });
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  // The shell starts below the band: the band covers nothing.
  expect(layout.shellTop).toBeGreaterThanOrEqual(layout.frameBottom - 1);
  expect(layout.buttons).toHaveLength(2);
  for (const button of layout.buttons) {
    expect(button.left).toBeGreaterThanOrEqual(0);
    expect(button.right).toBeLessThanOrEqual(layout.viewport);
    expect(button.clipped).toBe(false);
  }
  expect(layout.minFont).toBeGreaterThanOrEqual(14);
  expect(layout.font.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
  await expect(band.getByRole('button', { name: 'Onayla' })).toBeInViewport();
});

test('CW-P40: hareket azaltılınca bant hareketsiz açılır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openBand(page);
  const animation = await page
    .locator('.support-access')
    .evaluate((node) => getComputedStyle(node).animationName);
  expect(animation).toBe('none');
});
