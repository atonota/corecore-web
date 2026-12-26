import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

import { findEmbeddedText, PSEUDO_MARKERS } from '@/app/locale/messages/pseudo';
import { sampleCollection } from '@/mocks/fixtures';
import { sampleDefinition, sampleSavedViews } from '@/views/collection/sample';

/**
 * CW-P5: list view text comes from the shared catalogue. The source text is English.
 * Firefox is not run. Acceptance starts at 320 CSS px.
 */
const preview = '/src/views/collection/preview/';

/**
 * Record data is not screen text. It stays unchanged in the pseudo language.
 * Example: the record title and the field labels of the sample list.
 */
const DATA = new Set<string>([
  sampleDefinition.label,
  ...sampleDefinition.columns.flatMap((field) => [
    field.label,
    ...field.choices.map((choice) => choice.label),
  ]),
  ...sampleSavedViews.map((view) => view.label),
  ...sampleCollection.flatMap((row) => [row.name, row.title, row.status]),
]);

/** Visible text inside the collection: text nodes and the attributes a reader sees or hears. */
async function collectionTexts(page: Page): Promise<string[]> {
  return page.locator('.collection').evaluate((root) => {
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
      if (!shown(el) && el.tagName !== 'CAPTION') continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(name);
        if (value) out.push(value);
      }
    }
    for (const caption of Array.from(root.querySelectorAll('caption')))
      out.push(caption.textContent ?? '');
    return out;
  });
}

function unmarked(texts: readonly string[]): string[] {
  return findEmbeddedText(texts).filter((text) => !DATA.has(text));
}

test.describe('CW-P5-A: en-GB shows the collection in English', () => {
  test('table, Kanban and Gantt views', async ({ page }) => {
    await page.goto(preview + '?lang=en-GB&experimentalViews=1');
    await expect(page.getByText('ORNEK-0001', { exact: true }).first()).toBeVisible();
    await expect(page.locator('.collection-eyebrow')).toHaveText('Records');
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeVisible();
    await expect(page.getByText('Page 1.', { exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Record pages' })).toBeVisible();

    await page.goto(preview + '?lang=en-GB&experimentalViews=1&view=kanban');
    await expect(page.getByText('Records on this page are grouped by status.')).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Açık \(\d+\)$/ })).toBeVisible();

    await page.goto(preview + '?lang=en-GB&experimentalViews=1&view=gantt');
    await expect(
      page.getByText('No start and end fields are defined for this view.'),
    ).toBeVisible();
  });
});

test.describe('CW-P5-B: counted text in en-GB', () => {
  test('1 record and 5 records', async ({ page }) => {
    await page.goto(preview + '?lang=en-GB');
    await expect(page.getByText('ORNEK-0001', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Select ORNEK-0001' }).check();
    await expect(page.getByText('1 record selected', { exact: true })).toBeVisible();
    for (const index of [2, 3, 4, 5])
      await page.getByRole('checkbox', { name: `Select ORNEK-000${index}` }).check();
    await expect(page.getByText('5 records selected', { exact: true })).toBeVisible();
  });
});

test.describe('CW-P5-C: no unmarked text in the pseudo language', () => {
  for (const view of ['table', 'kanban', 'pivot', 'report', 'gantt', 'timesheet'] as const) {
    test(`${view} view`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${preview}?pseudo=en-XA&experimentalViews=1&view=${view}`);
      await expect(page.locator('.collection-eyebrow')).toContainText(PSEUDO_MARKERS.open);
      await expect(page.locator('[aria-busy="false"]')).toBeVisible();
      // On a phone the filter and sort areas are closed. Open them so their text is checked too.
      const closed = page.locator('.collection-listbar [aria-expanded="false"]');
      while ((await closed.count()) > 0) await closed.first().click();
      const texts = await collectionTexts(page);
      expect(texts.filter((text) => text.includes(PSEUDO_MARKERS.open)).length).toBeGreaterThan(8);
      expect(unmarked(texts)).toEqual([]);
    });
  }
});
