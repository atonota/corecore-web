// CW-P157 (VIEW-20): the panel measures its API and user action coverage.
// Isolated sample data only. No production data, no live server.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { moduleRegistrations } from '@/modules';
import { createAppModulesClient } from '@/modules/app-modules/client';
import CoveragePage from '@/modules/app-modules/CoveragePage';
import {
  assertCoverage,
  coverageGaps,
  measureCoverage,
  menuDoctypes,
  PANEL_PACKAGE_SURFACES,
  type CoverageInput,
  type CoverageMatrix,
  type CoverageRow,
} from '@/modules/app-modules/coverage';
import type { AppModuleManifest } from '@/modules/app-modules/model';
import { ModuleProvider, type ModuleClient } from '@/modules/runtime';

type Bootstrap = Awaited<ReturnType<ApiClient['getBootstrap']>>;
type Sidebar = Bootstrap['sidebars'][number];
type SidebarItem = NonNullable<Sidebar['data']['items']>[number];

const manifest: AppModuleManifest = {
  version: 1,
  apps: [
    {
      name: 'notes',
      screens: [{ id: 'overview', title: 'Not özeti' }],
      help_topics: [],
      tools: [{ name: 'notes_list' }],
    },
  ],
  closed_apps: [{ name: 'tasks', reason: 'closed_by_site' }],
};

const sidebars: Sidebar[] = [
  {
    name: 'Satış',
    data: {
      app: 'sample_core',
      label: 'Satış',
      module: 'Selling',
      items: [
        { label: 'Siparişler', link_type: 'DocType', link_to: 'Sample Order' },
        { label: 'Teklifler', link_type: 'DocType', link_to: 'Sample Quote' },
        { label: 'Kasa', link_type: 'Page', link_to: 'sample-pos' },
        { label: 'Ürünler', link_type: 'DocType', link_to: 'Sample Item' },
        { label: 'Gizli', link_type: 'Page', link_to: 'hidden-page', hidden: 1 },
      ],
    },
  },
  {
    name: 'Notlar',
    data: {
      app: 'notes',
      label: 'Notlar',
      module: 'Notes',
      items: [{ label: 'Notlar', link_type: 'DocType', link_to: 'Note' }],
    },
  },
];

const sidebar = (name: string, module: string, items: SidebarItem[]): Sidebar => ({
  name,
  data: { app: 'sample_core', label: name, module, items },
});

const input = (over: Partial<CoverageInput> = {}): CoverageInput => ({
  manifest,
  sidebars,
  permissions: new Map([
    ['Sample Order', true],
    ['Sample Quote', false],
    ['Note', true],
  ]),
  surfaces: PANEL_PACKAGE_SURFACES,
  ...over,
});

