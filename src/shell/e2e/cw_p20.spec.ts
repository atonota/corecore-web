import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * CW-P20: missing translation keys are counted, and a wrong translation is reported from the help panel.
 *
 * The `fince-dil` mock scenario enables Finnish and sets the sample user's language to `fi`.
 * The e2e build has a `fi-FI` test catalogue without three keys: both switch states and the
 * report button. The help panel shows all three, so these three keys fall back to `en-GB`.
 * The page close is simulated with a `pagehide` event. The page stays open, so the mock server
 * (which runs in the page) can still receive the beacon and the test can read what it got.
 * A real close is the same `pagehide` event with `persisted: false`.
 */
const SCENARIO_KEY = 'atonota.mock-senaryo';
const MISSING_PATH = '/api/method/platform_core.api.locale.record_missing_keys';
const REPORT_PATH = '/api/method/platform_core.api.help.report_translation';
const RECORD = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;
const EXPECTED_KEYS = [
  'controls.switch.status.off',
  'controls.switch.status.on',
  'help.translationReport.action',
];

// The shell is in English for every language without a shell catalogue, Finnish included.
const tab = (page: Page) => page.getByRole('button', { name: 'Help', exact: true });
const panel = (page: Page) => page.locator('#shell-help');
const reportButton = (page: Page) =>
  panel(page).getByRole('button', { name: 'Report a translation error' });

/** Reads what the mock server received. The GET exists only on the mock server. */
async function received<T>(page: Page, path: string): Promise<T[]> {
  return page.evaluate(async (url) => {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    return ((await response.json()) as { message: T[] }).message;
  }, path);
}

async function openInFinnish(page: Page, path: string) {
  await page.addInitScript((key) => sessionStorage.setItem(key, 'fince-dil'), SCENARIO_KEY);
  await page.goto(path);
  await tab(page).click();
  await expect(panel(page)).toBeVisible();
  // The button text falls back to English: the Finnish test catalogue has no such key.
  await expect(reportButton(page)).toBeVisible();
}

/**
 * Simulates leaving the page. The event says the page goes to the back-forward cache
 * (`persisted: true`). The mock server stops itself on a final `pagehide`, but it stays on for a
 * cached page. The panel sends the counts on every `pagehide`, cached or final.
 */
async function closePage(page: Page) {
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })),
  );
}

interface Beacon {
  entries: { key: string; locale: string; count: number }[];
}

