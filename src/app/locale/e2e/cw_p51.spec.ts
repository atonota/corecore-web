import type { Page } from '@playwright/test';
import { expect, test } from '../../../../tests/setup/playwright-fixtures';

/**
 * CW-P51: Swedish (`sv-SE`), Norwegian Bokmal (`nb-NO`) and Finnish (`fi-FI`) draft catalogues in the browser.
 * Covers sequential language selection from the shell language button (`Svenska`, `Norsk bokmal`, `Suomi`),
 * `nb-NO` -> `nb` catalogue rendering (CW-P51-B), and 320 CSS px layout/button integrity in `fi-FI` (CW-P51-A).
 * Runs in Chromium and WebKit. Firefox is not run.
 */
const TOUR_DEMO = '/_demo/tour';
const GENUI_DEMO = '/_demo/genui';
const HARNESS = '/src/app/locale/harness/';
const LANGUAGE_LABEL = /^(Dil|Language)$/;

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

async function openMenuIfCompact(page: Page) {
  if (isCompact(page) && !(await page.getByRole('dialog', { name: 'Menü' }).isVisible())) {
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
  }
}

async function closeMenuIfCompact(page: Page) {
  if (!isCompact(page)) return;
  const drawer = page.getByRole('dialog', { name: 'Menü' });
  if (await drawer.isVisible()) {
    const closeButton = drawer.getByRole('button', { name: 'Menüyü kapat' });
    if (await closeButton.isVisible()) {
      await closeButton.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(drawer).toBeHidden();
  }
}

async function chooseLanguage(page: Page, optionName: string, expectedLang: string) {
  await openMenuIfCompact(page);
  const select = page.getByRole('combobox', { name: LANGUAGE_LABEL });
  await expect(select).toBeEnabled({ timeout: 15_000 });
  await page.locator('.shell-lang .ant-select-selector').click();
  const option = page.locator('.ant-select-item-option', { hasText: optionName });
  await expect(option).toBeVisible();
  await option.click();
  await expect(page.locator('html')).toHaveAttribute('lang', expectedLang);
  await closeMenuIfCompact(page);
}

/** Checks document horizontal overflow and ensures every visible element inside `main` fits horizontally. */
async function measureHorizontalOverflow(
  page: Page,
): Promise<{ worst: number; offenders: string[] }> {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    let worst = document.documentElement.scrollWidth - limit;
    const offenders: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('main *'))) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const outside = Math.max(box.right - limit, -box.left);
      if (outside > 0.5) {
        offenders.push(`${el.tagName.toLowerCase()} outside=${outside.toFixed(1)}px`);
      }
      worst = Math.max(worst, outside);
    }
    return { worst: Math.round(worst * 100) / 100, offenders: offenders.slice(0, 8) };
  });
}

/** Returns any visible button inside `main` whose box overflows the viewport or clips its label. */
async function findClippedButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Disable invisible touch-target pseudo-elements (`::before` / `::after`) while measuring content fit.
    const probe = document.createElement('style');
    probe.textContent =
      'button::before, button::after, [role="button"]::before, [role="button"]::after { display: none !important; }';
    document.head.appendChild(probe);
    try {
      const limit = document.documentElement.clientWidth;
      const clipped: string[] = [];
      const buttons = Array.from(
        document.body.querySelectorAll<HTMLElement>('main button, main [role="button"]'),
      );
      for (const btn of buttons) {
        const box = btn.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const label = (btn.textContent ?? btn.getAttribute('aria-label') ?? '').trim();
        if (box.left < -0.5 || box.right > limit + 0.5) {
          clipped.push(
            `${label}: box [${box.left.toFixed(1)}, ${box.right.toFixed(1)}] > ${limit}`,
          );
          continue;
        }
        if (btn.scrollWidth > btn.clientWidth + 1) {
          clipped.push(
            `${label}: button scrollWidth ${btn.scrollWidth} > clientWidth ${btn.clientWidth}`,
          );
          continue;
        }
        for (const span of Array.from(btn.querySelectorAll<HTMLElement>('span'))) {
          if (span.clientWidth > 0 && span.scrollWidth > span.clientWidth + 1) {
            clipped.push(
              `${label}: span scrollWidth ${span.scrollWidth} > clientWidth ${span.clientWidth}`,
            );
            break;
          }
        }
      }
      return clipped;
    } finally {
      probe.remove();
    }
  });
}

test.describe('CW-P51 Isvecce, Norvecce ve Fince taslak kataloglari', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('CW-P51-B: dil dugmesinden sirayla Svenska, Norsk bokmal ve Suomi secilince katalog metinleri gelir', async ({
    page,
  }) => {
    await page.goto(TOUR_DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR', { timeout: 15_000 });

    // 1. Svenska (sv-SE -> sv catalogue)
    await chooseLanguage(page, 'Svenska', 'sv-SE');
    await expect(page.getByRole('heading', { level: 1, name: 'Guidedemo' })).toBeVisible();
    await expect(page.locator('[data-tour-id="demo-save"]')).toHaveText('Spara');

    // 2. CW-P51-B: Norsk bokmal (nb-NO -> nb catalogue, including critical message)
    await chooseLanguage(page, 'Norsk bokmål', 'nb-NO');
    await expect(page.getByRole('heading', { level: 1, name: 'Omvisningsdemo' })).toBeVisible();
    await expect(page.locator('[data-tour-id="demo-save"]')).toHaveText('Lagre');

    await page.goto(GENUI_DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'nb-NO');
    await expect(page.getByRole('group', { name: 'Kilde' }).first()).toBeVisible();

    // 3. Suomi (fi-FI -> fi catalogue)
    await chooseLanguage(page, 'Suomi', 'fi-FI');
    await expect(page.getByRole('group', { name: 'Lähde' }).first()).toBeVisible();

    // Critical message and plural rows in Norwegian Bokmal (`nb`) on the catalogue harness
    await page.goto(`${HARNESS}?locale=nb-NO`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'nb-NO');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Denne blokken ble ikke gjenkjent. Viser rådata.',
    );
    await expect(page.getByRole('button', { name: 'Søk i menyen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Forslag' })).toBeVisible();
  });

  test('CW-P51-A: fi-FI dilinde 320 CSS px genislikte dugme kesilmez ve sayfa yatay tasmaz', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });

    // Product shell + tour form surface at 320 CSS px in fi-FI
    await page.goto(TOUR_DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR', { timeout: 15_000 });
    await chooseLanguage(page, 'Suomi', 'fi-FI');
    const saveButton = page.locator('[data-tour-id="demo-save"]');
    await expect(saveButton).toBeVisible();
    await expect(saveButton).toHaveText('Tallenna');

    const tourOverflow = await measureHorizontalOverflow(page);
    expect(tourOverflow.worst, tourOverflow.offenders.join('; ')).toBeLessThanOrEqual(0);
    expect(await findClippedButtons(page)).toEqual([]);

    // Catalogue harness surface at 320 CSS px in fi-FI (all action buttons, plural rows and critical text)
    await page.goto(`${HARNESS}?locale=fi-FI`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fi-FI');
    await expect(page.getByRole('button', { name: 'Hae valikosta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ehdotukset' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Tätä lohkoa ei tunnistettu. Näytetään raakatiedot.',
    );

    const harnessOverflow = await measureHorizontalOverflow(page);
    expect(harnessOverflow.worst, harnessOverflow.offenders.join('; ')).toBeLessThanOrEqual(0);
    expect(await findClippedButtons(page)).toEqual([]);
  });
});