const pick = (rows: readonly CoverageRow[]) =>
  rows.map((r) => [r.owner, r.kind, r.id, r.status] as const);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('VIEW-20 coverage matrix', () => {
  it('compares authorized journeys with registered screens and actions, core apart from packages', () => {
    const matrix = measureCoverage(input());
    expect(pick(matrix.core)).toEqual([
      ['sample_core', 'menu', 'Satış/Sample Order', 'covered'],
      ['sample_core', 'menu', 'Satış/Sample Quote', 'unauthorized'],
      ['sample_core', 'menu', 'Satış/sample-pos', 'missing'],
      ['sample_core', 'menu', 'Satış/Sample Item', 'untested'],
    ]);
    expect(pick(matrix.external)).toEqual([
      ['notes', 'menu', 'Notlar/Note', 'covered'],
      ['notes', 'screen', 'overview', 'missing'],
      ['notes', 'action', 'notes_list', 'missing'],
      ['tasks', 'module', 'tasks', 'closed'],
    ]);
  });

  it('keeps the framework and the platform core apart from packages when the server lists them', () => {
    const own = (name: string): AppModuleManifest['apps'][number] => ({
      name,
      screens: [],
      help_topics: [],
      tools: [{ name: `${name}_tool` }],
    });
    const row = { label: 'Kiracılar', link_type: 'DocType', link_to: 'Sample Order' } as const;
    const matrix = measureCoverage(
      input({
        manifest: { ...manifest, apps: [own('frappe'), own('platform_core'), own('notes')] },
        sidebars: [
          { name: 'Platform', data: { app: 'platform_core', label: 'Platform', items: [row] } },
        ] as unknown as Sidebar[],
        workspaces: [{ name: 'Home', title: 'Ana sayfa', app: 'frappe' }] as never,
        installedApps: ['frappe', 'platform_core', 'notes'],
      }),
    );
    expect(pick(matrix.core)).toEqual([
      ['platform_core', 'menu', 'Platform/Sample Order', 'covered'],
      ['frappe', 'workspace', 'Home', 'missing'],
      ['frappe', 'action', 'frappe_tool', 'missing'],
      ['platform_core', 'action', 'platform_core_tool', 'missing'],
    ]);
    expect(pick(matrix.external)).toEqual([
      ['notes', 'action', 'notes_tool', 'missing'],
      ['tasks', 'module', 'tasks', 'closed'],
    ]);
  });

  it('reports an undefined screen and an action without a counterpart apart and fails the gate', () => {
    const matrix = measureCoverage(input());
    expect(coverageGaps(matrix).map((r) => `${r.owner}:${r.kind}:${r.id}`)).toEqual([
      'sample_core:menu:Satış/sample-pos',
      'notes:screen:overview',
      'notes:action:notes_list',
    ]);
    expect(() => assertCoverage(matrix)).toThrow(/notes:action:notes_list/);
  });

  it('does not count a registered counterpart as covered without server evidence', () => {
    const matrix = measureCoverage(
      input({
        surfaces: { screens: new Set(['notes/overview']), actions: new Set(['notes/notes_list']) },
      }),
    );
    expect(pick(matrix.external).slice(1, 3)).toEqual([
      ['notes', 'screen', 'overview', 'untested'],
      ['notes', 'action', 'notes_list', 'untested'],
    ]);
    expect(coverageGaps(matrix).map((r) => r.id)).toEqual(['Satış/sample-pos']);
  });

  it('lists a visible URL row as a gap and leaves the dividers out', () => {
    const items: SidebarItem[] = [
      { type: 'Section Break', label: 'Bölüm', link_type: 'DocType' },
      { type: 'Section Break', label: 'Bağlı bölüm', link_type: 'DocType', link_to: 'Note' },
      { type: 'Spacer' },
      { type: 'Link', label: 'Yardım', link_type: 'URL', url: 'https://yardim.example.test' },
      { type: 'Link', label: 'Gizli', link_type: 'URL', url: '/gizli', hidden: 1 },
    ];
    const rows = [sidebar('Destek', 'Support', items)];
    const matrix = measureCoverage(input({ sidebars: rows }));
    expect(matrix.core.map((r) => [r.title, r.id, r.status])).toEqual([
      ['Yardım', 'Destek/https://yardim.example.test', 'missing'],
    ]);
    expect(menuDoctypes(rows)).toEqual([]);
  });

  it('counts a type that the panel menu drops as a gap, not as covered', () => {
    const readable = new Map([
      ['Item-Price', true],
      ['Sample Order', true],
      ['Sample Quote', true],
      ['Sample Item', true],
      ['Refused-Type', false],
    ]);
    const link = (doctype: string): SidebarItem => ({ link_type: 'DocType', link_to: doctype });
    const statuses = (rows: Sidebar[], installedApps: string[] = []) =>
      measureCoverage(input({ sidebars: rows, permissions: readable, installedApps })).core.map(
        (r) => r.status,
      );
    // The address of this name opens another type. A refused type stays refused.
    expect(
      statuses([
        sidebar('Fiyat', 'Selling', [
          link('Item-Price'),
          link('Sample Order'),
          link('Refused-Type'),
        ]),
      ]),
    ).toEqual(['missing', 'covered', 'unauthorized']);
    // `/panel/...` is a reserved address, so the menu drops the whole group.
    expect(statuses([sidebar('Panel', 'Panel', [link('Sample Quote')])])).toEqual(['missing']);
    // The menu drops the group of an app that is not installed.
    expect(statuses([sidebar('Satış', 'Selling', [link('Sample Item')])], ['frappe'])).toEqual([
      'missing',
    ]);
    // A type that another group opens still has its list page.
    expect(
      statuses([
        sidebar('Panel', 'Panel', [link('Sample Quote')]),
        sidebar('Satış', 'Selling', [link('Sample Quote')]),
      ]),
    ).toEqual(['covered', 'covered']);
  });
});

