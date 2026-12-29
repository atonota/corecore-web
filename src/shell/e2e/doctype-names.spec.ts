import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { BILLING_ACCESS, moduleRegistrations } from '../../modules/registry';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

/**
 * No screen writes the technical name of a record type.
 * The sample server gives a display name for every type here (`doctype_names`). So a raw name on a
 * page means that the page did not ask `useDisplayNames`.
 * A new module page is opened by the first test, and its required types are named, without a change here.
 */
const TYPE = 'PLT Quota';
const LONG = 'PLT Purchase Tax Template';
const NAMES: Record<string, string> = {
  ...Object.fromEntries(
    moduleRegistrations
      .flatMap((m) => [...(m.requires ?? []), ...(m.excludes ?? [])])
      .filter((name) => name !== BILLING_ACCESS)
      .map((name, i) => [name, `Örnek Tür ${i + 1}`]),
  ),
  // The server also sends a name that equals its source.
  DocType: 'DocType',
  Note: 'Not',
  'Note Tag': 'Not Etiketi',
  'Legacy Note': 'Eski Not',
  'Project Task': 'Proje Görevi',
  // Two types share one display name.
  Lead: 'Potansiyel Müşteri',
  Prospect: 'Potansiyel Müşteri',
  [TYPE]: 'Kota',
  [LONG]: 'Alış Vergisi Şablonu',
  'Custom Field': 'Özel Alan',
  Workspace: 'Çalışma Alanı',
};
const ROLE = 'Örnek Satış Rolü';

