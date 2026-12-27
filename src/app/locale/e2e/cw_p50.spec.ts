import type { Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

/**
 * CW-P50: German, French, Italian and Spanish draft catalogues in the browser.
 * The tour demo page takes its text from the message catalogue.
 * The language is chosen from the language button in the sidebar footer. On a phone it is in the menu drawer.
 * Chromium and WebKit run this test. Firefox is not run.
 */
const DEMO = '/_demo/tour';

/** The mock server reads the stored profile language from session storage on start (`src/mocks`). */
const STORED_LANGUAGE_KEY = 'atonota.mock-dil';

/** Narrow no-break space (U+202F). */
const NNBSP = '\u202F';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

/** Opens the menu drawer on a phone. Shell labels are Turkish in every language today. */
async function openMenuIfCompact(page: Page) {
  if (!isCompact(page)) return;
  if (await page.getByRole('dialog', { name: 'Menü' }).isVisible()) return;
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
}

async function closeMenuIfCompact(page: Page) {
  if (!isCompact(page)) return;
  const drawer = page.getByRole('dialog', { name: 'Menü' });
  if (await drawer.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
}

async function choose(page: Page, name: string) {
  await openMenuIfCompact(page);
  const select = page.locator('.shell-lang .ant-select');
  await expect(select).toBeVisible();
  await expect(select).not.toHaveClass(/ant-select-disabled/);
  await page.locator('.shell-lang .ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: name }).click();
  await expect(page.locator('.shell-lang .ant-select-selection-item')).toHaveText(name);
  await closeMenuIfCompact(page);
}

test.describe('CW-P50 dört taslak dil dil düğmesinden seçilir', () => {
  test('Deutsch, Français, Italiano ve Español sırayla seçilir', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');

    for (const [name, tag, save] of [
      ['Deutsch', 'de-DE', 'Speichern'],
      ['Français', 'fr-FR', 'Enregistrer'],
      ['Italiano', 'it-IT', 'Salva'],
      ['Español', 'es-ES', 'Guardar'],
    ] as const) {
      await choose(page, name);
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await expect(
        page.locator('main').getByRole('button', { name: save, exact: true }),
      ).toBeVisible();
    }
  });
});

test.describe('CW-P50-A fr-FR soru cümlesi', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ key, value }) => {
        sessionStorage.setItem(key, value);
        localStorage.clear();
      },
      { key: STORED_LANGUAGE_KEY, value: 'fr' },
    );
  });

  test('soru işaretinden önce dar bölünmez boşluk vardır', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr-FR');
    const question = page.getByText(/rédiger une demande de congé/);
    await expect(question).toBeVisible();
    const text = (await question.textContent()) ?? '';
    expect(text).toContain(`congé${NNBSP}?`);
    expect(text).not.toMatch(/[^\u202F]\?/);
  });
});

test.describe('CW-P50-B de-DE dili 320 CSS px genişlikte', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), {
      key: STORED_LANGUAGE_KEY,
      value: 'de',
    });
  });

  test('düğme kesilmez ve sayfa yatay taşmaz', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'de-DE');
    expect(page.viewportSize()?.width).toBe(320);

    const buttons = page.locator('main button:visible');
    await expect(page.locator('main').getByRole('button', { name: 'Speichern' })).toBeVisible();
    const clipped = await buttons.evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const el = node as HTMLElement;
          const limit = document.documentElement.clientWidth;
          const box = el.getBoundingClientRect();
          // The label is cut when its text box leaves the button's box.
          // `scrollWidth` is not used: the button's decoration layer adds a few px.
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          const cut = text.left < box.left - 0.5 || text.right > box.right + 0.5;
          return cut || box.right > limit + 0.5 || box.left < -0.5;
        })
        .map((node) => (node.textContent ?? '').trim()),
    );
    expect(clipped).toEqual([]);

    // The tour card covers the form on a phone. After the tour is skipped, the save button is
    // on top at its centre: nothing covers it.
    await page.getByRole('button', { name: 'Turu atla' }).click();
    const save = page.locator('main').getByRole('button', { name: 'Speichern' });
    await save.scrollIntoViewIfNeeded();
    expect(
      await save.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return !!top && el.contains(top);
      }),
    ).toBe(true);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
