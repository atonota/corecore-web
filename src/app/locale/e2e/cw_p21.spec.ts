import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';

import { MOCK_SCENARIO_KEY } from '../../../mocks/scenarios';

const DEMO_TRANSLATE = '/_demo/dil?translate=on';
const SESSION_ENDPOINT = '/api/method/platform_core.api.translation.get_session?language=tr-TR';

async function enableTranslatorRole(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'rol-translator',
  ] as const);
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

/** The editor, found by its content, so the check does not depend on its markup. */
function editorOf(page: Page) {
  return page.getByRole('dialog').filter({ has: page.getByTestId('translate-key') });
}

test.describe('CW-P21 translator in-context editing mode', () => {
  test('loads translator texts and code only when ?translate=on is asked', async ({ page }) => {
    await page.addInitScript(([key]) => sessionStorage.setItem(key, 'dil-en'), [
      MOCK_SCENARIO_KEY,
    ] as const);
    const scripts: string[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'script') {
        scripts.push(new URL(response.url()).pathname);
      }
    });
    const runtimeChunks = () => scripts.filter((path) => /\/TranslateModeRuntime-/.test(path));

    await page.goto('/panel/ai');
    await expect(page.getByRole('heading', { level: 1, name: 'AI Studio' })).toBeVisible();
    await expect
      .poll(() => scripts.filter((path) => /\/en-GB-[A-Za-z0-9_-]+\.js$/.test(path)).length)
      .toBe(1);
    expect(runtimeChunks()).toEqual([]);

    await page.goto('/panel/ai?translate=on');
    await expect(page.getByRole('heading', { level: 1, name: 'AI Studio' })).toBeVisible();
    await expect.poll(() => runtimeChunks().length).toBe(1);
  });

  test('CW-P21-A: non-translator user opens ?translate=on and mode does not open', async ({
    page,
  }) => {
    await page.goto(DEMO_TRANSLATE);
    const saveButton = page.locator('.shell-hd-filter');
    await expect(saveButton).toBeVisible({ timeout: 15_000 });
    await expect(saveButton).toHaveText('Filtre');

    const serverCheck = await readServerDrafts(page);
    expect(serverCheck.status).toBe(403);

    await expect(page.locator('[data-message-key]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-translate-mode', 'on');

    await saveButton.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('CW-P21-B: translator edits a button message, updates screen immediately and saves draft to server', async ({
    page,
  }) => {
    await enableTranslatorRole(page);
    await page.goto(DEMO_TRANSLATE);

    const pageHeading = page.locator('h1[data-message-key="shell.languageDemo.title"]');
    await expect(pageHeading).toBeVisible({ timeout: 15_000 });

    const pageAxe = await new AxeBuilder({ page }).include('.shell-page').analyze();
    expect(pageAxe.violations).toEqual([]);

    await pageHeading.click();

    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('translate-key')).toHaveText('shell.languageDemo.title');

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

    // The primary save button is topmost (`elementFromPoint`) above the page.
    const saveDraftBtn = sheet.getByRole('button', { name: 'Taslağı kaydet' });
    await expect
      .poll(() =>
        saveDraftBtn.evaluate((btn) => {
          const rect = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          );
          return Boolean(hit && (hit === btn || btn.contains(hit)));
        }),
      )
      .toBe(true);

    // Selecting static source text inside the sheet still traps Tab focus and closes cleanly on Escape.
    await sheet.getByTestId('translate-source').click();
    await page.keyboard.press('Shift+Tab');
    const trappedInside = await sheet.evaluate((root) => root.contains(document.activeElement));
    expect(trappedInside).toBe(true);

    await sheet.getByTestId('translate-source').click();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    // Keyboard-only activation and focus return on non-button catalogue elements (`<h1>` and `<label>`).
    await expect(pageHeading).toHaveText('Dil denemesi');
    await pageHeading.focus();
    await expect(pageHeading).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('translate-key')).toHaveText('shell.languageDemo.title');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(pageHeading).toBeFocused();

    const reasonLabel = page.locator('[data-message-key="shell.languageDemo.subject"]');
    await expect(reasonLabel).toHaveText('Konu');
    await reasonLabel.focus();
    await expect(reasonLabel).toBeFocused();
    await page.keyboard.press('Space');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('translate-key')).toHaveText('shell.languageDemo.subject');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(reasonLabel).toBeFocused();

    const saveButton = page.locator('.shell-hd-filter');
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toHaveText('Filtre');
    await expect(page.locator('[data-message-key="shell.header.filter"]')).toHaveCount(1);

    await saveButton.click();

    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveRole('dialog');

    await expect(sheet.getByTestId('translate-key')).toHaveText('shell.header.filter');
    await expect(sheet.getByTestId('translate-source')).toHaveText('Filter');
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
    expect(saved.drafts['shell.header.filter']).toBe('Kaydı sakla');
  });

  test('CW-P21-C: exceeding character limit warns in sheet and does not save to server', async ({
    page,
  }) => {
    await enableTranslatorRole(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(DEMO_TRANSLATE);

    // A multi-line body message checks that the alert stays visible above the fold on 320x568 phones.
    const introBody = page.locator('[data-message-key="shell.languageDemo.intro"]');
    await expect(introBody).toBeVisible({ timeout: 15_000 });
    await introBody.click();

    const sheet = page.getByRole('dialog');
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

    const lightAxe = await new AxeBuilder({ page }).include('.atonota-sheet').analyze();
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
    const darkAxe = await new AxeBuilder({ page }).include('.atonota-sheet').analyze();
    expect(darkAxe.violations).toEqual([]);
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

    await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();
    await expect(sheet).toBeVisible();
    await expect(alert).toBeVisible();
    await expect(introBody).toHaveText(
      'Formu doldurun. Sonra menüden dili değiştirin. Yazdıklarınız kalır.',
    );

    const saved = await readServerDrafts(page);
    expect(saved.status).toBe(200);
    expect(saved.drafts['shell.languageDemo.intro']).toBeUndefined();
  });

  test('at 320 px the translator opens the menu from the sheet, edits a text inside it and turns the mode off', async ({
    page,
  }) => {
    await enableTranslatorRole(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(DEMO_TRANSLATE);

    const modeBar = page.locator('.translate-mode-bar');
    await expect(modeBar).toContainText('Çeviri kipi açık', { timeout: 15_000 });
    const menuButton = page.locator('.shell-bar [data-message-key="shell.nav.drawer"]');
    await menuButton.click();

    const sheet = page.locator('.atonota-sheet');
    await expect(sheet.getByTestId('translate-key')).toHaveText('shell.nav.drawer');
    await sheet.getByRole('button', { name: 'Asıl eylemi yap' }).click();
    await expect(sheet).toHaveCount(0);

    const drawer = page.locator('#shell-drawer');
    const section = drawer.locator('[data-message-key="shell.nav.sectionMain"]');
    await expect(section).toHaveText('Gezinme');
    await section.click();
    await expect(sheet.getByTestId('translate-key')).toHaveText('shell.nav.sectionMain');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await sheet.getByRole('textbox').fill('Gezinti');
    await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(section).toHaveText('Gezinti');
    expect((await readServerDrafts(page)).drafts['shell.nav.sectionMain']).toBe('Gezinti');

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await modeBar.getByRole('button', { name: 'Kipi kapat' }).click();
    await expect(modeBar).toHaveCount(0);
    await expect(page.locator('[data-message-key]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-translate-mode', 'on');
  });

  async function runOriginal(page: Page, target: Locator, key: string) {
    await target.click();
    const sheet = editorOf(page);
    await expect(sheet.getByTestId('translate-key')).toHaveText(key);
    await sheet.getByRole('button', { name: 'Asıl eylemi yap' }).click();
    await expect(sheet).toHaveCount(0);
  }

  test('the original action opens the sidebar rail panel and keeps it closed on the second click', async ({
    page,
  }) => {
    test.skip(page.viewportSize()?.width !== 1440, 'The sidebar rail needs a wide screen.');
    await enableTranslatorRole(page);
    await page.addInitScript(() => localStorage.setItem('atonota.shell.sidebar', 'rail'));
    await page.goto(DEMO_TRANSLATE);
    const rail = page.locator('.shell-sb[data-variant="rail"]');
    const trigger = rail.getByRole('button', { name: 'Komut alanı', exact: true });
    const panel = rail.locator('[data-fly-host="command"] .shell-fly');
    await expect(trigger).toHaveAttribute('data-message-key', 'shell.command.label');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await runOriginal(page, trigger, 'shell.command.label');
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS('opacity', '1');

    await runOriginal(page, trigger, 'shell.command.label');
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  test.describe('independent review at 320 px', () => {
    test.beforeEach(async ({ page }) => {
      test.skip(page.viewportSize()?.width !== 320, 'The review cases are measured at 320 CSS px.');
      await enableTranslatorRole(page);
    });

    test('edits a text in the notification dialog above it and closes the dialog with X', async ({
      page,
    }) => {
      await page.goto(DEMO_TRANSLATE);
      const bell = page.locator('[data-message-key="shell.status.settings"].shell-push-open');
      await expect(bell).toBeVisible({ timeout: 15_000 });
      await runOriginal(page, bell, 'shell.status.settings');
      const push = page.locator('.shell-push-dialog');
      await expect(push).toBeVisible();
      await expect(push.locator('.translate-mode-bar')).toBeVisible();

      await push.locator('strong[data-message-key="shell.status.settings"]').click();
      const sheet = editorOf(page);
      const textbox = sheet.getByRole('textbox');
      // A real click checks the hit target: an editor behind the page dialog cannot take it.
      await textbox.click();
      await textbox.fill('Bildirim seçimi');
      await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(push.locator('strong[data-message-key="shell.status.settings"]')).toHaveText(
        'Bildirim seçimi',
      );

      await runOriginal(
        page,
        push.locator('[data-message-key="shell.status.close"]'),
        'shell.status.close',
      );
      await expect(push).toBeHidden();
      const bar = page.locator('.translate-mode-bar');
      await expect(bar).toBeVisible();
      await bar.getByRole('button', { name: 'Kipi kapat' }).click();
      await expect(bar).toHaveCount(0);
      await expect(page.locator('#main')).toBeFocused();
    });

    test('edits the close text of the record sheet above it and closes the sheet with X', async ({
      page,
    }) => {
      await page.goto(`/ornek/${encodeURIComponent('örnek-kayıt')}?translate=on`);
      const row = page.locator('.collection-cards').getByRole('listitem').first();
      await expect(row).toBeVisible({ timeout: 30_000 });
      // Alt+Click passes the tap through to the row.
      await row
        .getByRole('button')
        .first()
        .click({ modifiers: ['Alt'] });
      const record = page.locator('dialog.collection-sheet');
      await expect(record).toBeVisible();
      const close = record.locator('.collection-sheet-close');
      await close.click();
      const sheet = editorOf(page);
      await sheet.getByRole('textbox').click();
      await sheet.getByRole('textbox').fill('Kapat!');
      await sheet.getByRole('button', { name: 'Taslağı kaydet' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(close).toHaveAttribute('aria-label', 'Kapat!');
      await runOriginal(page, close, await close.getAttribute('data-message-key').then(String));
      await expect(record).toHaveCount(0);
    });

    test('the mode bar covers no last control of the page or the menu', async ({ page }) => {
      await page.goto(DEMO_TRANSLATE);
      const bar = page.locator('.translate-mode-bar');
      await expect(bar).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('#main h1[data-message-key]')).toBeVisible();
      const covered = (root: string) =>
        page.evaluate((selector) => {
          const scope = document.querySelector(selector);
          const controls = Array.from(
            scope?.querySelectorAll<HTMLElement>('button, a[href], input, [tabindex="0"]') ?? [],
          ).filter((el) => el.getClientRects().length > 0 && !el.closest('.translate-mode-bar'));
          const last = controls.at(-1);
          if (!last) return 'no control';
          // Scroll every container to its end, as a user reaching the last control does.
          for (let el: HTMLElement | null = last; el; el = el.parentElement)
            el.scrollTop = el.scrollHeight;
          window.scrollTo(0, document.documentElement.scrollHeight);
          const a = last.getBoundingClientRect();
          const b = document.querySelector('.translate-mode-bar')?.getBoundingClientRect();
          if (!b) return 'no bar';
          const overlap =
            a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          return overlap ? last.outerHTML.slice(0, 120) : '';
        }, root);
      expect(await covered('#main')).toBe('');
      await runOriginal(
        page,
        page.locator('.shell-bar [data-message-key="shell.nav.drawer"]'),
        'shell.nav.drawer',
      );
      await expect(page.locator('#shell-drawer')).toBeVisible();
      await page.waitForTimeout(400);
      expect(await covered('#shell-drawer')).toBe('');
    });
  });
});

const MESSAGE_KEY = 'data-message-key';

test.describe('CW-P21 editor above a BottomSheet and an antd Modal', () => {
  test.beforeEach(async ({ page }) => {
    const width = page.viewportSize()?.width;
    test.skip(width !== 320 && width !== 1440, 'Measured at 320 CSS px and on the desktop.');
    // WebKit on Linux draws the sheet shadow in software; its frames can take seconds.
    test.setTimeout(60_000);
    await enableTranslatorRole(page);
  });

  async function openBilling(page: Page, path: string) {
    await page.goto(`${path}?translate=on`);
    await expect(page.locator('.translate-mode-bar')).toBeVisible({ timeout: 20_000 });
  }

  /** Edits `text` above `surface`: Escape and Tab stay in the editor, the surface stays open. */
  async function editAbove(page: Page, surface: Locator, text: Locator, value: string) {
    const mainTabIndex = await page.locator('#main').getAttribute('tabindex');
    await text.click();
    const editor = editorOf(page);
    const draft = editor.getByRole('textbox');
    await draft.fill(value);
    await draft.dispatchEvent('keydown', { key: 'Tab', isComposing: true });
    await expect(draft).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor.getByRole('alert')).toContainText('Kaydedilmemiş değişiklik var');
    await expect(surface).toBeVisible();
    await expect(draft).toBeFocused();
    const action = editor.getByRole('button', { name: 'Asıl eylemi yap' });
    const cancel = editor.getByRole('button', { name: 'Vazgeç' });
    const save = editor.getByRole('button', { name: 'Taslağı kaydet' });
    const close = editor.getByRole('button', { name: 'Kapat', exact: true });
    for (const next of [action, cancel, save, close]) {
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
    }
    await page.keyboard.press('Shift+Tab');
    await expect(save).toBeFocused();
    await expect(save).toBeInViewport({ ratio: 1 });
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
    await expect(save).toHaveCSS('outline-style', 'none');
    expect(await save.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('""');
    await page.keyboard.press('Enter');
    await expect(editor).toHaveCount(0);
    await expect(surface).toBeVisible();
    await expect(text).toHaveText(value);
    await text.click();
    await expect(editor).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(surface).toBeVisible();

    await page.getByRole('button', { name: 'Kipi kapat' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-translate-mode', 'on');
    await expect(surface).toBeVisible();
    // The focus stays in the window: on its layer or inside it.
    expect(
      await surface.evaluate((el) => {
        const layer = el.closest('.atonota-sheet-layer, .ant-modal-wrap');
        return !!layer && layer.contains(document.activeElement);
      }),
    ).toBe(true);
    expect(await page.locator('#main').getAttribute('tabindex')).toBe(mainTabIndex);
  }

  test('edits a text in the invoice details with the keyboard', async ({ page }) => {
    await openBilling(page, '/billing');
    await page
      .locator('.billing-invoice-row, .billing-table-actions button')
      .first()
      .click({ modifiers: ['Alt'] });
    const invoice = page.locator('div.atonota-sheet');
    await expect(invoice).toBeVisible();
    const label = invoice.locator('dt[data-message-key="billing.invoice.status"]');
    await editAbove(page, invoice, label, 'Durum!');
  });

  test('edits a text in the card removal Modal with the keyboard', async ({ page }) => {
    await openBilling(page, '/_demo/billing');
    const name = 'Son dört hanesi 4242 olan kart, varsayılan';
    await page.getByRole('button', { name }).click({ modifiers: ['Alt'] });
    const card = page.getByRole('dialog', { name });
    await card.getByRole('button', { name: 'Kartı silin' }).click({ modifiers: ['Alt'] });
    const modal = page.locator('.ant-modal-wrap');
    const key = await modal.getByText('Bu kart varsayılan kartınızdır.').getAttribute(MESSAGE_KEY);
    expect(key).toBeTruthy();
    await editAbove(page, modal, modal.locator(`[${MESSAGE_KEY}="${key}"]`), 'Varsayılan kart!');
  });
});