/** Puts the `PLT ` types into the answers of the mock server. */
async function openWith(page: Page, path: string, scenario?: string) {
  await page.addInitScript(
    ({ names, type, long, role, scenarioKey, scenarioName }) => {
      if (scenarioName) sessionStorage.setItem(scenarioKey, scenarioName);
      const SAMPLE = 'Örnek Kayıt';
      const send = window.fetch.bind(window);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      type Body = any;
      const time = '2026-11-23T11:50:00+00:00';
      const proposal = {
        proposal_id: 'ornek-oneri-1',
        source_proposal: null,
        status: 'pending',
        result: '',
        tool: 'plt_update_document',
        target_doctype: 'DocType',
        target_name: long,
        destructive: false,
        billable: false,
        preview: { action: 'update', summary: `Update DocType ${long}`, changes: [] },
        digest: 'a'.repeat(64),
        expires_at: time,
        created_at: time,
        result_document: null,
        error: null,
        first_approved_at: null,
        risk_level: 'R1',
        second_approved_at: null,
        second_approver: null,
      };
      const quotaProposal = {
        ...proposal,
        proposal_id: 'ornek-oneri-2',
        target_doctype: type,
        target_name: 'X',
        preview: { ...proposal.preview, summary: `Update ${type} X` },
      };
      const edits: [string, (body: Body, url: URL) => void][] = [
        ['get_bootstrap', (b) => (b.message.doctype_names = names)],
        ['/document/DocType', (b) => (b.data = [{ name: long }, { name: type }])],
        [
          'get_doctype',
          (b, url) => {
            const asked = url.searchParams.get('asked');
            if (!asked) return;
            const { schema } = b.message;
            schema.name = asked;
            schema.module = 'Platform Core';
            for (const f of schema.fields) if (f.fieldname === 'gizli_kayit') f.options = long;
            schema.fields.push({
              fieldname: 'ref_type',
              fieldtype: 'Link',
              label: 'Tür',
              options: 'DocType',
              read_only: false,
              in_list_view: true,
              component: 'link-select',
              sensitivity: 'standard',
            });
          },
        ],
        [
          'list_permission_logs',
          (b) => {
            Object.assign(b.message.logs[0], {
              for_doctype: type,
              changes: { allow: { from: type, to: long } },
            });
            Object.assign(b.message.logs[1], { for_doctype: 'DocType', for_document: long });
          },
        ],
        [
          '/document/User Permission',
          (b) =>
            (b.data = [
              {
                name: 'UP-1',
                user: 'ornek@example.invalid',
                allow: type,
                for_value: 'ORNEK-0001',
                applicable_for: long,
                apply_to_all_doctypes: 0,
              },
            ]),
        ],
        [
          '/document/PLT Access Rule',
          (b) =>
            (b.data = [
              {
                name: 'AR-1',
                title: 'Örnek kural',
                document_type: long,
                role,
                scope: 'all',
                is_active: 1,
              },
            ]),
        ],
        ['list_proposals', (b) => (b.message.proposals = [proposal, quotaProposal])],
        [
          'preview_module_removal',
          (b) =>
            Object.assign(b.message, {
              doctypes: [{ doctype: long, records: 2 }],
              doctype_count: 1,
              record_count: 2,
            }),
        ],
      ];
      const reply = (message: Body) =>
        new Response(JSON.stringify({ message }), {
          headers: { 'Content-Type': 'application/json' },
        });
      // The mock server does not know these types.
      const borrowed = [type, long, 'Lead', 'Prospect', 'DocType'];
      const isRaw = (name: string | null) => !!name && borrowed.includes(name);
      window.fetch = async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        const path = decodeURIComponent(url.pathname);
        const doctype = url.searchParams.get('doctype');
        if (path.endsWith('list_role_permissions') && isRaw(doctype))
          return reply({
            doctype,
            stored: true,
            rows: [
              { role, permlevel: 0, if_owner: 0, read: 1 },
              { role, permlevel: 1, if_owner: 0, read: 1 },
            ],
          });
        if (path.endsWith('get_proposal'))
          return reply(
            [proposal, quotaProposal].find(
              (p) => p.proposal_id === url.searchParams.get('proposal_id'),
            ),
          );
        if (path.endsWith('explain_permission') && isRaw(doctype))
          return reply({
            doctype,
            name: url.searchParams.get('name'),
            ptype: 'read',
            user: 'ornek@example.invalid',
            allowed: true,
            reason: 'allowed',
            governed: true,
            layers: { role: true, access_rule: true, share: false },
            rules: [],
          });
        // The mock server knows one record type. The two `PLT ` types borrow its answers.
        let sent = request;
        const record = path.split('/').find((part) => part.startsWith('PLT ') && part in names);
        if (path.endsWith('get_doctype') && isRaw(doctype)) {
          url.searchParams.set('doctype', SAMPLE);
          sent = new Request(url, request);
          url.searchParams.set('asked', doctype ?? '');
        } else if (record) {
          url.pathname = path.replace(record, SAMPLE);
          // The mock server refuses a field that it does not know.
          const fields = url.searchParams.get('fields');
          if (fields) url.searchParams.set('fields', fields.replace(',"ref_type"', ''));
          sent = new Request(url, request);
        }
        const response = await send(sent);
        const edit = edits.find(([end]) => path.endsWith(end))?.[1];
        if (!response.ok || !(edit || record)) return response;
        const body = await response.json();
        edit?.(body, url);
        if (record)
          for (const row of [body.data].flat())
            if (row && typeof row === 'object') row.ref_type = long;
        return new Response(JSON.stringify(body), {
          status: response.status,
          headers: response.headers,
        });
      };
    },
    {
      names: NAMES,
      type: TYPE,
      long: LONG,
      role: ROLE,
      scenarioKey: MOCK_SCENARIO_KEY,
      scenarioName: scenario,
    },
  );
  await page.goto(path);
}

/** Raw names that a screen must not show. The form "Ad (Ham)" that keeps equal names apart is allowed. */
const RAW = Object.entries(NAMES).filter(([raw, name]) => raw !== name);
function rawNamesIn(texts: string[]) {
  return texts.filter((text) =>
    RAW.some(([raw, name]) =>
      new RegExp(`(?<![\\p{L}\\d])${raw}(?![\\p{L}\\d])`, 'u').test(
        text.replaceAll(`${name} (${raw})`, ''),
      ),
    ),
  );
}

/** All text a person sees or hears: page text, labels, tooltips, placeholders and the tab title. */
const rawNames = async (page: Page) =>
  rawNamesIn(
    await page.evaluate(() => {
      const found: string[] = [document.title];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement;
        // antd keeps the option value here. The label names the option, so the value is never read out.
        if (!parent || parent.closest('script, style, [role="option"][aria-label]')) continue;
        found.push(walker.currentNode.textContent ?? '');
      }
      for (const el of document.querySelectorAll('[aria-label], [title], [placeholder]'))
        for (const name of ['aria-label', 'title', 'placeholder'])
          found.push(el.getAttribute(name) ?? '');
      return found;
    }),
  );

