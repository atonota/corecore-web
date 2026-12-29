/**
 * The English interface shows no Turkish shell text in a real browser. The unit test covers more
 * states with English data (`src/shell/shell-language.test.tsx`). Here the whole app runs, the text
 * must fit at 320 px, and the language changes without a reload.
 *
 * The mock server's records and the shell's sample menu are Turkish data, not interface text. They
 * are the only allowed Turkish text.
 */
import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { collectTexts, TEXT_ATTRIBUTES, turkishWords } from '../../../tests/setup/turkish-text';
import * as sampleData from '../sampleData';

const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const FIRST_LOAD = { timeout: 30_000 };

/** Every text of the shell's sample menu, for example an agent name. Only a whole text counts. */
function sampleTexts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(sampleTexts) : [];
}
const SHELL_SAMPLE = new Set(sampleTexts(Object.values(sampleData)));

/**
 * Names the mock server sends inside a sentence, for example "Search Örnek Kayıt...". The name goes
 * and the rest of the sentence is still checked. The last one is the name a person gave a saved view.
 * lang-ok: the example is a sample record name.
 */
const MOCK_NAMES =
  /(?:Gizli )?Örnek Kayıt|Örnek (?:başlık|veri \d+(?: için açıklama)?)|(?:İlgili|Kaynak|Gizli) kayıt|Açıklama|İkinci satır|ORNEK-\d+|Başlığa göre tersten/g;
/** The mock server's module name. */
const MOCK_MODULE = 'Örnek';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function open(page: Page, path: string, language: 'en' | 'tr' = 'en') {
  if (language === 'en')
    await page.addInitScript(() => sessionStorage.setItem('atonota.mock-senaryo', 'dil-en'));
  await page.goto(path);
  await expect(page.locator('.shell')).toBeVisible(FIRST_LOAD);
  await expect(page.locator('html')).toHaveAttribute('lang', language === 'en' ? 'en-GB' : 'tr-TR');
}

async function turkishTexts(page: Page) {
  const texts = await page.locator('body').evaluate(collectTexts, TEXT_ATTRIBUTES);
  expect(texts.length).toBeGreaterThan(5);
  return texts.filter(
    (text) =>
      !SHELL_SAMPLE.has(text) &&
      text !== MOCK_MODULE &&
      turkishWords(text.replace(MOCK_NAMES, '')).length > 0,
  );
}

/** No Turkish text, no sideways page scroll, and no shell control that cuts its text. */
async function expectEnglish(page: Page) {
  expect(await turkishTexts(page)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/**
 * The text of each control stays inside its box and the box is on the screen. The text itself is
 * measured, because the invisible touch layer of a button is wider than the button.
 */
async function expectFits(page: Page, target: Locator) {
  await expect(target.first()).toBeVisible();
  // The drawer and the panels slide in.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished.catch(() => undefined)),
    ).then(() => undefined),
  );
  const boxes = await target.evaluateAll((elements) =>
    elements.map((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const out = Math.max(box.left - text.left, text.right - box.right, text.bottom - box.bottom);
      return {
        name: element.textContent,
        fits: out <= 1,
        onScreen: Math.floor(box.left) >= 0 && Math.floor(box.right) <= window.innerWidth,
      };
    }),
  );
  expect(boxes.filter((box) => !box.fits || !box.onScreen)).toEqual([]);
}

async function openMenu(page: Page) {
  if (!isCompact(page)) return;
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
}