test.describe('CW-P20 eksik çeviri sayımı', () => {
  test('CW-P20-A: fi-FI kataloğunda eksik 3 anahtar sunucuya tek istekte fi-FI etiketiyle gider', async ({
    page,
  }) => {
    await openInFinnish(page, '/');
    expect(await received<Beacon>(page, MISSING_PATH)).toEqual([]);

    await closePage(page);

    await expect.poll(() => received<Beacon>(page, MISSING_PATH)).toHaveLength(1);
    const [beacon] = await received<Beacon>(page, MISSING_PATH);
    const entries = beacon?.entries ?? [];
    const keys = entries.map(({ key }) => key).sort();
    expect(keys).toEqual(EXPECTED_KEYS);
    expect(entries.every(({ locale }) => locale === 'fi-FI')).toBe(true);
    // The panel draws these texts many times. A key counts once per page and language.
    // The mock server refuses a count without the session's CSRF token, so it arrived too.
    expect(entries.map(({ count }) => count)).toEqual([1, 1, 1]);

    // A second close with no new fallback sends nothing. Counts are not sent twice.
    await closePage(page);
    await page.waitForTimeout(200);
    expect(await received<Beacon>(page, MISSING_PATH)).toHaveLength(1);
  });

  test('CW-P20-C: kayıtta e-posta, ad ya da kayıt içeriği yoktur', async ({ page }) => {
    await openInFinnish(page, RECORD);
    await expect(page.getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue('Örnek veri 3');
    await closePage(page);

    await expect.poll(() => received<Beacon>(page, MISSING_PATH)).toHaveLength(1);
    const beacons = await received<Beacon>(page, MISSING_PATH);
    const raw = JSON.stringify(beacons);
    expect(raw).not.toContain('@');
    expect(raw).not.toContain('Örnek Kişi');
    expect(raw).not.toContain('Örnek veri');
    expect(raw).not.toContain('ORNEK-0003');
    for (const entry of beacons[0]?.entries ?? []) {
      expect(Object.keys(entry).sort()).toEqual(['count', 'key', 'locale']);
    }
  });
});

test.describe('CW-P20 çeviri hatası bildirimi', () => {
  test('CW-P20-B: bildirim anahtarı ve katalog sürümünü taşır', async ({ page }) => {
    await openInFinnish(page, '/');
    await reportButton(page).press('Enter');
    const form = panel(page).getByRole('form', { name: 'Report a translation error' });
    await expect(form).toBeVisible();

    // The virtual list renders only the first rows until the user searches.
    const search = form.getByRole('combobox', { name: 'Wrong text' });
    await search.fill('Off');
    const option = page.locator('.ant-select-item-option', { hasText: /^Off$/ });
    await expect(option).toBeVisible();
    await option.click();
    await expect(form.locator('.ant-select-selection-item')).toHaveText('Off');
    const suggestion = form.getByRole('textbox', { name: 'Correct translation' });
    await suggestion.fill('Pois');
    await expect(suggestion).toHaveValue('Pois');
    await form.getByRole('button', { name: 'Send' }).press('Enter');

    await expect(
      panel(page).getByRole('status').filter({ hasText: 'Your report was sent. Thank you.' }),
    ).toBeVisible();
    const reports = await received<Record<string, string>>(page, REPORT_PATH);
    expect(reports).toHaveLength(1);
    // The body is the help contract's `TranslationReportRequest`. The context carries the key,
    // the catalogue version and the page path.
    expect(reports[0]).toEqual({
      source_text: 'Off',
      language: 'fi-FI',
      suggestion: 'Pois',
      context: expect.stringMatching(/^controls\.switch\.status\.off\|[0-9a-f]{8}\|\/$/),
    });
  });

  test('form 320 px genişlikte taşmaz; metin en az 14 px ve Outfit yazı tipindedir', async ({
    page,
  }) => {
    await openInFinnish(page, '/');
    await reportButton(page).click();
    const form = panel(page).getByRole('form', { name: 'Report a translation error' });
    await expect(form).toBeVisible();
    const audit = await new AxeBuilder({ page }).include('.shell-help-report').analyze();
    expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
      0,
    );
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const fonts = await form.evaluate((root) =>
      [root, ...root.querySelectorAll('p, label, button, textarea, .ant-select-selector')].map(
        (el) => {
          const style = getComputedStyle(el);
          return { size: parseFloat(style.fontSize), family: style.fontFamily };
        },
      ),
    );
    // The error text must reach 4.5:1 on the panel (WCAG 1.4.3).
    await form.getByRole('button', { name: 'Send' }).click();
    const error = form.getByRole('alert');
    await expect(error).toHaveText('Choose the wrong text first.');
    const ratio = await error.evaluate((el) => {
      const rgb = (value: string) =>
        (value.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => {
          const c = Number(part) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
      const lum = (value: string) => {
        const [r = 0, g = 0, b = 0] = rgb(value);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let node: Element | null = el;
      let bg = 'rgba(0, 0, 0, 0)';
      while (node && /rgba\(.*, 0\)$|transparent/.test(bg)) {
        bg = getComputedStyle(node).backgroundColor;
        node = node.parentElement;
      }
      const [hi, lo] = [lum(getComputedStyle(el).color), lum(bg)].sort((x, y) => y - x);
      return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    await expect(form.getByRole('combobox', { name: 'Wrong text' })).toBeFocused();
    for (const { size, family } of fonts) {
      expect(size).toBeGreaterThanOrEqual(14);
      expect(family.split(',')[0]?.replace(/["']/g, '').trim()).toMatch(/^Outfit/);
    }
  });
});

/**
 * At 320 px the help panel is a drawer. Each way of closing it keeps the report draft: the task
 * link, browser Back, Escape and the Close button. Only "Cancel" and a sent report remove it.
 */
test.describe('CW-P20 telefonda panel kapanınca taslak kalır', () => {
  // The mock site has no frequent tasks, so the task link is tested in `help/cw_p20.test.tsx`.
  const ways: [string, (page: Page) => Promise<unknown>][] = [
    ['Geri', (page) => page.goBack()],
    ['Escape', (page) => page.keyboard.press('Escape')],
    ['Kapat', (page) => panel(page).getByRole('button', { name: 'Close help' }).click()],
  ];
  for (const [name, close] of ways) {
    test(`${name} paneli kapatır, taslak ve seçilen metin kalır`, async ({ page }, info) => {
      test.skip(!info.project.name.endsWith('-320'), 'yalnız 320 px projeleri');
      await page.addInitScript((key) => sessionStorage.setItem(key, 'fince-dil'), SCENARIO_KEY);
      await page.goto('/');
      if (name === 'Geri') {
        // Back needs an in-app page behind this one. The bottom menu makes it.
        const menu = page.getByRole('navigation', { name: 'Bottom menu' });
        await menu.locator('a:not([href="/"])').first().click();
        await expect(page).not.toHaveURL(/\/$/);
      }
      await tab(page).click();
      await reportButton(page).click();
      const form = panel(page).getByRole('form', { name: 'Report a translation error' });
      await form.getByRole('combobox', { name: 'Wrong text' }).fill('Off');
      await page.locator('.ant-select-item-option', { hasText: /^Off$/ }).click();
      await form.getByRole('textbox', { name: 'Correct translation' }).fill('Pois');

      await close(page);
      await expect(panel(page)).toBeHidden();
      await tab(page).click();
      await expect(form.getByRole('textbox', { name: 'Correct translation' })).toHaveValue('Pois');
      await expect(form.locator('.ant-select-selection-item')).toHaveText('Off');
    });
  }
});