async function expectDisplayNames(page: Page) {
  await expect.poll(() => rawNames(page)).toEqual([]);
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

/** Opens an antd select, types a search and picks the option with this label. */
async function pick(page: Page, label: string, search: string, option: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.focus();
  await page.keyboard.press('ArrowDown');
  if (search) await input.fill(search);
  const item = page.locator('.ant-select-dropdown:visible .ant-select-item-option', {
    hasText: option,
  });
  await expect(item).toHaveCount(1);
  await expectDisplayNames(page);
  // The only match is active, so Enter picks it.
  if (search) await page.keyboard.press('Enter');
  else await item.click();
  await expect(page.locator('.ant-select-selection-item', { hasText: option })).not.toHaveCount(0);
}

test('no registered page shows a technical type name', async ({ page }) => {
  test.setTimeout(90_000);
  await openWith(page, '/');
  for (const { path } of moduleRegistrations) {
    await page.goto(path);
    // A page that this account may not open shows a note instead of a heading.
    await expect(page.getByRole('main').locator('h1, p').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectDisplayNames(page);
  }
});

test('the role matrix, permissions and change log use display names', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('set_role_permission')) sent.push(request.postData() ?? '');
  });
  await openWith(page, '/administration');
  const main = page.getByRole('main');
  await pick(page, 'Rol', '', ROLE);
  const matrix = main.getByRole('region', { name: `Rol matrisi: ${ROLE}` });
  await expect(matrix.getByRole('rowheader', { name: 'Özel Alan' }).first()).toBeVisible();
  // The billing permission is not a record type, so it has no row.
  await expect(matrix.getByRole('rowheader', { name: /billing/ })).toHaveCount(0);
  // The table shows display names only, so the add field takes a display name too.
  for (const name of ['Alış Vergisi Şablonu', TYPE]) {
    await main.getByLabel('Kayıt türü ekle', { exact: true }).fill(name);
    await main.getByRole('button', { name: 'Ekle', exact: true }).click();
  }
  await expect(matrix.getByRole('rowheader', { name: 'Alış Vergisi Şablonu' })).toHaveCount(2);
  await matrix.getByRole('checkbox', { name: 'Kota, düzey 0, Düzenleme' }).check();
  await matrix.getByRole('checkbox', { name: 'Alış Vergisi Şablonu, düzey 1, Düzenleme' }).check();
  await main.getByRole('button', { name: 'Kaydet', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Kota, Düzenleme');
  await expect(dialog).toContainText('Alış Vergisi Şablonu (Alan düzeyi 1), Düzenleme');
  await expectDisplayNames(page);
  await dialog.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
  // The request keeps the technical name.
  await expect.poll(() => sent.join()).toContain(`"doctype":"${LONG}"`);

  await expect(main.getByText('Kota: ORNEK-0001')).toBeVisible();
  await expect(main.getByText('Yalnız Alış Vergisi Şablonu')).toBeVisible();
  await main.getByText('Ayrıntı', { exact: true }).first().click();
  await expectDisplayNames(page);
  await main.locator('[data-node-key="rules"]').click();
  await expect(
    main.getByRole('definition').getByText('Alış Vergisi Şablonu', { exact: true }),
  ).toBeVisible();
  await expectDisplayNames(page);
});

test('two types with the same display name stay apart when a permission changes', async ({
  page,
}) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('set_role_permission')) sent.push(request.postData() ?? '');
  });
  await openWith(page, '/administration');
  const main = page.getByRole('main');
  await pick(page, 'Rol', '', ROLE);
  const matrix = main.getByRole('region', { name: `Rol matrisi: ${ROLE}` });
  for (const name of ['Lead', 'Potansiyel Müşteri (Prospect)']) {
    await main.getByLabel('Kayıt türü ekle', { exact: true }).fill(name);
    await main.getByRole('button', { name: 'Ekle', exact: true }).click();
  }
  await expect(matrix.getByRole('rowheader', { name: 'Potansiyel Müşteri (Lead)' })).toHaveCount(2);
  await matrix
    .getByRole('checkbox', { name: 'Potansiyel Müşteri (Prospect), düzey 0, Düzenleme' })
    .check();
  await main.getByRole('button', { name: 'Kaydet', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Potansiyel Müşteri (Prospect), Düzenleme');
  await expectDisplayNames(page);
  await dialog.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
  await expect.poll(() => sent.join()).toContain('"doctype":"Prospect"');
  expect(sent.join()).not.toContain('Lead');
});

