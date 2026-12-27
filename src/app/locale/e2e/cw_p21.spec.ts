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

/** Postpones the floating demo tour card so the underlying form controls are unobstructed on 320 px phones. */
async function dismissFloatingTour(page: Page): Promise<void> {
  const panel = page.locator('.tour-panel');
  await expect(panel).toBeVisible();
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
    await dismissFloatingTour(page);

    const saveButton = page.locator('[data-message-key="tourDemo.form.save"]');
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toHaveText('Kaydet');
    await expect(page.locator('[data-message-key="tourDemo.title"]')).toHaveText('Tur denemesi');
    await expect(page.locator('[data-message-key="tourDemo.form.reason"]')).toHaveText('Gerekçe');

    await saveButton.click();

    const sheet = page.locator('[data-translate-editor]');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('role', 'dialog');

    await expect(sheet.getByTestId('translate-key')).toHaveText('tourDemo.form.save');
    await expect(sheet.getByTestId('translate-source')).toHaveText('Save');
    await expect(sheet.getByTestId('translate-context')).not.toBeEmpty();
    await expect(sheet.getByTestId('translate-limit')).toContainText('20');

    // Layout, typography and focus ring checks across all viewports starting at 320 CSS px.
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    const metrics = await sheet.evaluate((root) => {
      const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))].filter(
        (el) => el.getClientRects().length > 0 && (el.textContent ?? '').trim().length > 0,
      );
      const fontSizes = elements.map((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      const fontFamilies = elements.map((el) => getComputedStyle(el).fontFamily);
      const active = document.activeElement as HTMLElement | null;
      const outlineStyle = active ? getComputedStyle(active).outlineStyle : 'none';
      return {
        minFontSize: Math.min(...fontSizes),
        allOutfitFirst: fontFamilies.every((family) => /outfit/i.test(family.split(',')[0] ?? '')),
        outlineStyle,
      };
    });
    expect(metrics.minFontSize).toBeGreaterThanOrEqual(14);
    expect(metrics.allOutfitFirst).toBe(true);
    expect(metrics.outlineStyle).toBe('none');

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    if (viewport) {
      // Wait for the slide-up animation to settle at the bottom edge of the screen.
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
    await dismissFloatingTour(page);

    const saveButton = page.locator('[data-message-key="tourDemo.form.save"]');
    await expect(saveButton).toBeVisible();
    await saveButton.click();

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
    await textbox.fill('Bu düğme metni yirmi karakter sınırını fazlasıyla aşıyor');

    const alert = sheet.getByRole('alert');
    await expect(alert).toBeVisible();

    const axe = await new AxeBuilder({ page }).include('[data-translate-editor]').analyze();
    expect(axe.violations).toEqual([]);

    await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();
    await expect(sheet).toBeVisible();
    await expect(alert).toBeVisible();
    await expect(saveButton).toHaveText('Kaydet');

    const saved = await readServerDrafts(page);
    expect(saved.status).toBe(200);
    expect(saved.drafts['tourDemo.form.save']).toBeUndefined();
  });
});
