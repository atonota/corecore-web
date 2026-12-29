import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * The list page and the record page show the menu name of a record type, not its technical name.
 * The mock server has no HR menu. So the test changes its answers in the page: the sample record type
 * becomes `Leave Application`, and the menu names come in the profile language.
 */
const LIST = '/hr/leave-application';
const RECORD = `${LIST}/ORNEK-0003`;
const STORED_LANGUAGE_KEY = 'atonota.mock-dil';

const NAMES = {
  tr: {
    lang: 'tr-TR',
    group: 'İnsan Kaynakları',
    type: 'İzin Talebi',
    linked: 'İzin Türü',
    open: 'Menüyü aç',
    search: 'İzin Türü ara...',
  },
  en: {
    lang: 'en-GB',
    group: 'Human Resources',
    type: 'Leave request',
    linked: 'Leave kind',
    open: 'Open menu',
    search: 'Search Leave kind...',
  },
} as const;
type Language = keyof typeof NAMES;

async function openIn(page: Page, language: Language, path: string) {
  await page.addInitScript(
    ({ key, code, names }) => {
      sessionStorage.setItem(key, code);
      const send = window.fetch.bind(window);
      const SAMPLE = 'Örnek Kayıt';
      const TYPE = 'Leave Application';
      window.fetch = async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        const isMeta = url.pathname.endsWith('get_doctype');
        const isType = isMeta
          ? url.searchParams.get('doctype') === TYPE
          : url.pathname.includes(encodeURIComponent(TYPE));
        if (isMeta && isType) url.searchParams.set('doctype', SAMPLE);
        else if (isType)
          url.pathname = url.pathname.replace(encodeURIComponent(TYPE), encodeURIComponent(SAMPLE));
        const response = await send(isType ? new Request(url, request) : request);
        const isBoot = url.pathname.endsWith('get_bootstrap');
        if (!response.ok || !(isBoot || (isMeta && isType))) return response;
        const body = await response.json();
        if (isBoot) {
          const item = (label: string, link_to: string) => ({
            label,
            link_to,
            link_type: 'DocType',
          });
          body.message.sidebars = [
            {
              name: 'HR',
              data: {
                label: names.group,
                module: 'HR',
                items: [item(names.type, TYPE), item(names.linked, 'Leave Type')],
              },
            },
          ];
        } else {
          body.message.schema.name = TYPE;
          body.message.schema.module = 'HR';
          for (const field of body.message.schema.fields)
            if (field.fieldname === 'gizli_kayit') field.options = 'Leave Type';
        }
        return new Response(JSON.stringify(body), {
          status: response.status,
          headers: { 'Content-Type': 'application/json' },
        });
      };
    },
    { key: STORED_LANGUAGE_KEY, code: language, names: NAMES[language] },
  );
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('lang', NAMES[language].lang);
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const language of ['tr', 'en'] as const) {
  const names = NAMES[language];
  test.describe(`menu names on pages (${language})`, () => {
    test('the list title and the browser tab match the menu link', async ({ page }) => {
      await openIn(page, language, LIST);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 2 })).toHaveText(names.type);
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(names.type);
      await expect(page).toHaveTitle(`${names.type} - corecore`);
      await expect(main.getByText('ORNEK-0001').first()).toBeVisible();
      await expect(main.getByText('Leave Application')).toHaveCount(0);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);

      const open = page.getByRole('button', { name: names.open, exact: true });
      if (await open.isVisible()) await open.click();
      await expect(
        page.locator('#shell-drawer').getByRole('link', { name: names.type }),
      ).toBeVisible();
    });

    test('the record path, link search and browser tab match the menu', async ({ page }) => {
      await openIn(page, language, RECORD);
      await expect(page.locator('.rv-header-breadcrumbs')).toHaveText(
        `${names.group} / ${names.type} / ORNEK-0003`,
      );
      await expect(page.getByText(names.search, { exact: true })).toBeVisible();
      await expect(page).toHaveTitle(`ORNEK-0003 - ${names.type} - corecore`);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
    });
  });
}

for (const path of ['/settings', '/settings/branding']) {
  test(`the settings form shows no technical type name (${path})`, async ({ page }) => {
    await openIn(page, 'en', path);
    const main = page.getByRole('main');
    await expect(main.locator('form .rv-header-title')).toBeVisible();
    await expect(main.getByText(/PLT /)).toHaveCount(0);
  });
}