type Workspace = Bootstrap['workspaces'][number];
const workspace = (name: string, over: Partial<Workspace> = {}): Workspace => ({
  app: null,
  icon: null,
  module: null,
  name,
  parent_page: null,
  title: name,
  ...over,
});

describe('VIEW-20 workspaces, cut replies and groups', () => {
  it('counts a workspace without a menu row as a gap, and one with a row only once', () => {
    const matrix = measureCoverage(
      input({
        sidebars: [
          sidebar('Ana', 'Home', [
            { link_type: 'Workspace', link_to: 'Satış Alanı', label: 'Satış alanı' },
            { link_type: 'Workspace', link_to: 'Saklı Alan', hidden: 1 },
          ]),
        ],
        workspaces: [
          workspace('Satış Alanı'),
          workspace('Saklı Alan'),
          workspace('Not Alanı', { app: 'notes', title: 'Not alanı' }),
        ],
      }),
    );
    expect(pick(matrix.core)).toEqual([
      ['sample_core', 'menu', 'Ana/Satış Alanı', 'missing'],
      ['core', 'workspace', 'Saklı Alan', 'missing'],
    ]);
    expect(pick(matrix.external)[0]).toEqual(['notes', 'workspace', 'Not Alanı', 'missing']);
  });

  it('counts a type whose definition the list page refuses as a gap', async () => {
    const { api } = companyApi({ readable: ['Sample Order', 'Note'], cut: ['Note'] });
    const matrix = await createAppModulesClient(api).measureCoverage?.();
    expect(matrix?.external[0]).toMatchObject({ id: 'Notlar/Note', status: 'missing' });
    expect(matrix?.core[0]?.status).toBe('covered');
  });

  it('marks the matrix and fails the gate when the server cut the menu off', async () => {
    const { api } = companyApi({ readable: [], menuCut: true });
    const matrix = await createAppModulesClient(api).measureCoverage?.();
    expect(matrix?.menuCut).toBe(true);
    expect(() => assertCoverage({ core: [], external: [], menuCut: true })).toThrow(/menu_cut/);
  });
});

/** A stand-in for the shared API client of one company. */
function companyApi(company: {
  bootstrap?: Error;
  manifest?: Error;
  readable: readonly string[];
  failing?: readonly string[];
  /** Types whose definition is over the server's size limit. */
  cut?: readonly string[];
  menuCut?: boolean;
}) {
  const getDocType = vi.fn(async (doctype: string) => {
    if (company.failing?.includes(doctype)) throw new ApiError({ kind: 'network', status: 0 });
    if (!company.readable.includes(doctype)) throw new ApiError({ kind: 'forbidden', status: 403 });
    if (company.cut?.includes(doctype)) return { status: 'fresh', meta: { truncated: true } };
    return { status: 'not_modified' as const, etag: undefined };
  });
  const api = {
    requestDocument: vi.fn(async () =>
      company.manifest
        ? { ok: false as const, status: 403, error: company.manifest }
        : { ok: true as const, status: 200, body: { message: manifest } },
    ),
    getBootstrap: vi.fn(async () => {
      if (company.bootstrap) throw company.bootstrap;
      const reply = company.menuCut
        ? { sidebars: [], workspaces: [], installed_apps: [], truncated: true }
        : { sidebars };
      return reply as unknown as Bootstrap;
    }),
    getDocType,
  } as unknown as Pick<ApiClient, 'requestDocument' | 'getBootstrap' | 'getDocType'>;
  return { api, getDocType };
}

