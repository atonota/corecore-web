import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * AJA-4341: on a tablet the assist panel must not squeeze the page.
 * The panel needs 416 px and the sidebar 288 px. At 768 px only 48 px stayed for the page.
 * Rule: the page keeps its width when the panel cannot fit beside a readable column.
 * Then the panel opens on top of the page as a dialog.
 */
const SHOTS = process.env['ASSIST_SHOT_DIR'];
const READABLE = 600;
/** Open sidebar (288 px) + panel (416 px) + readable column (600 px). */
const DOCK_FROM = 1304;

const SCREENS = [
  { name: 'ana sayfa', path: '/' },
  { name: 'yönetim', path: '/administration' },
  { name: 'kayıt formu', path: '/ornek/örnek-kayıt/ORNEK-0003' },
] as const;

const SIZES = [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1366, height: 800 },
] as const;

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

/** Lines of the page title. A title broken letter by letter has more lines than words. */
async function titleFits(page: Page) {
  const title = page.locator('#main h1').first();
  await expect(title).toBeVisible();
  return title.evaluate((el) => {
    const words = (el.textContent ?? '').trim().split(/\s+/).filter(Boolean).length;
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    return { words, lines, fits: el.scrollWidth <= el.clientWidth + 1 };
  });
}

test.describe('tablette asistan paneli içeriği ezmez (AJA-4341)', () => {
  for (const screen of SCREENS) {
    for (const size of SIZES) {
      test(`${screen.name}, ${size.width} px`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.goto(screen.path);
        await expect(page.locator('.shell')).toHaveAttribute('data-layout', 'wide');
        const trigger = page.getByRole('button', { name: 'Asistan', exact: true });
        await expect(trigger).toBeVisible();
        await settle(page);
        const closed = await mainWidth(page);

        await trigger.click();
        const panel = page.locator('#shell-assist');
        await expect(panel).toBeVisible();
        await expect(panel.getByRole('button', { name: 'Asistanı kapat' })).toBeFocused();
        await settle(page);

        // The page column keeps a readable width. It never gets narrower than it was or than 600 px.
        const open = await mainWidth(page);
        expect(open).toBeGreaterThanOrEqual(Math.min(closed, READABLE) - 1);
        const title = await titleFits(page);
        expect(title.fits).toBe(true);
        expect(title.lines).toBeLessThanOrEqual(title.words);

        // The panel stays fully on screen. The page does not scroll sideways.
        const box = await panel.boundingBox();
        expect(box).not.toBeNull();
        if (box) {
          expect(Math.round(box.x + box.width)).toBe(size.width);
          expect(box.x).toBeGreaterThanOrEqual(0);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        // Below the dock threshold the panel is a dialog over the page. The page keeps its width
        // and takes no input. Above it the panel is a column and the page stays usable.
        // The expected mode comes from the screen width, not from where the panel was drawn.
        if (size.width < DOCK_FROM) {
          await expect(page.getByRole('dialog', { name: 'Asistan' })).toBeVisible();
          await expect(page.locator('#main')).toHaveAttribute('inert', '');
          expect(open).toBeGreaterThanOrEqual(closed - 1);
        } else {
          await expect(page.getByRole('complementary', { name: 'Asistan' })).toBeVisible();
          await expect(page.locator('#main')).not.toHaveAttribute('inert', '');
        }

        if (size.width === 768) {
          const axe = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .analyze();
          expect(axe.violations).toEqual([]);
        }

        // Escape closes the panel. Focus goes back to the button that opened it.
        await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
        await expect(trigger).toBeFocused();
        await expect(page.locator('#main')).not.toHaveAttribute('inert', '');
        await settle(page);
        expect(await mainWidth(page)).toBeGreaterThanOrEqual(closed - 1);
      });
    }
  }

  test('kapatma düğmesi ve dokunma odağı korur, 768 px', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Asistan', exact: true });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const close = page.getByRole('button', { name: 'Asistanı kapat' });
    await expect(close).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#shell-assist')).toBeHidden();
    await expect(trigger).toBeFocused();
    // Pointer: open with a click, close with the close button.
    await trigger.click();
    await close.click();
    await expect(page.locator('#shell-assist')).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  // AJA-5235: the overlay panel slid in but vanished at once on close. Both directions move now.
  test('panel kapanırken de kayar; odak hemen döner, 768 px', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Asistan', exact: true });
    await trigger.click();
    const panel = page.locator('#shell-assist');
    await expect(panel.getByRole('button', { name: 'Asistanı kapat' })).toBeFocused();
    await settle(page);

    await page.keyboard.press('Escape');
    // Right after the key press the panel is still drawn and sliding out.
    const closing = await panel.evaluate((el) => {
      const style = getComputedStyle(el);
      const moving = el
        .getAnimations()
        .filter((a) => a instanceof CSSTransition && a.transitionProperty === 'translate');
      return {
        hidden: el.hasAttribute('hidden'),
        inert: el.hasAttribute('inert'),
        ariaHidden: el.getAttribute('aria-hidden'),
        moving: moving.length,
        duration: Number(moving[0]?.effect?.getComputedTiming().duration ?? 0),
        easing: style.transitionTimingFunction,
      };
    });
    expect(closing.hidden).toBe(false);
    expect(closing.inert).toBe(true);
    expect(closing.ariaHidden).toBe('true');
    expect(closing.moving).toBe(1);
    expect(closing.duration).toBeGreaterThan(0);
    expect(closing.easing).toContain('cubic-bezier(0.65, 0, 0.35, 1)');
    await expect(trigger).toBeFocused();
    await expect(page.locator('#main')).not.toHaveAttribute('inert', '');
    await expect(page.getByRole('dialog', { name: 'Asistan' })).toHaveCount(0);
    // When the motion ends the panel is hidden.
    await expect(panel).toBeHidden();
  });

  // AJA-5235 ProPR bulgusu: the panel is closed while it is still sliding in. The browser reverses
  // the motion, so the panel is off screen early. It must be hidden when that shorter motion ends,
  // not after the full closing time.
  test('açılış sürerken kapanan panel kayma bitince gizlenir, 768 px', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Asistan', exact: true });
    await expect(trigger).toBeVisible();
    await settle(page);
    const result = await trigger.evaluate(async (button) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const sliding = (el: Element) =>
        el
          .getAnimations()
          .filter(
            (a) =>
              a instanceof CSSTransition &&
              a.transitionProperty === 'translate' &&
              a.playState === 'running',
          );
      const panel = document.getElementById('shell-assist');
      if (!panel) return null;
      // Wait for the opening slide itself, not for a fixed number of frames. A slow CI browser
      // may start the slide late, so fixed frames can miss it (AJA-5235, WebKit in CI).
      const started = new Promise<void>((resolve) => {
        const onRun = (e: TransitionEvent) => {
          if (e.target !== panel || e.propertyName !== 'translate') return;
          panel.removeEventListener('transitionrun', onRun);
          resolve();
        };
        panel.addEventListener('transitionrun', onRun);
      });
      (button as HTMLButtonElement).click();
      await started;
      // Close as soon as the slide has really moved, while it still runs.
      let opening = sliding(panel)[0];
      for (let i = 0; i < 120 && opening && !(Number(opening.currentTime ?? 0) > 0); i += 1) {
        await frame();
        opening = sliding(panel)[0];
      }
      const openingRunning = sliding(panel).length;
      const openingTime = Number(opening?.currentTime ?? 0);
      panel.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await frame();
      const closing = sliding(panel);
      const closeDuration = Number(closing[0]?.effect?.getComputedTiming().duration ?? 0);
      await Promise.all(closing.map((a) => a.finished.catch(() => undefined)));
      await frame();
      await frame();
      return { openingRunning, openingTime, closeDuration, hidden: panel.hasAttribute('hidden') };
    });
    expect(result).not.toBeNull();
    // The panel was still sliding in when it was closed.
    expect(result?.openingRunning).toBe(1);
    expect(result?.openingTime).toBeGreaterThan(0);
    // The browser shortened the way back. The panel is hidden as soon as it ends.
    expect(result?.closeDuration).toBeLessThan(500);
    expect(result?.hidden).toBe(true);
  });

  test('hareketi azalt açıkken açılış ve kapanış hareketsizdir, 768 px', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Asistan', exact: true });
    await trigger.click();
    const panel = page.locator('#shell-assist');
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => el.getAnimations().length)).toBe(0);
    await page.keyboard.press('Escape');
    expect(await panel.evaluate((el) => el.hasAttribute('hidden'))).toBe(true);
    await expect(trigger).toBeFocused();
  });

  // AJA-4568: the screen narrows while the docked panel is open and focus is on the page.
  test('ekran daralınca odak panele taşınır, 1366 px → 1024 px', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Asistan', exact: true }).click();
    const close = page.getByRole('button', { name: 'Asistanı kapat' });
    await expect(close).toBeFocused();
    const outside = page.locator('#main').locator('a[href], button:enabled').first();
    await outside.focus();
    await expect(outside).toBeFocused();

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.getByRole('dialog', { name: 'Asistan' })).toBeVisible();
    await expect(close).toBeFocused();
  });

  // N-1 and N around the dock threshold. The test browser hides scrollbars, so the shell is as wide as the screen.
  for (const width of [DOCK_FROM - 1, DOCK_FROM]) {
    test(`eşik: ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await page.getByRole('button', { name: 'Asistan', exact: true }).click();
      await expect(page.locator('#shell-assist')).toBeVisible();
      await settle(page);
      if (width < DOCK_FROM) {
        await expect(page.getByRole('dialog', { name: 'Asistan' })).toBeVisible();
      } else {
        await expect(page.getByRole('complementary', { name: 'Asistan' })).toBeVisible();
        expect(await mainWidth(page)).toBeGreaterThanOrEqual(READABLE - 1);
      }
    });
  }

  test('görüntü: 320 ve 1366 px', async ({ page }) => {
    test.skip(!SHOTS, 'ASSIST_SHOT_DIR yok');
    const browser = page.context().browser()?.browserType().name() ?? 'tarayici';
    for (const size of [
      { width: 320, height: 568 },
      { width: 768, height: 1024 },
      { width: 1366, height: 800 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/');
      await page.getByRole('button', { name: 'Asistan', exact: true }).click();
      await expect(page.locator('#shell-assist')).toBeVisible();
      await settle(page);
      await page.screenshot({
        path: `${SHOTS}/AJA-4341-asistan-anasayfa-${size.width}-${browser}.png`,
      });
    }
  });
});
