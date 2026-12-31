import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

import { chooseDemoLanguage } from '../../e2e/demo-language';
import { PSEUDO_LOCALES, PSEUDO_MARKERS, PSEUDO_PARAM, findEmbeddedText } from '../messages/pseudo';

/** The `@page` rules of the document. The print page size is one of them. */
const pageRules = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('style'), (style) => style.textContent ?? '')
      .filter((text) => text.startsWith('@page'))
      .join(' '),
  );

const HARNESS = '/src/app/locale/harness/';
const DEMO = '/_demo/locale';

async function visibleTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const shown = (el: Element) => el.getClientRects().length > 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, noscript')) continue;
      if (shown(parent)) out.push(node.textContent ?? '');
    }
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!shown(el)) continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(name);
        if (value) out.push(value);
      }
    }
    return out;
  });
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('CW-P6 target market locales', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('CW-P6-A: choosing English (US) in region US starts calendar on Sunday and sets Letter print page', async ({
    page,
  }) => {
    await page.goto(`${DEMO}?region=US&currency=USD&tz=America/New_York`);
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText('en-GB', {
      timeout: 15_000,
    });
    expect(await page.locator('select').count()).toBe(0);

    await chooseDemoLanguage(page, 'English (US)');
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText('en-US');
    await expect.poll(() => pageRules(page)).toBe('@page { size: Letter; }');

    await page.locator('.ant-picker').first().click();
    await expect(page.locator('.ant-picker-dropdown')).toBeVisible();
    await expect(page.locator('.ant-picker-content thead th').first()).toHaveText('Su');
  });

  test('CW-P6-B: choosing Deutsch (Schweiz) formats 1234567.89 with apostrophe and dot and starts week on Monday', async ({
    page,
  }) => {
    await page.goto(`${DEMO}?region=CH`);
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText('en-GB', {
      timeout: 15_000,
    });
    await chooseDemoLanguage(page, 'Deutsch (Schweiz)');
    await expect(page.getByRole('status', { name: /Format locale/ })).toHaveText('de-CH');
    await expect(page.locator('main')).toContainText(/1['\u2019]234['\u2019]567\.89/);
    await expect(page.locator('main')).toContainText('Schliesst');
    await expect.poll(() => pageRules(page)).toBe('@page { size: A4; }');

    await page.locator('.ant-picker').first().click();
    await expect(page.locator('.ant-picker-dropdown')).toBeVisible();
    await expect(page.locator('.ant-picker-content thead th').first()).toHaveText('Mo');
  });

  test('CW-P6-C: choosing Français (Canada) falls back from fr-CA to fr and then to en-GB', async ({
    page,
  }) => {
    await page.goto(DEMO);
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText('en-GB', {
      timeout: 15_000,
    });
    await chooseDemoLanguage(page, 'Français (Canada)');
    await expect(page.getByRole('status', { name: /Format locale/ })).toHaveText('fr-CA');
    await expect(page.locator('main')).toContainText('Langue');
    await expect(page.locator('main')).toContainText('Draft');
  });

  test('CW-P6-D: initial load fetches only the active locale antd chunk and no Day.js language file', async ({
    page,
  }) => {
    const loadedJs: string[] = [];
    page.on('response', (response) => {
      const url = response.url();
      if (url.endsWith('.js')) {
        loadedJs.push(url.split('/').pop() ?? url);
      }
    });

    await page.goto(`${DEMO}?region=US&currency=USD&tz=America/New_York`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText('en-GB', {
      timeout: 15_000,
    });

    // The session's own language (Turkish in the mock server) and the page's English may load. No other.
    const localeChunks = () =>
      loadedJs.filter(
        (name) => /^locale-[a-z]{2}[-_]/.test(name) && !/^locale-(?:tr|en)_/.test(name),
      );
    expect(loadedJs.some((name) => name.startsWith('locale-en_GB'))).toBe(true);
    expect(localeChunks()).toEqual([]);

    // Swiss German takes its calendar words from the browser: no file downloads. Region US keeps Sunday first.
    await chooseDemoLanguage(page, 'Deutsch (Schweiz)');
    await expect(page.getByRole('status', { name: /Format locale/ })).toHaveText('de-CH');
    await page.locator('.ant-picker').first().click();
    await expect(page.locator('.ant-picker-content thead th').first()).toHaveText('So');
    await expect(page.locator('.ant-picker-content thead th').nth(1)).toHaveText('Mo');
    expect(localeChunks()).toEqual([]);
  });

  for (const tag of ['ru-RU', 'fi-FI', 'de-DE'] as const) {
    test(`pseudo locale at 320 CSS px with ${tag} has no embedded text, no overflow, >=14px Outfit text and no focus ring`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });

      await page.goto(`${HARNESS}?locale=${tag}&${PSEUDO_PARAM}=${PSEUDO_LOCALES.ltr.tag}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(PSEUDO_MARKERS.open, {
        timeout: 15_000,
      });
      const texts = await visibleTexts(page);
      expect(findEmbeddedText(texts)).toEqual([]);
      await expectNoHorizontalOverflow(page);

      await page.goto(`${DEMO}?tag=${tag}&${PSEUDO_PARAM}=${PSEUDO_LOCALES.ltr.tag}`);
      await expect(
        page.getByRole('status', { name: new RegExp(PSEUDO_MARKERS.open) }).first(),
      ).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalOverflow(page);

      const styleAudit = await page.evaluate(() => {
        const fontFamily = getComputedStyle(document.body).fontFamily;
        const smallFonts = Array.from(document.querySelectorAll('main *'))
          .filter(
            (el) =>
              el.getClientRects().length > 0 &&
              Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()),
          )
          .map((el) => parseFloat(getComputedStyle(el).fontSize))
          .filter((px) => px < 14);
        return { fontFamily, smallFonts };
      });
      expect(styleAudit.fontFamily.split(',')[0]?.toLowerCase()).toContain('outfit');
      expect(styleAudit.smallFonts).toEqual([]);

      await page.keyboard.press('Tab');
      const outlineStyle = await page.evaluate(() =>
        document.activeElement ? getComputedStyle(document.activeElement).outlineStyle : 'none',
      );
      expect(outlineStyle).toBe('none');
    });
  }
});
