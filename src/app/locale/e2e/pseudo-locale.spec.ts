import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

import { MOCK_SCENARIO_KEY } from '../../../mocks/scenarios';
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

/** Visible text of the page: text nodes and the attributes a reader sees or hears. */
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

/**
 * Main screens in the pseudo locale. Most of their text is not in the catalogue yet
 * (`scripts/ui-text-gate.allow.json`). That text stays unchanged and stands out; it is reported, not failed.
 * The screens must open, follow the direction and not overflow sideways.
 */
const SCREENS = [
  {
    name: 'sign-in',
    path: '/panel',
    scenario: 'oturum-kapali',
    ready: { role: 'heading', name: 'Oturum açın' },
    catalogText: false,
  },
  {
    name: 'controls',
    path: '/_demo/controls',
    scenario: null,
    ready: { role: 'button', name: 'İşlemler' },
    catalogText: true,
  },
  {
    name: 'generated surfaces',
    path: '/_demo/genui',
    scenario: null,
    ready: { role: 'heading', name: 'Yapay zekâ yüzeyleri' },
    catalogText: true,
  },
] as const;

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
        await expect(
          page.getByRole(screen.ready.role, { name: screen.ready.name }).first(),
        ).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('dir', locale.dir);
        expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

        const texts = await visibleTexts(page);
        const pseudo = texts.filter((text) => text.includes(PSEUDO_MARKERS.open));
        if (screen.catalogText) expect(pseudo.length).toBeGreaterThan(0);
        testInfo.annotations.push({
          type: 'embedded text',
          description: `${findEmbeddedText(texts).length} text(s) not from the catalogue, ${pseudo.length} pseudo text(s)`,
        });
      });
    }
  }
});
