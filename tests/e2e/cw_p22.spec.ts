import { expect, test, type Page, type TestInfo } from '../setup/playwright-fixtures';

import {
  PSEUDO_LOCALES,
  PSEUDO_MARKERS,
  PSEUDO_PARAM,
  findEmbeddedText,
} from '../../src/app/locale/messages/pseudo';
import {
  applyPseudoLocale,
  expectNoProblems,
  findClippedButtons,
  findSmallTargets,
  settle,
  type PseudoMode,
} from '../../src/testing/gilt/playwright';

/**
 * CW-P22: critical journeys in the target languages, with screenshots.
 * Source: the GILT list of Saturday 26 December 2026, list 1, sets 3 and 7.
 *
 * Four journeys: sign-in, adding a record, invoice and settings.
 * Each journey runs in the two panel languages: Turkish and British English. The root config runs it at 320, 360, 375 and 390 CSS px,
 * on a landscape phone, a tablet and a desktop, in Chromium and WebKit. Firefox is not run.
 * Each run checks clipped buttons, small touch targets and sideways overflow, and attaches a screenshot.
 *
 * Stable environment: fixed clock, fixed time zone, light theme, reduced motion, hidden caret.
 * Reference images are compared only with `CW_P22_VISUAL=1`. The implementer never approves a
 * reference alone: a reviewer approves the new image in the pull request (GILT list, set 7).
 * Real device checks are not part of this test.
 */

/** The mock server reads these keys from session storage on start (`src/mocks`). */
const MOCK_SCENARIO_KEY = 'atonota.mock-senaryo';
const MOCK_LANGUAGE_KEY = 'atonota.mock-dil';

/**
 * Sideways overflow in px: the document width and boxes outside the screen, like
 * `tests/e2e/tasma.spec.ts`. Table scroll boxes scroll inside; their content is not counted.
 * Text cut inside a button is the job of `findClippedButtons`.
 */
async function overflow(page: Page): Promise<{ worst: number; offenders: string[] }> {
  return page.evaluate(() => {
    // The touch target layer (::after) is not content; it is disabled during measurement.
    const probe = document.createElement('style');
    probe.textContent = '.hit::after { display: none !important; }';
    document.head.appendChild(probe);
    const limit = document.documentElement.clientWidth;
    let worst = document.documentElement.scrollWidth - limit;
    const offenders: string[] = [];
    const all = Array.from(document.body.querySelectorAll<HTMLElement>('*'));
    // A fixed layer (for example the closed help panel) waits outside the screen on purpose.
    // It cannot make the page scroll sideways, so it is not counted.
    const fixed = all.filter((el) => getComputedStyle(el).position === 'fixed');
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (fixed.some((layer) => layer.contains(el))) continue;
      // A screen reader only box (clipped to nothing) is not seen and cannot scroll the page.
      const style = getComputedStyle(el);
      if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') continue;
      // A table scrolls inside its own box: `[data-scroll-x]` or the antd table content box.
      const scroller = el.closest('[data-scroll-x], .ant-table-content, .ant-table-body');
      if (scroller && scroller !== el) continue;
      const outside = Math.max(r.right - limit, -r.left);
      if (outside > 0.5)
        offenders.push(`${el.tagName.toLowerCase()} box ${outside.toFixed(1)}px outside`);
      worst = Math.max(worst, outside);
    }
    probe.remove();
    return { worst: Math.round(worst * 100) / 100, offenders: offenders.slice(0, 8) };
  });
}

/** The panel offers only English and Turkish, so the journeys run only in these languages. */
const LOCALES = ['tr-TR', 'en-GB'] as const;
type Locale = (typeof LOCALES)[number];

/**
 * Catalogue state of a journey's main screen.
 * `done`: every text comes from the message catalogue. Embedded text fails the test.
 * `pending`: a catalogue task is still open. Embedded text is reported.
 * When a pending screen shows no embedded text, the test fails and asks to mark it `done`.
 * So the check turns strict as soon as the catalogue task ends.
 */
type Catalogue = { status: 'done' } | { status: 'pending'; task: string };

interface Journey {
  id: 'sign-in' | 'record' | 'invoice' | 'settings';
  /** Address of the screen. `locale` is added for screens that take the language from the address. */
  path: string;
  /** Mock server scenario. */
  scenario?: string;
  /** True when the screen follows the profile language. Sign-in runs before the profile is known. */
  followsProfile: boolean;
  /** Query parameter that gives the screen its language (test pages). */
  localeParam?: 'locale' | 'lang';
  /** The part of the page that is the main screen. */
  main: string;
  catalogue: Catalogue;
}

