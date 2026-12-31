import { expect, test } from '../../../../tests/setup/playwright-fixtures';

import { SAMPLE_CSRF_TOKEN } from '../../../mocks/fixtures';
import { MOCK_SCENARIO_KEY } from '../../../mocks/scenarios';
import { chooseDemoLanguage } from '../../e2e/demo-language';

/**
 * Browser verification for CW-P19 across Chromium and WebKit:
 * - Separate lazy chunk per language: only the selected language downloads on initial open.
 * - CW-P19-A: server fixes a tr-TR message and bumps the catalogue version; text updates without page reload.
 * - CW-P19-B: tenant overrides `Customer` -> `Patient`; both shell navigation and module text display `Patient`.
 * - CW-P19-C: corrupt server bundle falls back to bundled text and opens a console error record.
 */

test.describe('CW-P19 versioned message catalogues and tenant terms', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('downloads only the selected language catalogue chunk on initial open', async ({ page }) => {
    const scripts: string[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'script') {
        scripts.push(new URL(response.url()).pathname);
      }
    });

    // Default signed-in user language in the mock server is `tr`.
    await page.goto('/panel/ai');
    await expect(page.getByRole('heading', { level: 1, name: 'AI Studio' })).toBeVisible();

    await expect
      .poll(() => scripts.filter((path) => /\/tr-[A-Za-z0-9_-]+\.js$/.test(path)).length)
      .toBe(1);
    const enChunks = scripts.filter((path) => /\/en-GB-[A-Za-z0-9_-]+\.js$/.test(path));
    expect(enChunks).toEqual([]);
  });

  test('downloads only en-GB catalogue chunk when signed-in language is English', async ({
    page,
  }) => {
    await page.addInitScript(
      ([scenarioKey]) => {
        sessionStorage.setItem(scenarioKey, 'dil-en');
      },
      [MOCK_SCENARIO_KEY] as const,
    );

    const scripts: string[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'script') {
        scripts.push(new URL(response.url()).pathname);
      }
    });

    await page.goto('/panel/ai');
    await expect(page.getByRole('heading', { level: 1, name: 'AI Studio' })).toBeVisible();

    await expect
      .poll(() => scripts.filter((path) => /\/en-GB-[A-Za-z0-9_-]+\.js$/.test(path)).length)
      .toBe(1);
    const trChunks = scripts.filter((path) => /\/tr-[A-Za-z0-9_-]+\.js$/.test(path));
    expect(trChunks).toEqual([]);
  });

  test('CW-P19-A: updates tr-TR text live without page reload when server bumps catalogue version', async ({
    page,
  }) => {
    await page.goto('/_demo/locale');
    await chooseDemoLanguage(page, 'Türkçe');
    await expect(page.getByRole('heading', { level: 1, name: 'Teklif özeti' })).toBeVisible();

    // Fill a draft to prove the page is not reloaded when the server bumps the catalogue version.
    const draft = page.getByRole('textbox', { name: 'Taslak' });
    await draft.fill('Taslak metin korunuyor');

    await page.evaluate(async () => {
      await fetch('/api/method/platform_core.api.shell.set_mock_catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locale: 'tr-TR',
          messages: { 'localeDemo.title': 'Canlı güncellenen teklif özeti' },
        }),
      });
      window.dispatchEvent(new Event('corecore:catalog-revalidate'));
    });

    await expect(
      page.getByRole('heading', { level: 1, name: 'Canlı güncellenen teklif özeti' }),
    ).toBeVisible();
    await expect(draft).toHaveValue('Taslak metin korunuyor');
  });

  test('CW-P19-B: shows Patient in both shell navigation and Customers module when tenant overrides Customer', async ({
    page,
  }) => {
    await page.addInitScript(
      ([scenarioKey]) => {
        sessionStorage.setItem(scenarioKey, 'rol-reseller-admin');
        sessionStorage.setItem('atonota.mock-dil', 'en');
      },
      [MOCK_SCENARIO_KEY] as const,
    );

    await page.goto('/customers');
    await expect(page.getByRole('heading', { level: 1, name: 'Customers' })).toBeVisible();

    await page.evaluate(async (csrf) => {
      await fetch('/api/method/platform_core.api.customization.set_term_override', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Frappe-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          language: 'en',
          source_text: 'Customer',
          translated_text: 'Patient',
        }),
      });
      window.dispatchEvent(new Event('corecore:catalog-revalidate'));
    }, SAMPLE_CSRF_TOKEN);

    // Module headings, actions and labels update to Patient / Patients.
    await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New patient request' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Linked patients' })).toBeVisible();

    // Open phone drawer if compact so shell navigation links are visible at 320 px too.
    const menuButton = page.getByRole('button', { name: 'Menu', exact: true });
    if (await menuButton.isVisible()) {
      await menuButton.click();
    }
    await expect(page.getByRole('link', { name: 'Patients' }).first()).toBeVisible();
  });

  test('CW-P19-C: keeps bundled text and opens a console error record when server bundle is corrupt', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/_demo/locale');
    await chooseDemoLanguage(page, 'Türkçe');
    await expect(page.getByRole('heading', { level: 1, name: 'Teklif özeti' })).toBeVisible();

    await page.evaluate(async () => {
      await fetch('/api/method/platform_core.api.shell.set_mock_catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locale: 'tr-TR',
          corrupt: 'json',
        }),
      });
      window.dispatchEvent(new Event('corecore:catalog-revalidate'));
    });

    await expect.poll(() => errors.some((line) => line.includes('[locale-catalog]'))).toBe(true);
    await expect(page.getByRole('heading', { level: 1, name: 'Teklif özeti' })).toBeVisible();
  });
});