// The fake answer exists only for the technical name. So the result proves what the panel asked for.
test('the access check takes and shows the display name', async ({ page }) => {
  await openWith(page, '/administration');
  const form = page.locator('form', { has: page.getByRole('button', { name: 'Erişimi açıkla' }) });
  await form.getByLabel('Kayıt türü', { exact: true }).fill('kota');
  await form.getByLabel('Kayıt', { exact: true }).fill('ORNEK-0001');
  await form.getByRole('button', { name: 'Erişimi açıkla' }).click();
  await expect(page.getByRole('main').getByText('Kota: ORNEK-0001').last()).toBeVisible();
  await expectDisplayNames(page);
});

test('data transfer finds a type by its display name and its technical name', async ({ page }) => {
  await openWith(page, '/data-transfer');
  await pick(page, 'İçe aktarılacak kayıt türü', 'vergisi', 'Alış Vergisi Şablonu');
  await pick(page, 'Dışa aktarılacak kayıt türü', 'quota', 'Kota');
  await expectDisplayNames(page);
});

test('customisation finds a type by its display name and its technical name', async ({ page }) => {
  await openWith(page, '/administration/customization');
  await pick(page, 'Belge türü', 'quota', 'Kota');
  await pick(page, 'Belge türü', 'alış', 'Alış Vergisi Şablonu');
  await expectDisplayNames(page);
});

test('a proposal shows the display name of its target', async ({ page }) => {
  await openWith(page, '/ai-operations');
  const main = page.getByRole('main');
  await expect(main.getByText('Kota X: Düzenleme')).toBeVisible();
  await main.getByRole('button', { name: 'İncele' }).first().click();
  await expect(main.getByText('Alış Vergisi Şablonu', { exact: true })).toBeVisible();
  await expectDisplayNames(page);
  await main.getByRole('button', { name: 'İncele' }).nth(1).click();
  await expect(main.getByRole('heading', { name: 'Kota X: Düzenleme' })).toBeVisible();
  await expectDisplayNames(page);
});

test('the removal preview of a module lists display names', async ({ page }) => {
  await openWith(page, '/administration/modules', 'moduller-acik');
  const row = page.getByRole('list', { name: 'Kurulu modüller' });
  const table = page.getByRole('row', { name: /^notes\b/ });
  await expect(row.or(table).first()).toBeVisible();
  if (await row.isVisible()) await row.getByRole('button', { name: /^notes\b/ }).click();
  const scope = (await table.isVisible()) ? table : page.getByRole('dialog', { name: 'notes' });
  await scope.getByRole('button', { name: 'Kaldır' }).click();
  const preview = page.getByRole('region', { name: /notes kaldırma önizlemesi/i });
  await expect(preview.getByRole('cell', { name: 'Alış Vergisi Şablonu' })).toBeVisible();
  await expectDisplayNames(page);
});

test('a list and a record outside the menu use display names', async ({ page }) => {
  await openWith(page, `/platform-core/${encodeURIComponent(LONG)}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText('Alış Vergisi Şablonu');
  await expect(main.getByText('ORNEK-0001').first()).toBeVisible();
  await expect(page).toHaveTitle('Alış Vergisi Şablonu - corecore');
  await expectDisplayNames(page);

  await page.goto(`/platform-core/${encodeURIComponent(TYPE)}/ORNEK-0003`);
  await expect(page.locator('.rv-header-breadcrumbs')).toContainText('/ Kota / ORNEK-0003');
  await expect(page.getByText('Alış Vergisi Şablonu ara...')).toBeVisible();
  await expectDisplayNames(page);
});

test('the list of record types uses display names', async ({ page }) => {
  await openWith(page, '/core/DocType');
  await expect(page.getByRole('main').getByText('Alış Vergisi Şablonu').first()).toBeVisible();
  await expectDisplayNames(page);
});