const JOURNEYS: readonly Journey[] = [
  {
    id: 'sign-in',
    path: '/panel',
    scenario: 'oturum-kapali',
    followsProfile: false,
    main: 'main',
    catalogue: { status: 'pending', task: 'CW-P2' },
  },
  {
    id: 'record',
    path: '/src/views/record/harness/?scenario=new',
    followsProfile: true,
    localeParam: 'locale',
    main: 'main',
    catalogue: { status: 'pending', task: 'CW-P5' },
  },
  {
    id: 'invoice',
    path: '/_demo/billing',
    followsProfile: true,
    localeParam: 'lang',
    main: 'main',
    catalogue: { status: 'pending', task: 'CW-P4' },
  },
  {
    id: 'settings',
    path: '/settings',
    followsProfile: true,
    main: 'main',
    catalogue: { status: 'pending', task: 'CW-P3' },
  },
];

const journey = (id: Journey['id']): Journey => {
  const found = JOURNEYS.find((j) => j.id === id);
  if (!found) throw new Error(`Unknown journey: ${id}`);
  return found;
};

const FIXED_TIME = new Date('2026-12-26T09:00:00Z');

// Width alone does not mean touch. The touch target rule is the same on every device,
// as in `src/testing/gilt/e2e/gilt-tool.spec.ts`. `hasTouch` also turns on `any-pointer: coarse`.
test.use({ timezoneId: 'Europe/Istanbul', colorScheme: 'light', hasTouch: true });
// Each run opens a screen, takes a screenshot and measures every button. A full parallel run is slow.
test.describe.configure({ timeout: 90_000 });

function address(j: Journey, locale: Locale | null, extra: Record<string, string> = {}): string {
  const url = new URL(j.path, 'http://x');
  if (locale && j.localeParam) url.searchParams.set(j.localeParam, locale);
  for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
  return `${url.pathname}${url.search}`;
}

/** Opens a journey's screen in a language and waits until it is ready and still. */
async function open(
  page: Page,
  j: Journey,
  locale: Locale | null,
  extra: Record<string, string> = {},
): Promise<void> {
  await page.clock.setFixedTime(FIXED_TIME);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.addInitScript(
    ([languageKey, language, scenarioKey, scenario]) => {
      if (language) sessionStorage.setItem(languageKey, language);
      if (scenario) sessionStorage.setItem(scenarioKey, scenario);
    },
    [MOCK_LANGUAGE_KEY, locale ?? '', MOCK_SCENARIO_KEY, j.scenario ?? ''] as const,
  );
  await page.goto(address(j, locale, extra));
  // The e2e build starts the mock server first. Under a full parallel run this can take a while.
  await expect(page.locator(j.main).getByRole('heading').first()).toBeVisible({ timeout: 45_000 });
  if (locale) {
    const expected = j.followsProfile ? locale : 'en-GB';
    await expect(page.locator('html')).toHaveAttribute('data-locale', expected);
  }
  await settle(page);
}

async function screenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const shot = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
  await testInfo.attach(name, { body: shot, contentType: 'image/png' });
  if (process.env['CW_P22_VISUAL'] === '1') {
    await expect(page).toHaveScreenshot(`${name}.png`, {
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.01,
    });
  }
}

/** Clipped buttons, small touch targets and sideways overflow. Every problem fails the test. */
async function expectReadable(page: Page, testInfo: TestInfo): Promise<void> {
  await expectNoProblems(page, testInfo, 'clipping', await findClippedButtons(page));
  await expectNoProblems(page, testInfo, 'touch', await findSmallTargets(page));
  const result = await overflow(page);
  expect(result.worst, result.offenders.join('; ')).toBeLessThanOrEqual(0);
}

/** Visible text of the main screen: text nodes and the attributes a reader sees or hears. */
async function visibleTexts(page: Page, scope: string): Promise<string[]> {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope) ?? document.body;
    const out: string[] = [];
    const shown = (el: Element) => el.getClientRects().length > 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, noscript, [translate="no"]')) continue;
      if (shown(parent)) out.push(node.textContent ?? '');
    }
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (!shown(el) || el.closest('[translate="no"]')) continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(name);
        if (value) out.push(value);
      }
    }
    return out;
  }, scope);
}

export interface CatalogueResult {
  embedded: string[];
  /** The reason the test fails. `null` when the test passes. */
  failure: string | null;
}

/** Applies the catalogue rule of a journey to the visible text in the pseudo locale. */
export function catalogueGate(j: Journey, texts: readonly string[]): CatalogueResult {
  const embedded = findEmbeddedText(texts);
  if (j.catalogue.status === 'done') {
    return {
      embedded,
      failure: embedded.length
        ? `${j.id}: ${embedded.length} embedded text(s) not from the catalogue: ${embedded.join(' | ')}`
        : null,
    };
  }
  return {
    embedded,
    failure: embedded.length
      ? null
      : `${j.id}: no embedded text is left. ${j.catalogue.task} is done; mark the journey "done".`,
  };
}

test.describe('CW-P22 critical journeys in the target languages', () => {
  for (const j of JOURNEYS) {
    for (const locale of LOCALES) {
      test(`${j.id} in ${locale}: no clipped button, small target or overflow`, async ({
        page,
      }, testInfo) => {
        await open(page, j, locale);
        await screenshot(page, testInfo, `${j.id}-${locale}`);
        await expectReadable(page, testInfo);
      });
    }
  }
});

