import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';

import { readFileSync } from 'node:fs';

import * as mockFixtures from '../../../mocks/fixtures';
import { MOCK_SCENARIO_KEY } from '../../../mocks/scenarios';
import { moduleRegistrations } from '../../../modules/registry';
import * as shellSample from '../../../shell/sampleData';
import { PSEUDO_LOCALES, PSEUDO_MARKERS, PSEUDO_PARAM, findEmbeddedText } from '../messages/pseudo';

/**
 * Pseudo locale check (IC-15, AJA-4042). A pseudo locale is an artificial language for finding
 * untranslated text. It makes text longer and changes the letters.
 * The harness page takes every text from the message catalogue. The main screens are opened too.
 * Acceptance starts at 320 CSS px. Firefox is not run.
 */
const HARNESS = '/src/app/locale/harness/';
const LTR = PSEUDO_LOCALES.ltr;
const RTL = PSEUDO_LOCALES.rtl;

const withPseudo = (path: string, tag: string, extra = '') =>
  `${path}${path.includes('?') ? '&' : '?'}${PSEUDO_PARAM}=${tag}${extra}`;

/**
 * Visible text of the page: text nodes and the attributes a reader sees or hears.
 * Text inside `translate="no"` is not a message: it is the product name or a logo letter.
 * A `span` in another `lang` is skipped: the language list writes each language’s name in that language.
 */
async function visibleTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const shown = (el: Element) => el.getClientRects().length > 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, noscript, [translate="no"], span[lang]'))
        continue;
      if (shown(parent)) out.push(node.textContent ?? '');
    }
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!shown(el) || el.closest('[translate="no"], span[lang]')) continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(name);
        if (value) out.push(value);
      }
    }
    return out;
  });
}

/** Horizontal overflow in px: the document, boxes outside the screen and text wider than its box. */
async function overflow(page: Page): Promise<{ worst: number; offenders: string[] }> {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    let worst = document.documentElement.scrollWidth - limit;
    const offenders: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('main *'))) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const outside = Math.max(box.right - limit, -box.left);
      const inner = el.scrollWidth - el.clientWidth;
      const amount = Math.max(outside, el.clientWidth > 0 ? inner - 1 : 0);
      if (amount > 0.5) offenders.push(`${el.tagName.toLowerCase()} ${amount.toFixed(1)}px`);
      worst = Math.max(worst, amount);
    }
    return { worst: Math.round(worst * 100) / 100, offenders: offenders.slice(0, 8) };
  });
}

async function pageOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe('pseudo locale harness', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('2. every text is pseudo text; no embedded text is left', async ({ page }) => {
    await page.goto(withPseudo(HARNESS, LTR.tag));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(PSEUDO_MARKERS.open);
    const texts = await visibleTexts(page);
    expect(texts.filter((text) => text.includes(PSEUDO_MARKERS.open)).length).toBeGreaterThan(8);
    expect(findEmbeddedText(texts)).toEqual([]);
  });

  test('2. an embedded text is caught (negative control)', async ({ page }) => {
    await page.goto(withPseudo(HARNESS, LTR.tag, '&embedded=1'));
    await expect(page.getByTestId('embedded')).toBeVisible();
    expect(findEmbeddedText(await visibleTexts(page))).toEqual(['Embedded text']);
  });

  test('without the pseudo locale the page shows the en-GB text', async ({ page }) => {
    await page.goto(HARNESS);
    await expect(page.getByRole('button', { name: 'Search the menu' })).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('dir', 'rtl');
  });

  for (const locale of [LTR, RTL]) {
    test(`3. longer text does not overflow sideways (${locale.dir})`, async ({ page }) => {
      await page.goto(withPseudo(HARNESS, locale.tag));
      await expect(page.getByRole('heading', { level: 1 })).toContainText(PSEUDO_MARKERS.open);
      const result = await overflow(page);
      expect(result.worst, result.offenders.join('; ')).toBeLessThanOrEqual(0);
    });
  }

  test('4. the right-to-left pseudo locale turns the page to rtl', async ({ page }) => {
    await page.goto(withPseudo(HARNESS, RTL.tag));
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', RTL.tag);
    expect(findEmbeddedText(await visibleTexts(page))).toEqual([]);
    // The first cell of a row starts at the right edge in a right-to-left page.
    const cells = page.getByRole('columnheader');
    const first = await cells.nth(0).boundingBox();
    const second = await cells.nth(1).boundingBox();
    expect(first?.x ?? 0).toBeGreaterThan(second?.x ?? Number.POSITIVE_INFINITY);
  });

  test('4. the left-to-right pseudo locale keeps the page ltr', async ({ page }) => {
    await page.goto(withPseudo(HARNESS, LTR.tag));
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', LTR.tag);
  });
});

