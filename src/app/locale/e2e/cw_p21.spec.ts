import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

import { MOCK_SCENARIO_KEY } from '../../../mocks/scenarios';

const TOUR_DEMO_TRANSLATE = '/_demo/tour?translate=on';
const SESSION_ENDPOINT = '/api/method/platform_core.api.translation.get_session?language=tr-TR';

async function enableTranslatorRole(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'rol-translator',
  ] as const);
}

/** Postpones the floating demo tour card when the test wants to click underlying form buttons directly. */
async function dismissFloatingTour(page: Page): Promise<void> {
  const panel = page.locator('.tour-panel');
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function readServerDrafts(
  page: Page,
): Promise<{ status: number; drafts: Record<string, string> }> {
  return page.evaluate(async (endpoint) => {
    const response = await fetch(endpoint, { credentials: 'same-origin' });
    if (!response.ok) return { status: response.status, drafts: {} };
    const body = (await response.json()) as {
      message?: { drafts?: Record<string, string> };
    };
    return { status: response.status, drafts: body.message?.drafts ?? {} };
  }, SESSION_ENDPOINT);
}

test.describe('CW-P21 translator in-context editing mode', () => {
  test('CW-P21-A: non-translator user opens ?translate=on and mode does not open', async ({
    page,
  }) => {
    await page.goto(TOUR_DEMO_TRANSLATE);
    await dismissFloatingTour(page);
    const saveButton = page.locator('[data-tour-id="demo-save"]');
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toHaveText('Kaydet');

    const serverCheck = await readServerDrafts(page);
    expect(serverCheck.status).toBe(403);

    await expect(page.locator('[data-message-key]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-translate-mode', 'on');

    await saveButton.click();
    await expect(page.locator('[data-translate-editor]')).toHaveCount(0);
  });

  test('CW-P21-B: translator edits a button message, updates screen immediately and saves draft to server', async ({
    page,
  }) => {
    await enableTranslatorRole(page);
    await page.goto(TOUR_DEMO_TRANSLATE);

    const tourTitle = page.locator('.tour-panel [data-message-key="tourDemo.step.intro.title"]');
    await expect(tourTitle).toBeVisible({ timeout: 15_000 });

    // Visually hidden `.tour-announce` must not receive `tabindex` or `data-message-key`, and full page passes Axe.
    await expect(page.locator('.tour-announce')).not.toHaveAttribute('tabindex');
    await expect(page.locator('.tour-announce')).not.toHaveAttribute('data-message-key');
    const pageAxe = await new AxeBuilder({ page }).include('.shell-page').analyze();
    expect(pageAxe.violations).toEqual([]);

    // Clicking non-catalogue `.tour-progress` inside `.tour-panel[aria-label]` does not mistakenly open the container key.
    await page.locator('.tour-progress').click();
    await expect(page.locator('[data-translate-editor]')).toHaveCount(0);

    // Layering check: clicking a catalogue text inside `.tour-panel` opens the editor ABOVE `.tour-panel`.
    await tourTitle.click();

    const sheet = page.locator('[data-translate-editor]');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('translate-key')).toHaveText('tourDemo.step.intro.title');

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    if (viewport) {
      await expect
        .poll(async () => {
          const box = await sheet.boundingBox();
          return box ? Math.abs(box.y + box.height - viewport.height) : Number.POSITIVE_INFINITY;
        })
        .toBeLessThanOrEqual(2);
    }

    // Confirm the primary save button is topmost (`elementFromPoint`) even while `.tour-panel` is open behind the sheet.
    const saveDraftBtn = sheet.getByRole('button', { name: 'Taslağı kaydet' });
    const saveOnTop = await saveDraftBtn.evaluate((btn) => {
      const rect = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return Boolean(hit && (hit === btn || btn.contains(hit)));
    });
    expect(saveOnTop).toBe(true);

    // Selecting static source text inside the sheet still traps Tab focus and closes cleanly on Escape.
    await sheet.getByTestId('translate-source').click();
    await page.keyboard.press('Shift+Tab');
    const trappedInside = await sheet.evaluate((root) => root.contains(document.activeElement));
    expect(trappedInside).toBe(true);

    await sheet.getByTestId('translate-source').click();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    // Escape closed the modal sheet without dismissing `.tour-panel` behind it.
    await expect(page.locator('.tour-panel')).toBeVisible();

    await dismissFloatingTour(page);

    // Keyboard-only activation and focus return on non-button catalogue elements (`<h1>` and `<label>`).
    const pageHeading = page.locator('[data-message-key="tourDemo.title"]');
    await expect(pageHeading).toHaveText('Tur denemesi');
    await pageHeading.focus();
    await expect(pageHeading).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('translate-key')).toHaveText('tourDemo.title');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(pageHeading).toBeFocused();

    const reasonLabel = page.locator('[data-message-key="tourDemo.form.reason"]');
    await expect(reasonLabel).toHaveText('Gerekçe');
    await reasonLabel.focus();
    await expect(reasonLabel).toBeFocused();
    await page.keyboard.press('Space');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('translate-key')).toHaveText('tourDemo.form.reason');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(reasonLabel).toBeFocused();

    const saveButton = page.locator('[data-message-key="tourDemo.form.save"]');
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toHaveText('Kaydet');

    await saveButton.click();

    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('role', 'dialog');

    await expect(sheet.getByTestId('translate-key')).toHaveText('tourDemo.form.save');
    await expect(sheet.getByTestId('translate-source')).toHaveText('Save');
    await expect(sheet.getByTestId('translate-context')).not.toBeEmpty();
    await expect(sheet.getByTestId('translate-context')).toHaveAttribute('lang', 'en-GB');
    await expect(sheet.getByTestId('translate-limit')).toContainText('20');

    // Layout, typography, control height and focus ring checks across all viewports starting at 320 CSS px.
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    const metrics = await sheet.evaluate((root) => {
      const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))].filter(
        (el) => el.getClientRects().length > 0 && (el.textContent ?? '').trim().length > 0,
      );
      const fontSizes = elements.map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      const fontFamilies = elements.map((el) => getComputedStyle(el).fontFamily);
      const active = document.activeElement as HTMLElement | null;
      const outlineStyle = active ? getComputedStyle(active).outlineStyle : 'none';
      const body = root.querySelector<HTMLElement>('.translate-sheet__body');
      const limit = root.querySelector<HTMLElement>('[data-testid="translate-limit"]');
      const bodyRect = body?.getBoundingClientRect();
      const limitRect = limit?.getBoundingClientRect();
      const limitInView =
        bodyRect !== undefined &&
        limitRect !== undefined &&
        limitRect.top >= bodyRect.top - 1 &&
        limitRect.bottom <= bodyRect.bottom + 1;
      const primaryBtn = root.querySelector<HTMLElement>(
        '.translate-sheet__actions .ant-btn-primary',
      );
      return {
        minFontSize: Math.min(...fontSizes),
        allOutfitFirst: fontFamilies.every((family) => /outfit/i.test(family.split(',')[0] ?? '')),
        outlineStyle,
        limitInView,
        buttonHeight: primaryBtn ? primaryBtn.getBoundingClientRect().height : 0,
        finePointer:
          window.matchMedia('(any-pointer: fine)').matches &&
          !window.matchMedia('(any-pointer: coarse)').matches,
      };
    });
    expect(metrics.minFontSize).toBeGreaterThanOrEqual(14);
    expect(metrics.allOutfitFirst).toBe(true);
    expect(metrics.outlineStyle).toBe('none');
    expect(metrics.limitInView).toBe(true);
    if (metrics.finePointer) {
      expect(Math.round(metrics.buttonHeight)).toBe(42);
    }

    if (viewport) {
      await expect
        .poll(async () => {
          const box = await sheet.boundingBox();
          return box ? Math.abs(box.y + box.height - viewport.height) : Number.POSITIVE_INFINITY;
        })
        .toBeLessThanOrEqual(2);
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      // On phones (portrait < 768 CSS px or landscape phone < 500 CSS px tall), height is 80% of screen height.
      const isPhone = viewport.width < 768 || viewport.height < 500;
      if (isPhone && box) {
        expect(Math.abs(box.height - viewport.height * 0.8)).toBeLessThanOrEqual(2);
      }
    }

    const textbox = sheet.getByRole('textbox');
    await textbox.fill('Kaydı sakla');
    await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();

    await expect(sheet).toHaveCount(0);
    await expect(saveButton).toHaveText('Kaydı sakla');

    const saved = await readServerDrafts(page);
    expect(saved.status).toBe(200);
    expect(saved.drafts['tourDemo.form.save']).toBe('Kaydı sakla');
  });

  test('CW-P21-C: exceeding character limit warns in sheet and does not save to server', async ({
    page,
  }) => {
    await enableTranslatorRole(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(TOUR_DEMO_TRANSLATE);

    // Test on a multi-line body message as well to verify the alert stays visible above the fold on 320x568 phones.
    const introBody = page.locator('.tour-panel [data-message-key="tourDemo.step.intro.body"]');
    await expect(introBody).toBeVisible({ timeout: 15_000 });
    await introBody.click();

    const sheet = page.locator('[data-translate-editor]');
    await expect(sheet).toBeVisible();

    // Motion stops when prefers-reduced-motion: reduce is active.
    const motion = await sheet.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        animationDuration: style.animationDuration,
        transitionDuration: style.transitionDuration,
      };
    });
    expect(motion.animationDuration).toBe('0s');
    expect(motion.transitionDuration).toBe('0s');

    const textbox = sheet.getByRole('textbox');
    await textbox.fill('a'.repeat(135));

    const alert = sheet.getByRole('alert');
    await expect(alert).toBeVisible();

    // Keyboard focus mode preserves the bottom focus indicator even while status="error" is active on the textarea.
    await page.keyboard.press('Tab');
    await textbox.focus();
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
    await expect(textbox).toBeFocused();
    const errorFocusShadow = await textbox.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(errorFocusShadow).toContain('inset');

    // Alert stays completely within the visible sheet bounds without requiring manual scrolling, even on 320x568 phones.
    const alertInSheet = await sheet.evaluate((root) => {
      const alertEl = root.querySelector<HTMLElement>('[role="alert"]');
      if (!alertEl) return false;
      const sheetRect = root.getBoundingClientRect();
      const alertRect = alertEl.getBoundingClientRect();
      return alertRect.top >= sheetRect.top - 1 && alertRect.bottom <= sheetRect.bottom + 1;
    });
    expect(alertInSheet).toBe(true);

    const lightAxe = await new AxeBuilder({ page }).include('[data-translate-editor]').analyze();
    expect(lightAxe.violations).toEqual([]);

    // Verify dark theme surface separation, error border contrast and WCAG AA compliance.
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const darkSurface = await sheet.evaluate((root) => {
      const metaItem = root.querySelector<HTMLElement>('.translate-sheet__meta-item');
      return {
        sheetBg: getComputedStyle(root).backgroundColor,
        metaBg: metaItem ? getComputedStyle(metaItem).backgroundColor : '',
      };
    });
    expect(darkSurface.metaBg).not.toBe(darkSurface.sheetBg);
    const darkAxe = await new AxeBuilder({ page }).include('[data-translate-editor]').analyze();
    expect(darkAxe.violations).toEqual([]);
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

    await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();
    await expect(sheet).toBeVisible();
    await expect(alert).toBeVisible();
    await expect(introBody).toHaveText('Bu kısa tur izin isteğini nasıl yazacağınızı gösterir.');

    const saved = await readServerDrafts(page);
    expect(saved.status).toBe(200);
    expect(saved.drafts['tourDemo.step.intro.body']).toBeUndefined();
  });
});