const STRESS: readonly { mode: PseudoMode; name: string }[] = [
  { mode: 'locale', name: 'pseudoLong 35–45 %' },
  { mode: 'german', name: 'German compound' },
];

test.describe('CW-P22 longer text on the critical journeys', () => {
  for (const j of JOURNEYS) {
    for (const stress of STRESS) {
      test(`${j.id}: ${stress.name} keeps every button readable`, async ({ page }, testInfo) => {
        await open(page, j, 'en-GB');
        await applyPseudoLocale(page, stress.mode, { scope: j.main });
        await settle(page);
        await screenshot(page, testInfo, `${j.id}-${stress.mode}`);
        await expectNoProblems(
          page,
          testInfo,
          'clipping',
          await findClippedButtons(page, { scope: j.main }),
        );
        // The German compound is one word of 27 letters. A heading may not break inside a word,
        // so at 320 CSS px only the buttons are measured. The 35–45 % text must not overflow at all.
        if (stress.mode === 'locale') {
          const result = await overflow(page);
          expect(result.worst, result.offenders.join('; ')).toBeLessThanOrEqual(0);
        }
      });
    }
  }
});

test('settings: a long chosen option shrinks into the screen, not out of it', async ({
  page,
}, testInfo) => {
  await open(page, journey('settings'), 'en-GB');
  // A list keeps its chosen text on one line. Its column must still shrink to the screen.
  const chosen = page.locator('main .ant-select-selection-item');
  await expect(chosen.first()).toBeVisible();
  // Every list on the screen gets the long text, for example the density list (CW-P26).
  await chosen.evaluateAll((items) => {
    for (const el of items)
      el.textContent = 'Ehrenamtlichenkoordinationsbeauftragte '.repeat(3).trim();
  });
  await settle(page);
  await screenshot(page, testInfo, 'settings-long-option');
  const result = await overflow(page);
  expect(result.worst, result.offenders.join('; ')).toBeLessThanOrEqual(0);
});

test.describe('CW-P22 pseudo locale on the main screens', () => {
  for (const j of JOURNEYS) {
    test(`${j.id}: catalogue rule (${j.catalogue.status})`, async ({ page }, testInfo) => {
      await open(page, j, null, { [PSEUDO_PARAM]: PSEUDO_LOCALES.ltr.tag });
      const texts = await visibleTexts(page, j.main);
      const result = catalogueGate(j, texts);
      testInfo.annotations.push({
        type: 'embedded text',
        description: `${result.embedded.length} text(s) not from the catalogue, ${
          texts.filter((t) => t.includes(PSEUDO_MARKERS.open)).length
        } pseudo text(s)`,
      });
      expect(result.failure).toBeNull();
    });
  }
});

test.describe('CW-P22 negative controls', () => {
  for (const locale of LOCALES) {
    test(`CW-P22-A ${locale} invoice at 320 CSS px: no clipped button and no sideways overflow`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await open(page, journey('invoice'), locale);
      await screenshot(page, testInfo, `cw-p22-a-invoice-${locale}-320`);
      expect(await findClippedButtons(page)).toEqual([]);
      const result = await overflow(page);
      expect(result.worst, result.offenders.join('; ')).toBeLessThanOrEqual(0);
    });
  }

  test('CW-P22-B a button with a fixed pixel width is found clipped in tr-TR', async ({
    page,
  }, testInfo) => {
    await open(page, journey('invoice'), 'tr-TR');
    expect(await findClippedButtons(page)).toEqual([]);
    // The fault on purpose: one button gets a fixed width that its label does not fit.
    const button = page.locator('main button:visible').first();
    await expect(button).toBeVisible();
    await button.evaluate((el) => {
      el.style.width = '40px';
      el.style.minWidth = '0';
      el.style.overflow = 'hidden';
      el.style.whiteSpace = 'nowrap';
    });
    await settle(page);
    const problems = await findClippedButtons(page);
    expect(problems.length).toBeGreaterThan(0);
    const error = await expectNoProblems(page, testInfo, 'clipping', problems).catch(
      (e: unknown) => e,
    );
    expect(String(error)).toContain('clipping check failed');
  });

  test('CW-P22-C an embedded text on a main screen fails the pseudo locale check', async ({
    page,
  }) => {
    const done: Journey = { ...journey('settings'), catalogue: { status: 'done' } };
    await open(page, done, null, { [PSEUDO_PARAM]: PSEUDO_LOCALES.ltr.tag });
    const before = catalogueGate(done, ['⟦Šàṽé ö⟧']);
    expect(before.failure).toBeNull();
    // The fault on purpose: a text written into the screen, not taken from the catalogue.
    await page.evaluate((scope) => {
      const p = document.createElement('p');
      p.textContent = 'Embedded text';
      document.querySelector(scope)?.append(p);
    }, done.main);
    const texts = await visibleTexts(page, done.main);
    expect(texts).toContain('Embedded text');
    const result = catalogueGate(done, texts);
    expect(result.embedded).toContain('Embedded text');
    expect(result.failure).toContain('Embedded text');
  });
});
