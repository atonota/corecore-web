// The first Tab stop jumps over the menu to the page content (WCAG 2.4.1).
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { isBottomBarOnly, splitShadows, tokenColor } from '../../../tests/setup/odak-gostergesi';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const RECORD = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;
const SIZES = [
  { width: 320, height: 568, layout: 'compact' },
  { width: 1280, height: 800, layout: 'wide' },
] as const;

const skipLink = (page: Page) => page.getByRole('link', { name: 'İçeriğe geç' });

/** Tab stops before focus reaches a control inside the content. */
async function tabsToContent(page: Page): Promise<number> {
  for (let count = 1; count <= 400; count += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const main = document.getElementById('main');
      return document.activeElement !== main && !!main?.contains(document.activeElement);
    });
    if (inside) return count;
  }
  throw new Error('Odak içeriğe ulaşmadı.');
}

/** Screen rows of the content that are filled with `CanvasText` (black here) almost from edge to edge. */
async function solidRows(page: Page): Promise<number[]> {
  const image = (await page.screenshot({ scale: 'css' })).toString('base64');
  return page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = `data:image/png;base64,${data}`;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext('2d');
    const main = document.getElementById('main')?.getBoundingClientRect();
    if (!context || !main) return [];
    context.drawImage(picture, 0, 0);
    // The help tab may cover the end of the row.
    const width = Math.floor(main.width * 0.7);
    const rows: number[] = [];
    for (let y = 0; y < picture.height; y += 1) {
      const pixels = context.getImageData(Math.ceil(main.left), y, width, 1).data;
      let dark = 0;
      for (let i = 0; i < pixels.length; i += 4) if ((pixels[i] ?? 255) < 40) dark += 1;
      if (dark >= width * 0.95) rows.push(y);
    }
    return rows;
  }, image);
}

