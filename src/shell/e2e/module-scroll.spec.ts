// Every module page scrolls to its last control.
// Only real input moves the page here: the mouse wheel and the keyboard. Playwright's `click` and
// `scrollIntoView` also move an `overflow: hidden` box by script, so they hide a page that a person
// cannot scroll.
import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { moduleRegistrations } from '../../modules/registry';

const WIDE = { width: 1280, height: 800 };

const isCompact = (page: Page) => {
  const size = page.viewportSize();
  return !!size && (size.width <= 767 || size.height <= 499);
};

/** The place of a visible element on the screen. */
async function boxOf(item: Locator) {
  const box = await item.boundingBox();
  if (!box) throw new Error('The element has no box on the screen.');
  return box;
}

const SCENARIOS: Readonly<Record<string, string>> = {
  '/customers': 'rol-reseller-admin',
  '/operator': 'rol-operator',
};

async function open(page: Page, path: string) {
  // Only a reseller account may open the customers page, and only an operator the operator page.
  const scenario = SCENARIOS[path];
  if (scenario)
    await page.addInitScript(
      (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
      scenario,
    );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await expect(page.locator('#main h1').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/** Some sample pages are short. A gap above the content makes each page longer than the window. */
async function makeLong(page: Page) {
  await page.addStyleTag({
    content: '#main :is(.module-page, .rv-root) { padding-block-start: 100vh !important; }',
  });
}

/** Opens an application of the "Identity" page. Its details and buttons do not fit in the window. */
async function openApplication(page: Page) {
  await open(page, '/identity');
  await page.getByRole('button', { name: /örnek mağaza/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('ayse@example.test')).toBeAttached();
  await page.waitForLoadState('networkidle');
}

/** Where the lowest text or control of the page is, and whether a person can see and press it. */
async function lastItem(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main') as HTMLElement;
    const all = Array.from(
      main.querySelectorAll<HTMLElement>('p, dd, li, button, a[href], input, [role="combobox"]'),
    ).filter((item) => item.getClientRects().length > 0 && item.checkVisibility());
    const last = all.reduce((low, item) =>
      item.getBoundingClientRect().bottom >= low.getBoundingClientRect().bottom ? item : low,
    );
    const box = last.getBoundingClientRect();
    const area = main.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return {
      name: last.textContent || last.getAttribute('aria-label') || last.id,
      reachable:
        box.top >= Math.max(0, area.top) &&
        box.bottom <= Math.min(window.innerHeight, area.bottom) + 1 &&
        !!hit &&
        // An antd control draws its value over the input, so a shared parent also counts.
        (last.contains(hit) || !!last.parentElement?.contains(hit)),
    };
  });
}

/** Boxes between the page content and the document that a person can scroll up and down. */
async function verticalScrollers(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    let box = document.querySelector('#main h1')?.parentElement ?? null;
    for (; box && box !== document.body; box = box.parentElement)
      if (
        /auto|scroll/.test(getComputedStyle(box).overflowY) &&
        box.scrollHeight > box.clientHeight + 1
      )
        found.push(box.className || box.tagName);
    return found;
  });
}

/**
 * Horizontal overflow of the document, and content that leaves the page's box. A wide table inside its
 * own scroll box does not count. Boxes are measured, because `scrollWidth` also counts the invisible
 * touch layer of a button.
 */
async function sidewaysOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const main = document.querySelector('main') as HTMLElement;
    const edge = main.getBoundingClientRect().right;
    const wide = Array.from(main.querySelectorAll('*')).filter((item) => {
      const box = item.getBoundingClientRect();
      if (box.width === 0 || box.right <= edge + 0.5) return false;
      for (let up = item.parentElement; up && up !== main; up = up.parentElement)
        if (up.matches('[data-scroll-x], .module-scroll')) return false;
      return true;
    });
    return {
      page: root.scrollWidth - root.clientWidth,
      wide: wide.map((item) => item.outerHTML.slice(0, 120)),
    };
  });
}

async function wheelToEnd(page: Page) {
  const main = await boxOf(page.locator('#main'));
  const height = page.viewportSize()?.height ?? 0;
  await page.mouse.move(main.x + main.width / 2, Math.max(main.y, 0) + height / 2);
  await page.mouse.wheel(0, 20_000);
}

