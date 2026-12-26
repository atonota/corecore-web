import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

import { findEmbeddedText, PSEUDO_MARKERS } from '@/app/locale/messages/pseudo';
import { HARNESS_META, HARNESS_RECORD } from '@/views/record/harness/expenseFixture';

/**
 * CW-P5: record view text comes from the shared catalogue. The source text is English.
 * Firefox is not run. Acceptance starts at 320 CSS px.
 */
const HARNESS = '/src/views/record/harness/';

/** Every string of a value. The record data stays unchanged in the pseudo language. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

/** Record data: field labels, options and values of the sample expense claim. */
const DATA = new Set([...strings(HARNESS_META), ...strings(HARNESS_RECORD)]);

/** A currency code is data, not text to translate. Example: `TRY`. */
const CURRENCY = /^[A-Z]{3}$/;

async function recordTexts(page: Page): Promise<string[]> {
  return page.locator('.rv-root').evaluate((root) => {
    const out: string[] = [];
    const shown = (el: Element) => el.getClientRects().length > 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent && shown(parent)) out.push(node.textContent ?? '');
    }
    // Ant Design writes its own attributes: icon names ("down") and fixed control labels.
    // They do not come from the app catalogue, so they are not checked here.
    const library = '.anticon, .ant-input-number-handler, .ant-segmented';
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.closest(library)) continue;
      if (!shown(el)) continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(name);
        if (value) out.push(value);
      }
    }
    return out;
  });
}

test.describe('CW-P5-A: the record screen is English in en', () => {
  test('save bar and actions are English', async ({ page }) => {
    await page.goto(HARNESS + '?lang=en');
    await expect(page.getByRole('heading', { level: 1, name: 'Örnek Kişi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
    await expect(page.getByText('Up to date', { exact: true })).toBeVisible();
  });
});

test.describe('CW-P5-C: no unmarked text on the record screen in the pseudo language', () => {
  test('record form', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HARNESS + '?pseudo=en-XA');
    await expect(page.getByRole('heading', { level: 1, name: 'Örnek Kişi' })).toBeVisible();
    const texts = await recordTexts(page);
    expect(texts.filter((text) => text.includes(PSEUDO_MARKERS.open)).length).toBeGreaterThan(3);
    expect(
      findEmbeddedText(texts).filter((text) => !DATA.has(text) && !CURRENCY.test(text)),
    ).toEqual([]);
  });
});
