// CW-P25: font delivery in reduced-data mode and for CJK languages.
//
// The font files the page really downloads are read from the Resource Timing list.
// This list also holds requests that pass through the mock server's service worker, in Chromium and WebKit.
// Save-Data is set before the app starts: Chromium gets the `Save-Data: on` header and both engines
// get `navigator.connection.saveData = true`. WebKit has no `navigator.connection`, so it is added.
import type { BrowserContext, Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

const DEMO = '/_demo/foundation';
const ONE_MB = 1_000_000;

async function turnSaveDataOn(context: BrowserContext): Promise<void> {
  await context.setExtraHTTPHeaders({ 'Save-Data': 'on' });
  await context.addInitScript(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    const connection = nav.connection ?? {};
    Object.defineProperty(connection, 'saveData', { configurable: true, get: () => true });
    if (!nav.connection) {
      Object.defineProperty(navigator, 'connection', { configurable: true, get: () => connection });
    }
  });
}

/** Opens the page, shows text in the given script in body and code text, then waits for fonts. */
async function openWithText(page: Page, text: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { level: 1, name: 'corecore' })).toBeVisible();
  await page.evaluate((sample) => {
    const box = document.createElement('div');
    box.setAttribute('data-testid', 'cw-p25-sample');
    const p = document.createElement('p');
    p.textContent = sample;
    const code = document.createElement('code');
    code.textContent = sample;
    const pre = document.createElement('pre');
    pre.textContent = sample;
    box.append(p, code, pre);
    document.body.append(box);
  }, text);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function fontUrls(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => /\.(woff2?|ttf|otf)(\?|$)/.test(name)),
  );
}

const fileName = (url: string) => new URL(url).pathname.split('/').pop() ?? url;

test.describe('CW-P25 yazı tipi teslimi', () => {
  test('CW-P25-A: Save-Data açık ve dil ru-RU iken Kiril yedek yazı tipi inmez', async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: 'ru-RU' });
    try {
      await turnSaveDataOn(context);
      const page = await context.newPage();
      await openWithText(page, 'Привет, мир. Отчёт готов.');

      const fonts = (await fontUrls(page)).map(fileName);
      expect(fonts.filter((name) => /cyrillic/i.test(name))).toEqual([]);
      // Only Outfit may download in reduced-data mode.
      expect(fonts.filter((name) => !/^outfit-/i.test(name))).toEqual([]);
      await expect(page.locator('html')).toHaveAttribute('data-reduced-data', '');
      // Code text falls back to the system monospace font.
      const codeFamily = await page
        .getByTestId('cw-p25-sample')
        .locator('code')
        .evaluate((el) => getComputedStyle(el).fontFamily);
      expect(codeFamily).not.toContain('JetBrains');
    } finally {
      await context.close();
    }
  });

  test('CW-P25-B: dil ja-JP iken ilk açılışta 1 MB üzerinde yazı tipi dosyası inmez', async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: 'ja-JP' });
    try {
      const page = await context.newPage();
      await openWithText(page, '日本語のテキストを表示します。報告書は完成しました。');

      // The text font has Japanese system fonts after Outfit; no CJK web font is declared.
      await expect(page.locator('html')).toHaveAttribute('data-font-script', 'ja');
      const bodyFamily = await page
        .getByTestId('cw-p25-sample')
        .locator('p')
        .evaluate((el) => getComputedStyle(el).fontFamily);
      expect(bodyFamily).toContain('Outfit');
      expect(bodyFamily).toContain('Hiragino Sans');

      const urls = await fontUrls(page);
      expect(urls.map(fileName).filter((name) => /cjk|jp|japanese|noto/i.test(name))).toEqual([]);
      for (const url of urls) {
        const response = await page.request.get(url);
        const bytes = (await response.body()).byteLength;
        expect(bytes, `${fileName(url)} ${bytes} bayt`).toBeLessThanOrEqual(ONE_MB);
      }
    } finally {
      await context.close();
    }
  });

  test('normal kipte kod yazı tipi parça parça iner ve Kiril parçası yalnız gerekince iner', async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: 'ru-RU' });
    try {
      const page = await context.newPage();
      await openWithText(page, 'Привет, мир.');
      await expect(page.locator('html')).not.toHaveAttribute('data-reduced-data', /.*/);
      const fonts = (await fontUrls(page)).map(fileName);
      // The code font comes in unicode-range parts: no Greek or Vietnamese part for Russian text.
      expect(fonts.some((name) => /^jetbrains-mono-cyrillic-400/.test(name))).toBe(true);
      expect(fonts.filter((name) => /greek|vietnamese/.test(name))).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