async function openRecord(page: Page) {
  await page.goto(RECORD);
  await expect(page.getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue('Örnek veri 3');
}

test.describe('içeriğe geç bağlantısı', () => {
  test.beforeEach(({ page }) => {
    test.skip(page.viewportSize()?.width !== 320, 'boyutu test kendisi değiştirir');
  });

  for (const { layout, ...size } of SIZES) {
    test(`${size.width} px: ilk Tab durağıdır ve odağı içeriğe taşır`, async ({ page }, info) => {
      await page.setViewportSize(size);
      await openRecord(page);
      await expect(page.locator('.shell')).toHaveAttribute('data-layout', layout);
      const link = skipLink(page);
      // Without focus the link is off the screen and takes no space.
      await expect(link).not.toBeInViewport();
      const place = () =>
        page.locator('#main').evaluate((el) => {
          const top = el.getBoundingClientRect().top;
          const title = el.querySelector('h1')?.getBoundingClientRect().top ?? NaN;
          return { top, gap: title - top };
        });
      const before = await place();
      const address = page.url();
      const entries = await page.evaluate(() => window.history.length);

      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport({ ratio: 1 });
      expect(await place()).toEqual(before);

      await page.keyboard.press('Enter');
      await expect(page.locator('#main')).toBeFocused();
      await expect(link).not.toBeInViewport();
      // The browser may scroll the content to the top. Its indicator moves nothing inside it.
      expect((await place()).gap).toBe(before.gap);
      expect(page.url()).toBe(address);
      expect(await page.evaluate(() => window.history.length)).toBe(entries);

      expect(await tabsToContent(page)).toBe(1);
      // The next stop is the first control of the content. WebKit skips links, buttons and radios with Tab.
      if (info.project.name.startsWith('chromium')) {
        const first = await page.evaluate(() => {
          const controls = [
            ...document.querySelectorAll<HTMLElement>(
              '#main :is(a[href], button, input, textarea, [tabindex])',
            ),
          ].filter(
            (el) =>
              el.tabIndex >= 0 &&
              !el.matches(':disabled') &&
              el.checkVisibility({ visibilityProperty: true }),
          );
          return controls.indexOf(document.activeElement as HTMLElement);
        });
        expect(first).toBe(0);
      }
      // The content is a focus target only while it holds the focus.
      await expect(page.locator('#main')).not.toHaveAttribute('tabindex');
    });

    test(`${size.width} px: bağlantı menüyü atlatır`, async ({ page }, info) => {
      await page.setViewportSize(size);
      await openRecord(page);
      const all = await tabsToContent(page);
      await openRecord(page);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      const skipped = 1 + (await tabsToContent(page));
      info.annotations.push({ type: 'tab', description: `${all} -> ${skipped}` });
      expect(skipped).toBe(2);
      // The phone shell has no menu before the content. WebKit skips its buttons with Tab.
      if (layout === 'compact' && info.project.name.startsWith('webkit')) return;
      expect(all).toBeGreaterThan(skipped);
    });

    test(`${size.width} px: ölçü, kontrast ve tek odak göstergesi`, async ({ page }) => {
      await page.setViewportSize(size);
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await openRecord(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const color = await tokenColor(page, '--focus-indicator-color');
        await page.keyboard.press('Tab');
        const link = skipLink(page);
        const look = await link.evaluate((el) => {
          const style = getComputedStyle(el);
          const probe = document.createElement('span');
          probe.style.cssText = 'position:absolute;height:var(--hit-target)';
          document.body.append(probe);
          const target = probe.getBoundingClientRect().height;
          probe.remove();
          return {
            tall: el.getBoundingClientRect().height >= target,
            size: parseFloat(style.fontSize),
            outline: style.outlineStyle,
            shadow: style.boxShadow,
            radius: style.borderEndEndRadius,
          };
        });
        expect(look).toMatchObject({ tall: true, outline: 'none', radius: '0px' });
        expect(look.size).toBeGreaterThanOrEqual(14);
        expect(splitShadows(look.shadow).filter((s) => isBottomBarOnly(s, color))).toHaveLength(1);
        const axe = await new AxeBuilder({ page }).include('.shell-skip').analyze();
        expect(axe.violations).toEqual([]);

        await page.keyboard.press('Enter');
        const main = await page.locator('#main').evaluate((el) => {
          const mark = getComputedStyle(el, '::before');
          return {
            outline: getComputedStyle(el).outlineStyle,
            shadow: getComputedStyle(el).boxShadow,
            mark: mark.backgroundColor,
            height: parseFloat(mark.height),
          };
        });
        expect(main).toEqual({ outline: 'none', shadow: 'none', mark: color, height: 2 });
      }
    });
  }

  for (const { layout, ...size } of SIZES) {
    test(`${size.width} px: yüksek kontrastta CanvasText çizgisi ekranda görünür`, async ({
      page,
    }, info) => {
      test.skip(!info.project.name.startsWith('chromium'), 'yüksek kontrast benzetimi Chromium');
      await page.setViewportSize(size);
      await page.emulateMedia({ forcedColors: 'active' });
      await openRecord(page);
      await expect(page.locator('.shell')).toHaveAttribute('data-layout', layout);
      // The page is scrolled down, so the top edge of the content is behind the phone identity strip.
      if (layout === 'compact') await page.evaluate(() => window.scrollTo(0, 400));
      await skipLink(page).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const outline = await skipLink(page).evaluate((el) => getComputedStyle(el).outline);
      expect(outline).toMatch(/^(?=.*\b2px\b)(?=.*\bsolid\b)/);
      await page.keyboard.press('Enter');
      await expect(page.locator('#main')).toBeFocused();
      expect(await page.locator('#main').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe(
        'none',
      );
      const lines = await solidRows(page);
      const strip = await page
        .locator('.shell-identity')
        .evaluate((el) => el.getBoundingClientRect().bottom);
      // At least two rows of the line, right below the identity strip.
      expect(lines.filter((y) => y >= strip - 1 && y <= strip + 6).length).toBeGreaterThanOrEqual(
        2,
      );
    });
  }

  test('ekranın üst boşluğu büyükken de gizli bağlantının hiçbir parçası görünmez', async ({
    page,
  }) => {
    await openRecord(page);
    const link = page.locator('.shell-skip');
    // Stands in for a deep notch. The browser gives no way to set `env(safe-area-inset-top)`.
    await link.evaluate((el) => el.style.setProperty('--shell-skip-top', '120px'));
    const box = () => link.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
    expect((await box()).bottom).toBeLessThanOrEqual(0);
    await link.focus();
    expect((await box()).top).toBe(120);
  });

  test('kaydedilmemiş değişiklik varken uyarı açmaz ve yazılanı korur', async ({ page }) => {
    await openRecord(page);
    const title = page.getByRole('textbox', { name: /Örnek başlık/ });
    await title.fill('Yeni başlık');
    await expect(page.getByText('1 kaydedilmemiş değişiklik')).toBeVisible();
    await skipLink(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    await expect(page.locator('[data-leave-question]')).toHaveCount(0);
    await expect(title).toHaveValue('Yeni başlık');
    expect(new URL(page.url()).hash).toBe('');
  });

  test('menü açıkken bağlantı yoktur; menü kapanınca geri gelir', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
    await expect(page.locator('.shell-skip')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.shell-skip')).toHaveCount(1);
  });

  test('büyütülmüş metinde ekrana sığar', async ({ page }) => {
    await openRecord(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await page.keyboard.press('Tab');
    await expect(skipLink(page)).toBeInViewport({ ratio: 1 });
  });
});