/** Every string inside a value: an object, a list or a plain string. */
function stringsOf(value: unknown, seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') return [value.trim()];
  if (!value || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  return Object.values(value).flatMap((item) => stringsOf(item, seen));
}

/**
 * Text the shell shows but does not own. The shell screen may show it unmarked (CW-P2).
 * The list is built from its sources, so new shell text is not hidden by it.
 */
const NOT_SHELL_TEXT = new Set([
  // Module names come from the module registry. Modules move to the catalogue in their own work.
  ...moduleRegistrations.flatMap((module) => [module.label.en, module.label.tr]),
  // Sample data of the demo shell and data of the mock server: names, notes, groups and e-mail.
  ...stringsOf(shellSample),
  ...stringsOf(mockFixtures),
  // The sample data notice belongs to the mock server (`src/mocks/messages.json`).
  ...stringsOf(
    JSON.parse(readFileSync(new URL('../../../mocks/messages.json', import.meta.url), 'utf8')),
  ),
  // The language button keeps its own text table. It must stay readable when a catalogue fails.
  'Language',
  'Dil',
  // The AI Studio menu label belongs to the AI Studio work (`src/shell/routes.ts`, `aiStudioRoute`).
  'AI Studio',
  // Labels that antd writes inside its icons and number field.
  'up',
  'down',
  'arrow-up',
  'Increase Value',
  'Decrease Value',
]);

/**
 * Main screens in the pseudo locale. The screens must open, follow the direction and not overflow sideways.
 * - `catalogText: true`: every text comes from the catalogue. An embedded text fails the test (CW-P2).
 * - `catalogText: false`: some text is not in the catalogue yet (`scripts/ui-text-gate.allow.json`).
 *   That text stays unchanged and stands out; it is reported, not failed.
 * - `pseudoText`: at least one pseudo text must be visible.
 */
interface Screen {
  name: string;
  path: string;
  scenario: string | null;
  ready: (page: Page) => Locator;
  catalogText: boolean;
  pseudoText: boolean;
  /** Text the screen shows but does not own. It is reported, not failed. */
  notOwned?: ReadonlySet<string>;
}

const SCREENS: readonly Screen[] = [
  {
    name: 'sign-in',
    path: '/panel',
    scenario: 'oturum-kapali',
    ready: (page) => page.getByRole('heading', { name: 'Oturum açın' }),
    catalogText: false,
    pseudoText: false,
  },
  {
    name: 'shell',
    path: '/_demo/shell',
    scenario: null,
    ready: (page) => page.getByRole('heading', { level: 1 }),
    catalogText: true,
    pseudoText: true,
    notOwned: NOT_SHELL_TEXT,
  },
  {
    name: 'controls',
    path: '/_demo/controls',
    scenario: null,
    ready: (page) => page.getByTestId('checkbox'),
    catalogText: false,
    pseudoText: true,
  },
  {
    name: 'generated surfaces',
    path: '/_demo/genui',
    scenario: null,
    ready: (page) => page.getByRole('heading', { name: 'Yapay zekâ yüzeyleri' }),
    catalogText: false,
    pseudoText: true,
  },
];

test.describe('main screens in the pseudo locale', () => {
  for (const screen of SCREENS) {
    for (const locale of [LTR, RTL]) {
      test(`${screen.name} opens in ${locale.dir} and does not overflow`, async ({
        page,
      }, testInfo) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        if (screen.scenario)
          await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
            MOCK_SCENARIO_KEY,
            screen.scenario,
          ] as const);
        await page.goto(withPseudo(screen.path, locale.tag));
        await expect(screen.ready(page).first()).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('dir', locale.dir);
        expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

        const texts = await visibleTexts(page);
        const pseudo = texts.filter((text) => text.includes(PSEUDO_MARKERS.open));
        const embedded = findEmbeddedText(texts);
        const owned = embedded.filter((text) => !screen.notOwned?.has(text));
        if (screen.pseudoText) expect(pseudo.length).toBeGreaterThan(0);
        if (screen.catalogText) expect(owned).toEqual([]);
        testInfo.annotations.push({
          type: 'embedded text',
          description: `${embedded.length} text(s) not from the catalogue (${owned.length} owned by the screen), ${pseudo.length} pseudo text(s)`,
        });
      });
    }
  }
});
