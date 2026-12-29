import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

async function customerSession(page: Page, create: boolean) {
  await page.addInitScript((allowed) => {
    const original = window.fetch;
    const rows: Record<string, unknown>[] = [];
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname.endsWith('/platform_core.api.ai.mcp')) {
        const rpc = await request.json();
        if (
          rpc.params?.name === 'plt_get_doctype_schema' &&
          rpc.params.arguments.doctype === 'Customer'
        ) {
          return Response.json({
            jsonrpc: '2.0',
            id: rpc.id,
            result: {
              structuredContent: {
                doctype: 'Customer',
                permissions: { read: true, create: allowed },
              },
            },
          });
        }
      }
      if (url.pathname.endsWith('meta.get_doctype') && url.search.includes('Customer')) {
        return Response.json({
          message: {
            catalog_version: 2,
            child_tables: {},
            meta_hash: 'a'.repeat(64),
            perm_version: 'b'.repeat(64),
            mobile_cache_allowed: false,
            schema: {
              name: 'Customer',
              module: 'Selling',
              sensitivity: 'standard',
              title_field: 'title',
              search_fields: 'title',
              sort_field: null,
              fields: [
                {
                  fieldname: 'title',
                  label: 'Customer title',
                  fieldtype: 'Data',
                  component: 'input',
                  sensitivity: 'standard',
                  read_only: false,
                  in_list_view: true,
                  reqd: true,
                },
              ],
            },
          },
        });
      }
      if (url.pathname === '/api/v2/document/Customer')
        return Response.json({ data: rows, has_next_page: false });
      if (url.pathname === '/api/resource/Customer' && request.method === 'POST') {
        const row = {
          ...(await request.json()),
          name: 'C-' + (rows.length + 1),
          doctype: 'Customer',
          modified: 'v1',
          docstatus: 0,
        };
        rows.push(row);
        sessionStorage.setItem('customerWrites', String(rows.length));
        return Response.json({ data: row });
      }
      if (url.pathname === '/api/resource/Customer/C-1') return Response.json({ data: rows[0] });
      return original(request);
    };
  }, create);
}

const action = /Yeni kayıt|New record/i;

test('keyboard creation preserves a rotated draft, warns on back and saves once', async ({
  page,
}) => {
  await customerSession(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/selling/customer');
  const button = page.getByRole('button', { name: action });
  await expect(button).toBeVisible({ timeout: 20000 });
  expect(
    await button.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(button).toHaveCSS('font-family', /^(?:["'])?Outfit/);
  await button.focus();
  await expect(button).toHaveCSS('outline-style', 'none');
  await button.press('Enter');
  const title = page.getByRole('textbox', { name: /Customer title/ });
  await title.fill('Örnek firma');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(title).toHaveValue('Örnek firma');
  const dialog = page.waitForEvent('dialog');
  await page.evaluate(() => history.back());
  await (await dialog).dismiss();
  await expect(title).toHaveValue('Örnek firma');
  await title.evaluate((el) => {
    const form = el.closest('form');
    if (!form) throw new Error('Missing record form');
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page).toHaveURL(/\/selling\/customer\/C-1$/);
  await expect(title).toHaveValue('Örnek firma');
  await page.goBack();
  await expect(page.getByText('Örnek firma', { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('customerWrites'))).toBe('1');
});

test('read-only session cannot enter creation by URL', async ({ page }) => {
  await customerSession(page, false);
  await page.goto('/selling/customer');
  await expect(page.getByRole('heading', { name: 'Customer' }).first()).toBeAttached({
    timeout: 20000,
  });
  await expect(page.getByRole('button', { name: action })).toHaveCount(0);
  await page.goto('/selling/customer?new=1');
  await expect(
    page.getByRole('alert').filter({ hasText: /Erişim izni yok|Access denied/ }),
  ).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Customer title/ })).toHaveCount(0);
});
