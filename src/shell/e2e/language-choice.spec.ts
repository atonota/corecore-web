import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * Language choice (AJA-1772). The page has a half-filled form, an open filter and a draft.
 * The language switch is in the sidebar footer. On a phone it is in the menu drawer.
 * The mock server writes the choice to the user profile and keeps it across a reload.
 */
const DEMO = '/_demo/dil';

/** The mock server reads these keys from session storage on start (`src/mocks`). */
const SCENARIO_KEY = 'atonota.mock-senaryo';
const STORED_LANGUAGE_KEY = 'atonota.mock-dil';

const isCompact = (page: Page) => {
  const v = page.viewportSize();
  return !!v && (v.width <= 767 || v.height <= 499);
};

/** The label follows the UI language: Turkish "Dil", English "Language". */
const LANGUAGE = /^(Dil|Language)$/;

/** Shell and form names of each language. The page language decides which names must be on screen. */
const NAMES = {
  'tr-TR': { menu: 'Menü', open: 'Menüyü aç', subject: 'Konu', draft: 'Taslak', filter: 'Süzgeç' },
  'en-GB': {
    menu: 'Menu',
    open: 'Open menu',
    subject: 'Subject',
    draft: 'Draft',
    filter: 'Filter',
  },
} as const;

async function names(page: Page) {
  const lang = await page.locator('html').getAttribute('lang');
  if (lang !== 'tr-TR' && lang !== 'en-GB') throw new Error(`Unexpected page language: ${lang}`);
  return NAMES[lang];
}

async function languageSelect(page: Page) {
  // The shell appears after the profile language is known.
  await expect(page.locator('.shell')).toBeVisible();
  const { menu, open } = await names(page);
  if (
    isCompact(page) &&
    !(await page.getByRole('dialog', { name: menu, exact: true }).isVisible())
  ) {
    await page.getByRole('button', { name: open, exact: true }).click();
  }
  const select = page.getByRole('combobox', { name: LANGUAGE });
  await expect(select).toBeVisible();
  return select;
}

/** Opens the list by its visible box. The selected text sits over the search input. */
async function openList(page: Page) {
  await expect(await languageSelect(page)).toBeEnabled();
  await page.locator('.shell-lang .ant-select-selector').click();
}

async function choose(page: Page, name: string) {
  await openList(page);
  await page.locator('.ant-select-item-option', { hasText: name }).click();
}

async function closeMenu(page: Page) {
  if (!isCompact(page)) return;
  const { menu } = await names(page);
  const drawer = page.getByRole('dialog', { name: menu, exact: true });
  if (await drawer.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
}

async function fillPage(page: Page) {
  const text = await names(page);
  await page.getByRole('textbox', { name: text.subject }).fill('Yarım kalan talep');
  await page.getByRole('textbox', { name: text.draft }).fill('İlk satır');
  await page.getByRole('searchbox', { name: text.filter }).fill('vida');
}

async function expectPageKept(page: Page) {
  const text = await names(page);
  await expect(page.getByRole('textbox', { name: text.subject })).toHaveValue('Yarım kalan talep');
  await expect(page.getByRole('textbox', { name: text.draft })).toHaveValue('İlk satır');
  await expect(page.getByRole('searchbox', { name: text.filter })).toHaveValue('vida');
}

/** Marks the page. A reload clears the mark. */
async function markPage(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { dilIsareti?: number }).dilIsareti = 1;
  });
}

async function pageMark(page: Page) {
  return page.evaluate(() => (window as unknown as { dilIsareti?: number }).dilIsareti);
}

test.describe('dil seçimi (AJA-1772)', () => {
  test('dil değişince adres ve sayfa aynı kalır, seçim profile yazılır', async ({ page }) => {
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
    await fillPage(page);
    const address = page.url();
    await markPage(page);

    await choose(page, 'English (UK)');

    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    expect(page.url()).toBe(address);
    expect(await pageMark(page)).toBe(1);
    await closeMenu(page);
    await expectPageKept(page);
    // CW-P2-A: the shell and the page take their text from the English catalogue.
    await expect(page.getByRole('heading', { level: 1, name: 'Language demo' })).toBeVisible();

    // The choice is in the profile. A reopened page comes up in the same language.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    await expect(await languageSelect(page)).toBeVisible();
    await expect(page.locator('.shell-foot .ant-select-selection-item')).toHaveText('English (UK)');
  });

  test('dil değişince açık kullanıcı davet formu dolu kalır', async ({ page }) => {
    await page.goto('/administration');
    await page.getByRole('button', { name: 'Davet et', exact: true }).click();
    await page.getByLabel('Ad', { exact: true }).fill('Örnek');
    await page.getByLabel(/^E-posta/).fill('yeni.kisi@example.test');

    await choose(page, 'English (UK)');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    await closeMenu(page);

    await expect(page.getByLabel('First name', { exact: true })).toHaveValue('Örnek');
    await expect(page.getByLabel(/^E-mail/)).toHaveValue('yeni.kisi@example.test');
  });

  test('profil kaydı reddedilirse eski dil ve neden görünür, form korunur', async ({ page }) => {
    await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), {
      key: SCENARIO_KEY,
      value: 'dil-kaydi-red',
    });
    await page.goto(DEMO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
    await fillPage(page);
    await markPage(page);

    await choose(page, 'English (UK)');

    await expect(page.getByRole('alert').filter({ hasText: 'Dil değişmedi.' })).toContainText(
      'Bu işlem için izniniz yok.',
    );
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
    await expect(page.locator('.shell-foot .ant-select-selection-item')).toHaveText('Türkçe');
    expect(await pageMark(page)).toBe(1);
    await closeMenu(page);
    await expectPageKept(page);
    // CW-P2-B: the Turkish text stays as before.
    await expect(page.getByRole('heading', { level: 1, name: 'Dil denemesi' })).toBeVisible();
  });
});

test.describe('tarayıcı dili kayıtlı seçimi ezmez', () => {
  test.use({ locale: 'tr-TR' });

  test('profil de-DE, tarayıcı tr-TR ise arayüz İngilizce açılır, hata çıkmaz', async ({
    page,
  }) => {
    await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), {
      key: STORED_LANGUAGE_KEY,
      value: 'de-DE',
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const catalogs = new Set<string | null>();
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith('get_message_catalog'))
        catalogs.add(url.searchParams.get('locale'));
    });
    await page.goto(DEMO);
    expect(await page.evaluate(() => navigator.language)).toBe('tr-TR');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    await languageSelect(page);
    await expect(page.locator('.shell-foot .ant-select-selection-item')).toHaveText('English (UK)');
    await openList(page);
    await expect(page.locator('.ant-select-item-option')).toHaveText([
      'English (UK)',
      'English (US)',
      'English (Canada)',
      'English (Australia)',
      'Türkçe',
    ]);
    expect([...catalogs]).toEqual(['en-GB']);
    expect(errors).toEqual([]);
  });
});

test.describe('dil listesi telefonda', () => {
  test('liste markalıdır, yerel select yoktur ve sayfa yatay taşmaz', async ({ page }) => {
    await page.goto(DEMO);
    await openList(page);
    for (const name of ['English (UK)', 'Türkçe']) {
      await expect(page.locator('.ant-select-item-option', { hasText: name })).toBeVisible();
    }
    await expect(page.locator('.ant-select-item-option', { hasText: 'Deutsch' })).toHaveCount(0);
    expect(await page.locator('select').count()).toBe(0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