test.describe('English shell', () => {
  test('record list, its sort list and the bottom bar', async ({ page }) => {
    await open(page, LIST);
    await expect(page.getByText('ORNEK-0001').first()).toBeVisible(FIRST_LOAD);
    await expectEnglish(page);
    await expectFits(page, page.locator('.shell-help-tab'));
    if (isCompact(page)) {
      const bar = page.getByRole('navigation', { name: 'Bottom menu' });
      await expect(bar).toHaveText('PendingSearchAssistantMenu');
      await expectFits(page, bar.locator('.shell-bar-item'));
    }
    // The list folds its sort fields by its own width. On a tablet the open sidebar makes it narrow too.
    const field = page.getByRole('combobox', { name: 'Sort field' });
    const sort = page.getByRole('button', { name: 'Sort', exact: true });
    await expect(sort.or(field).first()).toBeVisible();
    if (await sort.isVisible()) await sort.click();
    await page.locator('.ant-select').filter({ has: field }).click();
    await expect(page.getByRole('option', { name: 'Record', exact: true })).toBeAttached();
    await expectEnglish(page);
  });

  test('menu and command field', async ({ page }) => {
    await open(page, '/');
    await openMenu(page);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await expectEnglish(page);
    if (isCompact(page)) {
      await expectFits(page, page.locator('.shell-cmd .ant-segmented-item'));
      await page.locator('.shell-cmd .ant-segmented-item').filter({ hasText: 'Search' }).click();
      await expect(page.getByPlaceholder('Search records')).toBeVisible();
      await expectEnglish(page);
    }
  });

  test('assistant panel', async ({ page }) => {
    await open(page, LIST);
    await page.getByRole('button', { name: 'Assistant', exact: true }).first().click();
    await expect(page.locator('.shell-assist')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close assistant' })).toBeVisible();
    await expectEnglish(page);
    await expectFits(
      page,
      page.locator('.shell-assist-mode, .shell-assist-step h3, .shell-assist button'),
    );
    // A long tool name must not make a step wider than the panel.
    const wide = await page
      .locator('.shell-assist-step')
      .evaluateAll((steps) => steps.map((step) => step.scrollWidth - step.clientWidth));
    expect(Math.max(...wide)).toBeLessThanOrEqual(1);
  });

  test('help panel and help markers', async ({ page }) => {
    await open(page, `${LIST}/ORNEK-0001`);
    await page.locator('.shell-help-tab').click();
    const panel = page.locator('#shell-help');
    await expect(panel.getByRole('heading', { name: 'Page help' })).toBeVisible(FIRST_LOAD);
    await panel.getByRole('switch', { name: 'Self-service support mode' }).click();
    await expectEnglish(page);
    await panel.getByRole('button', { name: 'Close help' }).click();
    await expect(page.getByRole('button', { name: 'Help for this page' })).toBeVisible();
    await expectEnglish(page);
  });

  test('tour', async ({ page }) => {
    await open(page, '/_demo/tour');
    await expect(page.getByRole('dialog', { name: 'Tour: Tour demo' })).toBeVisible(FIRST_LOAD);
    await expectEnglish(page);
    await expectFits(page, page.locator('.tour-panel button'));
  });

  test('screen share', async ({ page }) => {
    await open(page, '/');
    await page.waitForFunction(() => '__cwScreenShare' in window);
    await page.evaluate(() =>
      (
        window as unknown as { __cwScreenShare: { session: { request(): void } } }
      ).__cwScreenShare.session.request(),
    );
    const band = page.getByRole('region', { name: 'Support session' });
    await expect(band).toBeVisible();
    await expectEnglish(page);
    await band.getByRole('button', { name: 'Approve sharing' }).click();
    await expect(band.getByRole('button', { name: 'Stop sharing' })).toBeVisible();
    await expectEnglish(page);
  });

  for (const [name, path] of [
    ['assistant page', '/asistan'],
    ['unknown page', '/_demo/none'],
  ] as const)
    test(name, async ({ page }) => {
      await open(page, path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible(FIRST_LOAD);
      await expectEnglish(page);
    });
});

test('the shell follows a language change without a reload, in both directions', async ({
  page,
}) => {
  await open(page, '/', 'tr');
  const compact = isCompact(page);
  const choose = async (option: string) => {
    await page.locator('.shell-lang .ant-select-selector').click();
    await page.locator('.ant-select-item-option', { hasText: option }).click();
  };
  if (compact) await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await expect(page.getByRole('navigation', { name: 'Ana gezinme' })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  await choose('English (UK)');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  if (compact) await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  await expect(page.locator('.shell-identity')).toContainText('ModeSearch');
  await expectEnglish(page);

  await choose('Türkçe');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
  await expect(page.getByRole('navigation', { name: 'Ana gezinme' })).toBeVisible();
  await expect(page.locator('.shell-identity')).toContainText('KipAra');
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
});

// One test per panel. Together they came close to the time limit on a slow machine.
const PANELS: [string, (page: Page) => readonly [Locator, Locator]][] = [
  [
    'menu',
    (page) => [
      page.getByRole('button', { name: 'Open menu' }),
      page.getByRole('dialog', { name: 'Menu' }),
    ],
  ],
  [
    'assistant',
    (page) => [
      page.getByRole('button', { name: 'Assistant', exact: true }),
      page.getByRole('dialog', { name: 'Assistant' }),
    ],
  ],
  ['help', (page) => [page.locator('.shell-help-tab'), page.getByRole('dialog', { name: 'Help' })]],
];
for (const [panel, locate] of PANELS) {
  test(`Tab, Shift+Tab and Escape work in the English ${panel}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await open(page, LIST);
    await expect(page.getByText('ORNEK-0001').first()).toBeVisible(FIRST_LOAD);
    const [opener, dialog] = locate(page);
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible(FIRST_LOAD);
    await expect
      .poll(() => dialog.evaluate((node) => node.contains(document.activeElement)))
      .toBe(true);
    // After the last control the focus leaves the page for the browser. Then the body is active.
    const behind = () =>
      dialog.evaluate((node) => {
        const active = document.activeElement;
        return active !== document.body && !node.contains(active);
      });
    for (const key of [...Array<string>(40).fill('Tab'), ...Array<string>(40).fill('Shift+Tab')]) {
      await page.keyboard.press(key);
      expect(await behind()).toBe(false);
    }
    // Escape is tried with the focus in the panel. The assistant panel listens only there.
    await dialog.getByRole('button').first().focus();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });
}
