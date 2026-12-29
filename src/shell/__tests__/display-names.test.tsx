import { screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSetTenantTerms } from '@/app/locale';
import RecordRoute from '@/app/RecordRoute';
import type { CollectionDefinition } from '@/views/collection';

import { AppShell } from '../layout/AppShell';
import CollectionRoute from '../pages/CollectionRoute';
import RecordPage from '../pages/RecordPage';
import { render } from '../testing/turkish';
import type { RecordAddress, ShellSidebar, ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';

/** The menu names of the sample server, in two profile languages. */
const MENU: Record<string, ShellSidebar[]> = {
  tr: [
    {
      id: 'HR',
      label: 'İnsan Kaynakları',
      module: 'hr',
      links: [
        { label: 'İzin Talebi', doctype: 'Leave Application' },
        { label: 'İzin Türü', doctype: 'Leave Type' },
      ],
    },
  ],
  en: [
    {
      id: 'HR',
      label: 'Human Resources',
      module: 'hr',
      links: [{ label: 'Leave requests', doctype: 'Leave Application' }],
    },
  ],
};

const definition: CollectionDefinition = {
  doctype: 'Leave Application',
  label: 'Leave Application',
  titleField: 'name',
  sensitivity: 'standard',
  columns: [
    {
      fieldname: 'name',
      label: 'Kod',
      type: 'text',
      choices: [],
      sensitivity: 'standard',
      filterable: false,
      sortable: true,
    } as unknown as CollectionDefinition['columns'][number],
  ],
};

const META = {
  schema: {
    name: 'Leave Application',
    module: 'HR',
    title_field: null,
    search_fields: '',
    sort_field: null,
    sensitivity: 'standard',
    fields: [
      ['leave_type', 'Leave Type'],
      ['company', 'Company'],
    ].map(([fieldname, options]) => ({
      fieldname,
      fieldtype: 'Link',
      label: fieldname,
      options,
      component: 'link-select',
      sensitivity: 'standard',
      read_only: false,
    })),
  },
  meta_hash: 'a'.repeat(64),
  perm_version: 'b'.repeat(64),
  child_tables: {},
  catalog_version: 1,
  mobile_cache_allowed: false,
};

const requestDocument = vi.fn(async ({ path }: { path: string }) => ({
  ok: true as const,
  status: 200,
  etag: undefined,
  body: path.includes('get_doctype')
    ? { message: META }
    : { data: { name: 'HR-LAP-0001', modified: '2026-11-23 10:00:00', docstatus: 0 } },
}));

function Record(address: RecordAddress) {
  return <RecordRoute {...address} api={{ requestDocument } as never} />;
}

const list = vi.fn(() => Promise.resolve({ data: [{ name: 'HR-LAP-0001' }], hasNextPage: false }));

/** Stable parts, as in the app: a language change replaces only the profile code. */
const collection: NonNullable<ShellViewData['collection']> = {
  loadDefinition: () => Promise.resolve(definition),
  source: { list },
  title: () => 'Leave Application',
};
const record = { Component: Record };

function tree(
  path: string,
  loadSidebars: () => Promise<ShellSidebar[]>,
  extra: Partial<ShellViewData> = {},
  child?: JSX.Element,
) {
  return (
    <MemoryRouter initialEntries={[path]}>
      {child}
      <ViewDataProvider
        value={{ collection, record, navigation: navigationOf(loadSidebars), ...extra }}
      >
        <AppShell>
          <Routes>
            <Route path="/:module/:doctype" element={<CollectionRoute />} />
            <Route path="/:module/:doctype/:name" element={<RecordPage />} />
          </Routes>
        </AppShell>
      </ViewDataProvider>
    </MemoryRouter>
  );
}

const navigations = new WeakMap<object, NonNullable<ShellViewData['navigation']>>();
function navigationOf(loadSidebars: () => Promise<ShellSidebar[]>) {
  const known = navigations.get(loadSidebars) ?? { loadSidebars };
  navigations.set(loadSidebars, known);
  return known;
}

beforeEach(() => {
  document.title = 'corecore';
  list.mockClear();
});

const main = () => within(screen.getByRole('main'));

describe('pages use the menu name of a record type', () => {
  it('shows the menu name in the list title, the table caption and the browser tab', async () => {
    render(tree('/hr/leave-application', () => Promise.resolve(MENU['tr']!)));
    expect(
      await main().findByRole('heading', { level: 1, name: 'İzin Talebi' }),
    ).toBeInTheDocument();
    expect(main().getByRole('heading', { level: 2, name: 'İzin Talebi' })).toBeInTheDocument();
    expect(await main().findByRole('table', { name: /İzin Talebi/ })).toBeInTheDocument();
    expect(main().queryByText(/Leave Application/)).not.toBeInTheDocument();
    expect(document.title).toBe('İzin Talebi - corecore');
  });

  it('loads the list once when the menu arrives after the list', async () => {
    let release: (menu: ShellSidebar[]) => void = () => undefined;
    const late = new Promise<ShellSidebar[]>((resolve) => {
      release = resolve;
    });
    render(tree('/hr/leave-application', () => late));
    // Without the menu the page keeps the raw name.
    expect(await main().findByRole('table', { name: /Leave Application/ })).toBeInTheDocument();
    release(MENU['tr']!);
    expect(await main().findByRole('table', { name: /İzin Talebi/ })).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('shows the menu names in the record path, the link search and the browser tab', async () => {
    const r = render(tree('/hr/leave-application/HR-LAP-0001', () => Promise.resolve(MENU['tr']!)));
    const path = await main().findByRole('navigation', { name: 'Sayfa yolu' });
    await waitFor(() =>
      expect(path).toHaveTextContent('İnsan Kaynakları / İzin Talebi / HR-LAP-0001'),
    );
    expect(main().getByText('İzin Türü ara...')).toBeInTheDocument();
    // A type outside the menu has no other name, so its raw name stays.
    expect(main().getByText('Company ara...')).toBeInTheDocument();
    expect(document.title).toBe('HR-LAP-0001 - İzin Talebi - corecore');
    // The technical name stays in the attributes.
    expect(document.querySelector('form[data-doctype="Leave Application"]')).not.toBeNull();
    r.unmount();
    expect(document.title).toBe('corecore');
  });

  it('follows the menu when the profile language changes', async () => {
    let language = 'tr';
    const load = () => Promise.resolve(MENU[language]!);
    const r = render(tree('/hr/leave-application', load, { profileLanguageCode: 'tr' }));
    expect(
      await main().findByRole('heading', { level: 1, name: 'İzin Talebi' }),
    ).toBeInTheDocument();
    language = 'en';
    r.rerender(tree('/hr/leave-application', load, { profileLanguageCode: 'en' }));
    expect(
      await main().findByRole('heading', { level: 1, name: 'Leave requests' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Leave requests - corecore'));
  });

  it('gives the page the same tenant term as the menu', async () => {
    function Terms() {
      const setTerms = useSetTenantTerms();
      useEffect(() => {
        setTerms({
          language: 'tr',
          version: '1',
          overrides: [
            { source_text: 'İzin Talebi', translated_text: 'İzin Başvurusu', context: null },
          ],
        });
      }, [setTerms]);
      return null;
    }
    render(tree('/hr/leave-application', () => Promise.resolve(MENU['tr']!), {}, <Terms />));
    expect(
      await main().findByRole('heading', { level: 1, name: 'İzin Başvurusu' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'İzin Başvurusu' })).toBeInTheDocument();
  });
});