describe('VIEW-20 measurement through the module client', () => {
  it('measures two companies separately with the server permission answer', async () => {
    const a = companyApi({ readable: ['Sample Order', 'Sample Quote', 'Sample Item', 'Note'] });
    const b = companyApi({ readable: ['Sample Order'], failing: ['Sample Item'] });
    const measuredA = await createAppModulesClient(a.api).measureCoverage?.();
    const measuredB = await createAppModulesClient(b.api).measureCoverage?.();
    expect(measuredA?.external[0]?.status).toBe('covered');
    expect(measuredB?.external[0]?.status).toBe('unauthorized');
    expect(pick(measuredB?.core ?? []).map((r) => r[3])).toEqual([
      'covered',
      'unauthorized',
      'missing',
      'untested',
    ]);
    // Each DocType is asked once. The Page link and the hidden row are not asked.
    expect(a.getDocType.mock.calls.map((c) => c[0])).toEqual([
      'Sample Order',
      'Sample Quote',
      'Sample Item',
      'Note',
    ]);
  });

  it('fails when no type question gets an answer, so the page keeps the old result', async () => {
    const { api, getDocType } = companyApi({ readable: ['Sample Order'] });
    getDocType.mockRejectedValue(new ApiError({ kind: 'rate_limited', status: 429 }));
    await expect(createAppModulesClient(api).measureCoverage?.()).rejects.toMatchObject({
      kind: 'rate_limited',
    });
  });

  it('passes the end of the session on instead of drawing untested rows', async () => {
    const { api, getDocType } = companyApi({ readable: ['Sample Order'] });
    getDocType.mockRejectedValueOnce(new ApiError({ kind: 'session_expired', status: 401 }));
    await expect(createAppModulesClient(api).measureCoverage?.()).rejects.toMatchObject({
      kind: 'session_expired',
    });
  });

  it('rejects for an unauthorized role instead of drawing a matrix', async () => {
    const denied = new ApiError({ kind: 'forbidden', status: 403 });
    const c = companyApi({ readable: [], manifest: denied });
    await expect(createAppModulesClient(c.api).measureCoverage?.()).rejects.toMatchObject({
      kind: 'forbidden',
    });
    expect(c.getDocType).not.toHaveBeenCalled();
  });
});