test.describe('geniş yerleşimde modül sayfası kayar', () => {
  test.beforeEach(async ({ page }, info) => {
    // The test sets its own window size, so one desktop project for each engine is enough.
    test.skip(!info.project.name.endsWith('-desktop'), 'yalnız masaüstü projeleri');
    await page.setViewportSize(WIDE);
  });

  for (const { path } of moduleRegistrations) {
    test(`fare tekerleği ${path} sayfasının sonuna ulaşır`, async ({ page }) => {
      await open(page, path);
      await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'wide');
      await makeLong(page);
      expect(await lastItem(page)).toMatchObject({ reachable: false });
      await expect(async () => {
        await wheelToEnd(page);
        expect(await lastItem(page)).toMatchObject({ reachable: true });
      }).toPass({ timeout: 5_000 });
      expect(await verticalScrollers(page)).toHaveLength(1);
      expect(await sidewaysOverflow(page)).toEqual({ page: 0, wide: [] });
    });
  }

  test('Kimlik uygulamasının son düğmesine tekerlekle ulaşılır', async ({ page }) => {
    await openApplication(page);
    await expect(async () => {
      await wheelToEnd(page);
      expect(await lastItem(page)).toMatchObject({ reachable: true });
    }).toPass({ timeout: 5_000 });
  });

  test('klavye Kimlik sayfasını kaydırır', async ({ page }) => {
    await openApplication(page);
    const title = page.getByRole('heading', { level: 1, name: 'Kimlik' });
    const box = await boxOf(title);
    // The press puts the keyboard into the page. The title is on screen, so nothing scrolls here.
    await page.mouse.click(box.x + 2, box.y + box.height / 2);
    await expect(async () => {
      // The sample data note makes the document a little taller, so a second press moves the document.
      // Each press waits for the smooth scroll of the browser.
      await page.keyboard.press('End');
      await expect.poll(() => lastItem(page), { timeout: 800 }).toMatchObject({ reachable: true });
    }).toPass({ timeout: 8_000 });
    await expect(title).not.toBeInViewport();
    await expect(async () => {
      await page.keyboard.press('Home');
      await expect(title).toBeInViewport({ ratio: 1, timeout: 800 });
    }).toPass({ timeout: 8_000 });
  });

  test('uyarı satırı yerinde kalır; yeni sayfa baştan açılır', async ({ page, context }) => {
    await open(page, '/identity');
    // A page that was opened before draws at once, without a loading state that resets the scroll.
    const menu = page.locator('.shell-sb');
    await menu.getByRole('link', { name: 'Hesap', exact: true }).click();
    await expect(page.locator('#main h1')).toHaveText('Hesap');
    await menu.getByRole('link', { name: 'Kimlik', exact: true }).click();
    await expect(page.locator('#main h1')).toHaveText('Kimlik');
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await makeLong(page);
    const notice = page.locator('#main > [role="status"], #main > [role="alert"]').first();
    await expect(notice).toBeVisible();
    await expect(async () => {
      await wheelToEnd(page);
      expect(await lastItem(page)).toMatchObject({ reachable: true });
    }).toPass({ timeout: 5_000 });
    await expect(notice).toBeInViewport({ ratio: 1 });
    await context.setOffline(false);
    await menu.getByRole('link', { name: 'Hesap', exact: true }).click();
    await expect(page.locator('#main h1')).toHaveText('Hesap');
    // The gap above the content is still there, so the top edge of the page is measured.
    const top = await page.locator('#main .module-page').evaluate((item) => {
      const notices = Array.from(document.querySelectorAll('#main > .shell-hd-err'));
      const main = document.querySelector('main') as HTMLElement;
      const start =
        notices.at(-1)?.getBoundingClientRect().bottom ?? main.getBoundingClientRect().top;
      return item.getBoundingClientRect().top - start;
    });
    expect(Math.abs(top)).toBeLessThanOrEqual(1);
  });
});

test.describe('dar yerleşimde belge kayar', () => {
  // Playwright has no mouse wheel for mobile WebKit, so the iPhone 13 project is left out.
  test.skip(({ isMobile }) => isMobile, 'mobil WebKit fare tekerleğini desteklemez');

  for (const path of ['/identity', '/settings'])
    test(`${path} sayfasında iç içe kaydırma yoktur`, async ({ page }) => {
      test.skip(!isCompact(page), 'yalnız dar yerleşim');
      await open(page, path);
      await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'compact');
      await wheelToEnd(page);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await verticalScrollers(page)).toEqual([]);
      expect(await sidewaysOverflow(page)).toEqual({ page: 0, wide: [] });
    });
});
