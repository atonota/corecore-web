// CW-P157 (VIEW-20): the panel measures its API and user action coverage.
// Isolated sample data only. No production data, no live server.
import { cleanup, render, screen, within } from '@testing-library/react';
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
  PANEL_PACKAGE_SURFACES,
  type CoverageInput,
  type CoverageRow,
} from '@/modules/app-modules/coverage';
import type { AppModuleManifest } from '@/modules/app-modules/model';
import { ModuleProvider, type ModuleClient } from '@/modules/runtime';

type Bootstrap = Awaited<ReturnType<ApiClient['getBootstrap']>>;
type Sidebar = Bootstrap['sidebars'][number];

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
      ['tasks', 'module', 'tasks', 'unauthorized'],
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
});

/** A stand-in for the shared API client of one company. */
function companyApi(company: {
  bootstrap?: Error;
  manifest?: Error;
  readable: readonly string[];
  failing?: readonly string[];
}) {
  const getDocType = vi.fn(async (doctype: string) => {
    if (company.failing?.includes(doctype)) throw new ApiError({ kind: 'network', status: 0 });
    if (!company.readable.includes(doctype)) throw new ApiError({ kind: 'forbidden', status: 403 });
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
      return { sidebars } as unknown as Bootstrap;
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

  it('rejects for an unauthorized role instead of drawing a matrix', async () => {
    const denied = new ApiError({ kind: 'forbidden', status: 403 });
    const c = companyApi({ readable: [], manifest: denied });
    await expect(createAppModulesClient(c.api).measureCoverage?.()).rejects.toMatchObject({
      kind: 'forbidden',
    });
    expect(c.getDocType).not.toHaveBeenCalled();
  });
});

function openPage(client: ModuleClient) {
  return render(
    <LanguageProvider initialLanguage="tr" allowPseudo={false}>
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
    expect(within(external).getByText('notes_list').closest('li')).toHaveTextContent(
      'Karşılığı yok',
    );
    expect(within(external).getByText('tasks').closest('li')).toHaveTextContent('Yetkisiz');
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
});