function openPage(client: ModuleClient, language: 'tr' | 'en' = 'tr') {
  return render(
    <LanguageProvider initialLanguage={language} allowPseudo={false}>
      <MemoryRouter>
        <ModuleProvider
          value={{ tenant: 'ornek-sirket', user: 'yonetici@example.test', mode: 'example', client }}
        >
          <CoveragePage />
        </ModuleProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

describe('VIEW-20 coverage page', () => {
  it('is a registered administration page hidden from reseller accounts', () => {
    const entry = moduleRegistrations.find((m) => m.id === 'panel-coverage');
    expect(entry?.path).toBe('/administration/coverage');
    expect(entry?.excludes).toContain('Reseller Customer Link');
  });

  it('shows core and package matrices apart and lists the gaps', async () => {
    const { api } = companyApi({ readable: ['Sample Order', 'Note'] });
    openPage({ appModules: () => Promise.resolve(createAppModulesClient(api)) });
    const gaps = await screen.findByRole('list', { name: 'Karşılığı olmayan yollar' });
    expect(within(gaps).getAllByRole('listitem')).toHaveLength(3);
    const core = screen.getByRole('list', { name: 'Çekirdek' });
    const external = screen.getByRole('list', { name: 'Dış paketler' });
    expect(within(core).getByText('Kasa').closest('li')).toHaveTextContent('Karşılığı yok');
    expect(within(core).getByText('Teklifler').closest('li')).toHaveTextContent('Yetkisiz');
    // The reader sees the word for the core, never the internal app name the server sends.
    for (const item of within(core).getAllByRole('listitem')) {
      expect(item).toHaveTextContent('Çekirdek ·');
    }
    for (const list of [gaps, external]) {
      expect(list).not.toHaveTextContent(/platform_core|notes|tasks/);
      expect(within(list).getByText('Not özeti').closest('li')).toHaveTextContent('Dış paket 1');
      const action = within(list).getByText('İşlem 1').closest('li');
      expect(action).toHaveTextContent('Dış paket 1');
      expect(action).toHaveTextContent('Karşılığı yok');
    }
    expect(within(external).getByText('Dış paket 2').closest('li')).toHaveTextContent('Kapalı');
  });

  it('shows the refusal and retries when the role may not read the manifest', async () => {
    const denied = new ApiError({ kind: 'forbidden', status: 403 });
    const c = companyApi({ readable: [], manifest: denied });
    openPage({ appModules: () => Promise.resolve(createAppModulesClient(c.api)) });
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Çekirdek' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(c.api.requestDocument).toHaveBeenCalledTimes(2);
  });

  const row = (over: Partial<CoverageRow> = {}): CoverageRow => ({
    owner: 'core',
    kind: 'menu',
    id: 'Satış/Sample Order',
    title: 'Siparişler',
    status: 'covered',
    ...over,
  });
  /** A client whose measurement the test controls. */
  const openWith = (measure: () => Promise<CoverageMatrix>, language: 'tr' | 'en' = 'tr') => {
    const client = { ...createAppModulesClient(companyApi({ readable: [] }).api) };
    client.measureCoverage = measure;
    const loadClient = () => Promise.resolve(client);
    return openPage({ appModules: loadClient }, language);
  };

  it('keeps names distinct and hides internal names when the installed app list is cut', async () => {
    const matrix = measureCoverage(
      input({
        menuCut: true,
        sidebars: [],
        installedApps: [],
        manifest: {
          ...manifest,
          apps: [
            {
              name: 'frappe',
              screens: [{ id: 'home', title: 'frappe' }],
              help_topics: [],
              tools: [{ name: 'frappe_sync' }, { name: 'frappe_check' }],
            },
            ...manifest.apps,
          ],
        },
      }),
    );
    openWith(() => Promise.resolve(matrix), 'en');
    const gaps = await screen.findByRole('list', { name: 'Paths without a counterpart' });
    const external = screen.getByRole('list', { name: 'External packages' });
    expect(screen.getByText(/The menu could not be measured\. The server/)).toBeVisible();
    for (const list of [gaps, external]) {
      expect(list).not.toHaveTextContent(/frappe|notes|tasks/);
      for (const name of ['Screen 1', 'Action 1', 'Action 2']) {
        expect(within(list).getByText(name).closest('li')).toHaveTextContent('External package 1');
      }
      expect(within(list).getByText('Not özeti').closest('li')).toHaveTextContent(
        'External package 2',
      );
    }
    expect(within(external).getByText('External package 3').closest('li')).toHaveTextContent(
      'Closed',
    );
    expect(() => assertCoverage(matrix)).toThrow(/menu_cut/);
  });

  it('hides technical fallbacks without removing readable titles shared with their ids', async () => {
    const matrix = measureCoverage(
      input({
        sidebars: [
          {
            name: 'notes_group',
            data: {
              app: 'notes',
              label: ' ',
              items: [
                { link_type: 'Page', link_to: 'notes_list' },
                { link_type: 'Page', link_to: 'notes-list' },
                { link_type: 'Page', link_to: 'notes_edit', label: 'Notu düzenle' },
              ],
            },
          },
          {
            name: 'Notlar',
            data: { app: 'notes', items: [{ link_type: 'Page', link_to: 'Not arşivi' }] },
          },
        ],
        workspaces: [
          workspace('notes_workspace', { app: 'notes', title: '' }),
          workspace('Örnek Çalışma Alanı', { app: 'notes' }),
        ],
        manifest: {
          version: 1,
          closed_apps: [],
          apps: [
            {
              name: 'notes',
              screens: [
                { id: 'notes_list', title: 'notes_list' },
                { id: 'Özet', title: 'Özet' },
              ],
              help_topics: [],
              tools: [],
            },
          ],
        },
      }),
    );
    openWith(() => Promise.resolve(matrix));
    const gaps = await screen.findByRole('list', { name: 'Karşılığı olmayan yollar' });
    const external = screen.getByRole('list', { name: 'Dış paketler' });
    for (const list of [gaps, external]) {
      expect(list).not.toHaveTextContent(/notes_|notes-list/i);
      for (const fallback of ['Menü 1', 'Menü 2', 'Çalışma alanı 1', 'Ekran 1']) {
        expect(within(list).getByText(fallback).closest('li')).toHaveTextContent('Dış paket 1');
      }
      expect(within(list).getByText('Notu düzenle')).toBeVisible();
      expect(within(list).getByText('Not arşivi').closest('li')).toHaveTextContent('Notlar');
      expect(within(list).getByText('Örnek Çalışma Alanı')).toBeVisible();
      expect(within(list).getByText('Özet')).toBeVisible();
    }
    expect(() => assertCoverage(matrix)).toThrow(/notes:menu:notes_group\/notes_list/);
  });

  it('filters technical labels even when they differ from the target and keeps public names', async () => {
    const addresses = ['not_listesi@example.test', 'https://ornek.test/not_listesi', 'e-posta'];
    const external = [
      row({ kind: 'screen', id: 'home', title: 'notes_list' }),
      row({ kind: 'screen', id: 'start', title: 'sample_framework.home' }),
      row({ kind: 'screen', id: 'desk', title: 'frappe.desk' }),
      row({ id: 'General/Intro', title: 'notes_intro', group: 'notes_group' }),
      row({ id: 'General/Info', title: 'Notlar hakkında', group: 'sample_framework.home' }),
      ...addresses.map((title) => row({ id: `General/${title}`, title })),
    ].map((item) => ({ ...item, owner: 'notes', status: 'missing' as const }));
    openWith(() => Promise.resolve({ core: [], external }));
    const gaps = await screen.findByRole('list', { name: 'Karşılığı olmayan yollar' });
    const packages = screen.getByRole('list', { name: 'Dış paketler' });
    for (const list of [gaps, packages]) {
      expect(list).not.toHaveTextContent(/notes_|sample_framework|frappe\.desk/i);
      const titles = ['Ekran 1', 'Ekran 2', 'Ekran 3', 'Menü 1', 'Notlar hakkında', ...addresses];
      for (const title of titles) {
        expect(within(list).getByText(title)).toBeVisible();
      }
    }
  });

  it('does not claim full coverage while some paths are untested, and gives their count', async () => {
    const core = [
      row(),
      row({ id: 'a', status: 'untested' }),
      row({ id: 'b', status: 'untested' }),
    ];
    openWith(() => Promise.resolve({ core, external: [] }));
    const gaps = await screen.findByRole('region', { name: 'Karşılığı olmayan yollar' });
    expect(gaps).toHaveTextContent('Karşılığı olmayan yol bulunmadı.');
    expect(gaps).toHaveTextContent(
      '2 yol sınanmadı. Bu yolların panelde açılıp açılmadığı bilinmiyor.',
    );
    expect(gaps).not.toHaveTextContent('her yolun');
  });

  it('gives the untested count beside the gaps, in English with the right number form', async () => {
    const core = [row({ id: 'a', status: 'untested' }), row({ id: 'b', status: 'missing' })];
    openWith(() => Promise.resolve({ core, external: [] }), 'en');
    const gaps = await screen.findByRole('region', { name: 'Paths without a counterpart' });
    expect(within(gaps).getAllByRole('listitem')).toHaveLength(1);
    expect(gaps).toHaveTextContent('1 path was not tested.');
  });

  it('claims full coverage only when every allowed path is covered', async () => {
    openWith(() => Promise.resolve({ core: [row()], external: [] }));
    expect(await screen.findByText('İzin verilen her yolun panelde karşılığı var.')).toBeVisible();
    expect(screen.queryByText(/sınanmadı/i)).toBeNull();
  });

  it('does not claim coverage when no path was measured', async () => {
    openWith(() => Promise.resolve({ core: [], external: [] }));
    const gaps = await screen.findByRole('region', { name: 'Karşılığı olmayan yollar' });
    expect(gaps).toHaveTextContent('Ölçülecek yol yok.');
    expect(gaps).not.toHaveTextContent('her yolun');
  });

  it('says that the menu could not be measured instead of claiming a result', async () => {
    openWith(() => Promise.resolve({ core: [], external: [], menuCut: true }));
    const gaps = await screen.findByRole('region', { name: 'Karşılığı olmayan yollar' });
    expect(gaps).toHaveTextContent(
      'Menü ölçülemedi. Sunucu menüyü çok büyük olduğu için göndermedi.',
    );
    expect(screen.getByRole('region', { name: 'Çekirdek' })).toHaveTextContent('Menü ölçülemedi.');
    expect(document.body).not.toHaveTextContent('Ölçülecek yol yok.');
    expect(document.body).not.toHaveTextContent('her yolun');
  });

  it('does not claim full coverage from the covered rows when the menu was cut off', async () => {
    openWith(() => Promise.resolve({ core: [row()], external: [], menuCut: true }));
    const gaps = await screen.findByRole('region', { name: 'Karşılığı olmayan yollar' });
    expect(gaps).toHaveTextContent('Menü ölçülemedi.');
    expect(gaps).not.toHaveTextContent('her yolun');
  });

  it('says that no path is allowed when every path is refused or closed', async () => {
    const core = [row({ status: 'unauthorized' }), row({ id: 'tasks', status: 'closed' })];
    openWith(() => Promise.resolve({ core, external: [] }));
    const gaps = await screen.findByRole('region', { name: 'Karşılığı olmayan yollar' });
    expect(gaps).toHaveTextContent('İzin verilen yol yok.');
  });

  it('names the menu group of a menu row', async () => {
    const { api } = companyApi({ readable: ['Sample Order'] });
    openPage({ appModules: () => Promise.resolve(createAppModulesClient(api)) });
    const core = await screen.findByRole('list', { name: 'Çekirdek' });
    expect(within(core).getByText('Kasa').closest('li')).toHaveTextContent(
      'Çekirdek · Menü · Satış',
    );
  });

  it('keeps the old result, marked as old, when measuring again fails', async () => {
    const network = new ApiError({ kind: 'network', status: 0 });
    let finish: (matrix: CoverageMatrix) => void = () => undefined;
    const measure = vi
      .fn<() => Promise<CoverageMatrix>>()
      .mockResolvedValueOnce({ core: [row({ title: 'Eski yol' })], external: [] })
      .mockRejectedValueOnce(network)
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    openWith(measure);
    await screen.findByText('Eski yol');
    await userEvent.click(screen.getByRole('button', { name: 'Yeniden ölç' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByText('Eski yol')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Yeni ölçüm yapılamadı. Ekrandaki sonuç eski.',
    );
    // The old result also stays during the retry.
    await userEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(screen.getByText('Eski yol')).toBeVisible();
    await waitFor(() => expect(measure).toHaveBeenCalledTimes(3));
    finish({ core: [row({ title: 'Yeni yol' })], external: [] });
    expect(await screen.findByText('Yeni yol')).toBeVisible();
    expect(screen.queryByText('Eski yol')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('removes the old result when the server takes the permission away', async () => {
    const measure = vi
      .fn<() => Promise<CoverageMatrix>>()
      .mockResolvedValueOnce({ core: [row({ title: 'Eski yol' })], external: [] })
      .mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403 }));
    openWith(measure);
    await screen.findByText('Eski yol');
    await userEvent.click(screen.getByRole('button', { name: 'Yeniden ölç' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByText('Eski yol')).toBeNull();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('keeps the button, the focus and the old result while it measures again', async () => {
    let finish: (matrix: CoverageMatrix) => void = () => undefined;
    const measure = vi
      .fn<() => Promise<CoverageMatrix>>()
      .mockResolvedValueOnce({ core: [row({ title: 'Eski yol' })], external: [] })
      .mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    openWith(measure);
    await screen.findByText('Eski yol');
    const button = screen.getByRole('button', { name: 'Yeniden ölç' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    const notice = await screen.findByText('Yeniden ölçülüyor. Önceki sonuç ekranda kalır.');
    expect(notice).toHaveAttribute('role', 'status');
    expect(screen.getByText('Eski yol')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Yeniden ölç' })).toBe(button);
    expect(button).toHaveFocus();
    // A second press does not start another measurement.
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(measure).toHaveBeenCalledTimes(2));

    finish({ core: [row({ title: 'Yeni yol' })], external: [] });
    expect(await screen.findByText('Yeni yol')).toBeVisible();
    expect(screen.queryByText('Eski yol')).toBeNull();
    expect(notice).toHaveTextContent('Ölçüm yenilendi.');
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps the focus on the measure button after a failure and a retry', async () => {
    const measure = vi
      .fn<() => Promise<CoverageMatrix>>()
      .mockResolvedValueOnce({ core: [row()], external: [] })
      .mockRejectedValueOnce(new ApiError({ kind: 'network', status: 0 }))
      .mockResolvedValue({ core: [row({ title: 'Yeni yol' })], external: [] });
    openWith(measure);
    await screen.findByText('Siparişler');
    const button = screen.getByRole('button', { name: 'Yeniden ölç' });
    await userEvent.click(button);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(button).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(await screen.findByText('Yeni yol')).toBeVisible();
    expect(button).toHaveFocus();
  });

  it('names the core owner in the screen language and draws repeated targets once each', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const core = [row(), row({ title: 'Siparişler (kısayol)' })];
    openWith(() => Promise.resolve({ core, external: [] }));
    const list = await screen.findByRole('list', { name: 'Çekirdek' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Çekirdek · Menü');
    expect(list).not.toHaveTextContent(/\bcore\b/);
    expect(errors.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([]);
  });
});
