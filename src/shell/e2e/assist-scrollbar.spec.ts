import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * AJA-4341: a scrollbar that takes space makes the shell narrower than the screen.
 * The panel mode must follow the shell width. At a 1304 px screen with a 15 px scrollbar
 * the docked panel left 585 px for the page.
 * The default test browser hides scrollbars. This file starts Chromium with classic scrollbars.
 * Launch options force a new worker, so the tests live in their own file.
 */
const READABLE = 600;
/** Open sidebar (288 px) + panel (416 px) + readable column (600 px). */
const DOCK_FROM = 1304;

test.skip(({ browserName }) => browserName !== 'chromium', 'Ayar yalnız Chromium içindir');
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar'],
  },
});

async function settle(page: Page) {
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

const mainWidth = async (page: Page) => (await page.locator('#main').boundingBox())?.width ?? 0;

const open = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/');
  // The page always scrolls, so the scrollbar is always there.
  await page.addStyleTag({ content: 'html { overflow-y: scroll; }' });
  const bar = await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
  expect(bar, 'kaydırma çubuğu yer kaplamalı').toBeGreaterThan(0);
  await settle(page);
  const closed = await mainWidth(page);
  await page.getByRole('button', { name: 'Asistan', exact: true }).click();
  await expect(page.locator('#shell-assist')).toBeVisible();
  await settle(page);
  return { bar, closed };
};

test.describe('kaydırma çubuğu yer kaplarken asistan paneli (AJA-4341)', () => {
  test('1304 px ekranda panel sayfanın üstüne açılır', async ({ page }) => {
    const { closed } = await open(page, DOCK_FROM);
    await expect(page.getByRole('dialog', { name: 'Asistan' })).toBeVisible();
    await expect(page.locator('#main')).toHaveAttribute('inert', '');
    expect(await mainWidth(page)).toBeGreaterThanOrEqual(closed - 1);
  });

  test('kabuk 1304 px olunca panel yan sütun olur, sayfaya 600 px kalır', async ({ page }) => {
    // Find the scrollbar width first. Then make the screen wider by that much.
    const { bar } = await open(page, DOCK_FROM);
    await page.setViewportSize({ width: DOCK_FROM + bar, height: 800 });
    await expect(page.getByRole('complementary', { name: 'Asistan' })).toBeVisible();
    await settle(page);
    expect(await mainWidth(page)).toBeGreaterThanOrEqual(READABLE - 1);
    await expect(page.locator('#main')).not.toHaveAttribute('inert', '');
  });
});
