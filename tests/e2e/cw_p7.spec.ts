import type { Page } from '@playwright/test';

import { expect, test } from '../setup/playwright-fixtures';

const CONTROLS_DEMO = '/_demo/controls';

/** Reads Blink's shaped platform font runs for an element's first text node in Chromium. */
async function readChromiumRenderedFonts(page: Page, testId: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: `[data-testid="${testId}"]`,
  });
  expect(nodeId).toBeGreaterThan(0);
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  await cdp.detach();
  return fonts;
}

/**
 * Verifies in any browser engine (Chromium and WebKit) which webfont face loaded and shaped the text:
 * checks both `document.fonts` loaded faces and canvas glyph advance comparison against a sentinel fallback.
 */
async function verifyWebfontShaping(page: Page, text: string, expectedFamily: string) {
  return page.evaluate(
    async ({ sample, family }) => {
      await document.fonts.ready;
      const loadedFaces: { family: string; unicodeRange: string }[] = [];
      document.fonts.forEach((face) => {
        if (face.status === 'loaded') {
          loadedFaces.push({
            family: face.family.replace(/^['"]|['"]$/g, ''),
            unicodeRange: face.unicodeRange,
          });
        }
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas context unavailable');

      // Compare every character's shaped advance width between the target webfont and two distinct generic fallbacks.
      const mismatches: string[] = [];
      let differsFromFallback = false;
      for (const ch of Array.from(sample)) {
        if (!ch.trim()) continue;
        ctx.font = `16px "${family}", serif`;
        const withSerif = ctx.measureText(ch).width;
        ctx.font = `16px "${family}", monospace`;
        const withMono = ctx.measureText(ch).width;
        ctx.font = '16px serif';
        const bareSerif = ctx.measureText(ch).width;
        ctx.font = '16px monospace';
        const bareMono = ctx.measureText(ch).width;

        // If the target webfont owns the glyph, changing the fallback after it from serif to monospace will not change its width.
        if (Math.abs(withSerif - withMono) > 0.05) {
          mismatches.push(ch);
        }
        if (Math.abs(withSerif - bareSerif) > 0.05 || Math.abs(withMono - bareMono) > 0.05) {
          differsFromFallback = true;
        }
      }

      return {
        loadedFamilies: [...new Set(loadedFaces.map((f) => f.family))],
        loadedCountForFamily: loadedFaces.filter((f) => f.family === family).length,
        mismatches,
        differsFromFallback,
      };
    },
    { sample: text, family: expectedFamily },
  );
}

test.describe('CW-P7 multi-script typography and Cyrillic fallback', () => {
  test.use({ reducedMotion: 'reduce' });

  test('CW-P7-A: ru-RU renders Cyrillic text with the local fallback font Onest Variable', async ({
    page,
    browserName,
  }) => {
    await page.goto(CONTROLS_DEMO);
    await expect(page.getByRole('button', { name: 'İşlemler' })).toBeVisible({ timeout: 45_000 });

    // Switch demo language to Русский via the branded Select control (also check keyboard focus has no ring).
    const scriptDemo = page.getByTestId('script-demo');
    await expect(scriptDemo).toBeVisible();
    const combo = scriptDemo.getByRole('combobox', { name: /^(Dil|Language)$/ });
    const selector = scriptDemo.locator('.ant-select-selector');
    await page.getByRole('button', { name: 'İşlemler' }).focus();
    await page.keyboard.press('Tab');
    await combo.focus();
    await expect(combo).toHaveCSS('outline-style', 'none');
    await expect(selector).toHaveCSS('outline-style', 'none');

    await selector.click();
    await page.locator('.ant-select-item-option', { hasText: 'Русский' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'ru-RU');
    const sample = page.getByTestId('script-sample');
    await expect(sample).toContainText('Сохранить');

    // Text size >= 14 px, Outfit remains first in font-family, and 320 px layout does not overflow.
    const metrics = await sample.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        fontSize: Number.parseFloat(style.fontSize),
        firstFont:
          style.fontFamily
            .split(',')[0]
            ?.trim()
            .replace(/^['"]|['"]$/g, '') ?? '',
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(metrics.fontSize).toBeGreaterThanOrEqual(14);
    expect(metrics.firstFont).toBe('Outfit Variable');
    expect(metrics.overflow).toBeLessThanOrEqual(0);

    const shaping = await verifyWebfontShaping(
      page,
      'Сохранить изменения и проверить кириллицу',
      'Onest Variable',
    );
    expect(shaping.loadedFamilies).toContain('Onest Variable');
    expect(shaping.mismatches).toEqual([]);
    expect(shaping.differsFromFallback).toBe(true);

    if (browserName === 'chromium') {
      const fonts = await readChromiumRenderedFonts(page, 'script-sample');
      const cyrillicFont = fonts.find((f) => /Onest/i.test(f.familyName));
      expect(cyrillicFont).toBeDefined();
      expect(cyrillicFont?.isCustomFont).toBe(true);
      expect(cyrillicFont?.glyphCount ?? 0).toBeGreaterThan(10);
    }
  });

  test('CW-P7-B: en-GB does not download any Cyrillic font file over the network', async ({
    page,
  }) => {
    const fontRequests: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (/\.woff2?(\?|$)/i.test(url)) fontRequests.push(url);
    });

    await page.goto(`${CONTROLS_DEMO}?lang=en-GB`);
    await expect(page.getByRole('button', { name: /İşlemler|Actions/ })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    await expect(page.getByTestId('script-sample')).toBeVisible();

    // A numero sign in a Latin invoice label must not request the Cyrillic subset.
    await page.getByTestId('script-sample').evaluate((sample) => {
      sample.append(' Invoice № 123');
      sample.getBoundingClientRect();
    });
    const fontStatus = await page.evaluate(async () => {
      await document.fonts.ready;
      const faces: { family: string; status: FontFaceLoadStatus }[] = [];
      document.fonts.forEach((face) => {
        faces.push({
          family: face.family.replace(/^['"]|['"]$/g, ''),
          status: face.status,
        });
      });
      return faces;
    });

    // Outfit loads for Latin text, while no Onest / Cyrillic woff2 request is ever made.
    expect(fontRequests.filter((url) => /onest|cyrillic/i.test(url))).toEqual([]);
    expect(fontRequests.some((url) => /outfit/i.test(url))).toBe(true);
    expect(
      fontStatus.filter((f) => f.family === 'Onest Variable' && f.status !== 'unloaded'),
    ).toEqual([]);
  });

  test('CW-P7-C: tr-TR renders İ, ı, ğ and ş with Outfit Variable', async ({
    page,
    browserName,
  }) => {
    const cyrillicRequests: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (/\.woff2?(\?|$)/i.test(url) && /onest|cyrillic/i.test(url)) cyrillicRequests.push(url);
    });

    await page.goto(`${CONTROLS_DEMO}?lang=tr-TR`);
    await expect(page.getByRole('button', { name: 'İşlemler' })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
    const turkishChars = page.getByTestId('turkish-glyphs');
    await expect(turkishChars).toHaveText('İığş');

    const shaping = await verifyWebfontShaping(page, 'İığş', 'Outfit Variable');
    expect(shaping.loadedFamilies).toContain('Outfit Variable');
    // Both `latin` (U+0131) and `latin-ext` (U+0130, U+011F, U+015F) subsets of Outfit Variable load.
    expect(shaping.loadedCountForFamily).toBeGreaterThanOrEqual(2);
    expect(shaping.mismatches).toEqual([]);
    expect(shaping.differsFromFallback).toBe(true);
    expect(cyrillicRequests).toEqual([]);

    if (browserName === 'chromium') {
      const fonts = await readChromiumRenderedFonts(page, 'turkish-glyphs');
      expect(fonts).toHaveLength(1);
      expect(fonts[0]?.familyName).toMatch(/^Outfit/i);
      expect(fonts[0]?.isCustomFont).toBe(true);
      expect(fonts[0]?.glyphCount).toBe(4);
    }
  });

  test('CW-P7-D: lang="ar" text computes letter-spacing to 0 and :lang() separates script stacks', async ({
    page,
  }) => {
    const cjkFontRequests: string[] = [];
    page.on('request', (request) => {
      if (
        /\.woff2?(\?|$)/i.test(request.url()) &&
        /cjk|noto|pingfang|hiragino|malgun/i.test(request.url())
      ) {
        cjkFontRequests.push(request.url());
      }
    });

    await page.goto(CONTROLS_DEMO);
    await expect(page.getByRole('button', { name: 'İşlemler' })).toBeVisible({ timeout: 45_000 });

    const check = await page.evaluate(() => {
      const toPx = (value: string) => (value === 'normal' ? 0 : Number.parseFloat(value));

      const latinTracked = document.createElement('span');
      latinTracked.lang = 'tr';
      latinTracked.style.letterSpacing = '0.12em';
      latinTracked.textContent = 'Deneme';
      document.body.appendChild(latinTracked);
      const latinTrackedPx = toPx(getComputedStyle(latinTracked).letterSpacing);
      latinTracked.remove();

      const plain = document.createElement('span');
      plain.lang = 'ar';
      plain.textContent = 'مرحبا';
      document.body.appendChild(plain);
      const plainRaw = getComputedStyle(plain).letterSpacing;
      const plainPx = toPx(plainRaw);
      const tokenValue = getComputedStyle(plain)
        .getPropertyValue('--letter-spacing-cursive')
        .trim();
      plain.remove();

      // Even when inline or class tracking is attempted, cursive scripts lock letter-spacing to 0.
      const tracked = document.createElement('span');
      tracked.lang = 'ar';
      tracked.style.letterSpacing = '0.12em';
      tracked.textContent = 'مرحبا';
      document.body.appendChild(tracked);
      const trackedRaw = getComputedStyle(tracked).letterSpacing;
      const trackedPx = toPx(trackedRaw);
      tracked.remove();

      const probeStack = (lang: string) => {
        const el = document.createElement('span');
        el.lang = lang;
        el.textContent = 'A';
        document.body.appendChild(el);
        const family = getComputedStyle(el).fontFamily;
        el.remove();
        return family;
      };

      const stacks = {
        el: probeStack('el'),
        ar: probeStack('ar'),
        he: probeStack('he'),
        hi: probeStack('hi'),
        th: probeStack('th'),
        ja: probeStack('ja'),
        zhHans: probeStack('zh-Hans'),
        zhHant: probeStack('zh-Hant'),
        ko: probeStack('ko'),
      };
      return {
        latinTrackedPx,
        plainRaw,
        plainPx,
        trackedRaw,
        trackedPx,
        tokenValue,
        stacks,
      };
    });

    // Blink and WebKit serialize a 0px computed letter-spacing as "normal" per CSSOM.
    expect(check.latinTrackedPx).toBeGreaterThan(0);
    expect(check.tokenValue).toBe('0');
    expect(check.plainRaw).toMatch(/^(normal|0(px)?)$/);
    expect(check.plainPx).toBe(0);
    expect(check.trackedRaw).toMatch(/^(normal|0(px)?)$/);
    expect(check.trackedPx).toBe(0);
    for (const [lang, stack] of Object.entries(check.stacks)) {
      expect(
        stack
          .split(',')[0]
          ?.trim()
          .replace(/^['"]|['"]$/g, ''),
        lang,
      ).toBe('Outfit Variable');
    }
    expect(
      new Set([check.stacks.ja, check.stacks.zhHans, check.stacks.zhHant, check.stacks.ko]).size,
    ).toBe(4);
    expect(cjkFontRequests).toEqual([]);

    const arabic = page.getByTestId('arabic-sample');
    await expect(arabic).toBeVisible();
    await expect(arabic).toHaveAttribute('lang', 'ar');
    await expect(arabic).toHaveCSS('letter-spacing', /^(normal|0(px)?)$/);
  });
});
