import { renderHook, screen, waitFor, within } from '@testing-library/react';
import { type ReactNode, useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider, localeBundle, useSetTenantTerms } from '@/app/locale';
import RecordRoute from '@/app/RecordRoute';
import type { CollectionDefinition } from '@/views/collection';

import { DisplayNamesContext, typeMatches, useDisplayNames } from '../display-names';
import { AppShell } from '../layout/AppShell';
import CollectionRoute from '../pages/CollectionRoute';
import RecordPage from '../pages/RecordPage';
import { render } from '../testing/turkish';
import { displayNamesFrom, navFromSidebars } from '../nav';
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

type LoadSidebars = NonNullable<ShellViewData['navigation']>['loadSidebars'];

/** Stable parts, as in the app: a language change replaces only the profile code. */
const collection: NonNullable<ShellViewData['collection']> = {
  loadDefinition: () => Promise.resolve(definition),
  source: { list },
  title: () => 'Leave Application',
};
const record = { Component: Record };

function tree(
  path: string,
  loadSidebars: LoadSidebars,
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
function navigationOf(loadSidebars: LoadSidebars) {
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
    // While the menu is on its way, the page has the generic title and never flashes the raw name.
    expect(await main().findByRole('table', { name: /Kayıtlar/ })).toBeInTheDocument();
    expect(main().getByRole('heading', { level: 1, name: 'Kayıtlar' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Leave Application');
    expect(document.title).toBe('Kayıtlar - corecore');
    release(MENU['tr']!);
    expect(await main().findByRole('table', { name: /İzin Talebi/ })).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('keeps the generic title when the menu request fails', async () => {
    render(tree('/hr/leave-application', () => Promise.reject(new Error('network'))));
    expect(await main().findByRole('table', { name: /Kayıtlar/ })).toBeInTheDocument();
    expect(document.title).toBe('Kayıtlar - corecore');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('keeps the generic title when the server refuses the menu', async () => {
    const refused: LoadSidebars = (_signal, onTypeNames) => {
      onTypeNames?.(null);
      return Promise.resolve([]);
    };
    render(tree('/hr/leave-application', refused));
    expect(await main().findByRole('table', { name: /Kayıtlar/ })).toBeInTheDocument();
    expect(document.title).toBe('Kayıtlar - corecore');
  });

  it('shows the raw name when the menu data has no name for the type', async () => {
    render(tree('/hr/leave-application', () => Promise.resolve([])));
    expect(await main().findByRole('table', { name: /Leave Application/ })).toBeInTheDocument();
    expect(document.title).toBe('Leave Application - corecore');
  });

  it('shows the server name of a type outside the menu', async () => {
    const load: LoadSidebars = (_signal, onTypeNames) => {
      onTypeNames?.({ 'Leave Application': 'İzin Talebi', 'Leave Type': 'İzin Türü' });
      return Promise.resolve([]);
    };
    render(tree('/hr/leave-application/HR-LAP-0001', load));
    const path = await main().findByRole('navigation', { name: 'Sayfa yolu' });
    await waitFor(() => expect(path).toHaveTextContent('HR / İzin Talebi / HR-LAP-0001'));
    expect(main().getByText('İzin Türü ara...')).toBeInTheDocument();
  });

  it('shows the display name of a record that is a record type itself', async () => {
    const load: LoadSidebars = (_signal, onTypeNames) => {
      onTypeNames?.({ DocType: 'Kayıt Türü', 'Leave Type': 'İzin Türü' });
      return Promise.resolve([]);
    };
    const answer = requestDocument.getMockImplementation()!;
    requestDocument.mockImplementation(
      async (request) =>
        ({
          ...(await answer(request)),
          body: request.path.includes('get_doctype')
            ? { message: { ...META, schema: { ...META.schema, name: 'DocType', module: 'Core' } } }
            : { data: { name: 'Leave Type', modified: '2026-11-23 10:00:00', docstatus: 0 } },
        }) as never,
    );
    try {
      render(tree('/core/DocType/Leave%20Type', load));
      expect(
        await main().findByRole('heading', { level: 1, name: 'İzin Türü' }),
      ).toBeInTheDocument();
      expect(main().getByRole('navigation', { name: 'Sayfa yolu' })).toHaveTextContent('İzin Türü');
      expect(document.body).not.toHaveTextContent('Leave Type');
      expect(document.title).toMatch(/^İzin Türü - /);
    } finally {
      requestDocument.mockImplementation(answer);
    }
  });

  it('shows no raw name on a record while the menu is on its way', async () => {
    render(tree('/hr/leave-application/HR-LAP-0001', () => new Promise(() => undefined)));
    const path = await main().findByRole('navigation', { name: 'Sayfa yolu' });
    expect(path).toHaveTextContent('Kayıtlar / HR-LAP-0001');
    expect(path).not.toHaveTextContent('HR /');
    expect(document.title).toBe('HR-LAP-0001 - Kayıtlar - corecore');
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

describe('the shared name table', () => {
  const sidebar = (
    id: string,
    module: string,
    label: string,
    links: [string, string][],
  ): ShellSidebar => ({
    id,
    module,
    label,
    links: links.map(([doctype, name]) => ({ doctype, label: name })),
  });
  const MENU_GROUPS = navFromSidebars([
    sidebar('Buying', 'buying', 'Satın Alma', [
      ['Item', 'Ürün'],
      ['Supplier', 'Tedarikçi'],
    ]),
    sidebar('Stock', 'stock', 'Stok', [
      ['Item', 'Ürün'],
      ['Warehouse', 'Depo'],
    ]),
    sidebar('Stock setup', 'stock', 'Stok Ayarları', [['Batch', 'Parti']]),
  ]);
  const NAMES = {
    Item: 'Başka ad',
    'PLT Quota': 'Kota',
    'PLT Address': 'Adres',
    Address: 'Adres',
  };

  function read(
    terms: Parameters<typeof displayNamesFrom>[2] = null,
    typeNames: Record<string, string> | null = NAMES,
  ) {
    return renderHook(() => useDisplayNames(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <LanguageProvider initialLanguage="tr">
          <DisplayNamesContext.Provider
            value={displayNamesFrom(MENU_GROUPS, 'tr', terms, typeNames)}
          >
            {children}
          </DisplayNamesContext.Provider>
        </LanguageProvider>
      ),
    }).result.current;
  }

  it('prefers the menu name and falls back to the raw name', () => {
    const names = read();
    expect(names.doctype('Item')).toBe('Ürün');
    expect(names.doctype('PLT Quota')).toBe('Kota');
    expect(names.doctype('PLT Unknown')).toBe('PLT Unknown');
  });

  it('applies the tenant terms to a name outside the menu', () => {
    const names = read({
      language: 'tr',
      version: '1',
      overrides: [{ source_text: 'Kota', translated_text: 'Hak', context: null }],
    });
    expect(names.doctype('PLT Quota')).toBe('Hak');
  });

  it("names the record's own module before the group that holds the type", () => {
    const names = read();
    // `Item` hangs under the first group (Buying), but the record belongs to Stock.
    expect(names.module('Stock', 'Item')).toBe('Stok');
    // Two groups share the Stock module. The one that holds the type wins.
    expect(names.module('Stock', 'Batch')).toBe('Stok Ayarları');
    // The module has no group in the menu, so the group of the type names it.
    expect(names.module('Setup', 'Supplier')).toBe('Satın Alma');
    expect(names.module('Setup', 'Unknown')).toBe('Setup');
  });

  it('sorts select options by display name and keeps equal names apart', () => {
    expect(read().options(['PLT Quota', 'Item', 'Address', 'PLT Address'])).toEqual([
      { value: 'Address', label: 'Adres (Address)' },
      { value: 'PLT Address', label: 'Adres (PLT Address)' },
      { value: 'PLT Quota', label: 'Kota' },
      { value: 'Item', label: 'Ürün' },
    ]);
  });

  it('finds an option by both names', () => {
    const { intl } = localeBundle('tr');
    const option = { value: 'PLT Quota', label: 'Kota' };
    expect(typeMatches('kot', option, intl)).toBe(true);
    expect(typeMatches('quota', option, intl)).toBe(true);
    expect(typeMatches('depo', option, intl)).toBe(false);
  });

  it('turns a typed display name into the raw name', () => {
    const names = read();
    expect(names.find(' kota ')).toBe('PLT Quota');
    expect(names.find('ürün')).toBe('Item');
    expect(names.find('PLT Quota')).toBe('PLT Quota');
    // Two types share this name, so the text stays as typed.
    expect(names.find('Adres')).toBe('Adres');
    expect(names.find('Company')).toBe('Company');
  });

  it('names a record only if it is a record type itself', () => {
    const names = read();
    expect(names.record('DocType', 'PLT Quota')).toBe('Kota');
    expect(names.record('Company', 'Item')).toBe('Item');
  });

  const SAME = {
    Lead: 'Potansiyel Müşteri',
    Prospect: 'Potansiyel Müşteri',
    // The menu gives `Supplier` the same name.
    'PLT Supplier': 'Tedarikçi',
  };

  it('keeps types with the same display name apart everywhere but in the page title', () => {
    const names = read(null, SAME);
    expect(names.doctype('Lead')).toBe('Potansiyel Müşteri (Lead)');
    expect(names.doctype('Prospect')).toBe('Potansiyel Müşteri (Prospect)');
    expect(names.record('DocType', 'Lead')).toBe('Potansiyel Müşteri (Lead)');
    expect(names.doctype('Supplier')).toBe('Tedarikçi (Supplier)');
    // The title repeats the menu link.
    expect(names.title('Supplier')).toBe('Tedarikçi');
    expect(names.doctype('Item')).toBe('Ürün');
  });

  it('keeps types apart when a tenant term makes their names equal', () => {
    const names = read(
      {
        language: 'tr',
        version: '1',
        overrides: [{ source_text: 'Kota', translated_text: 'Adres', context: null }],
      },
      { 'PLT Quota': 'Kota', Address: 'Adres' },
    );
    expect(names.doctype('PLT Quota')).toBe('Adres (PLT Quota)');
    expect(names.doctype('Address')).toBe('Adres (Address)');
  });

  it('never guesses the type of a typed text', () => {
    const names = read(null, SAME);
    expect(names.find('potansiyel müşteri')).toBe('potansiyel müşteri');
    expect(names.find('Tedarikçi')).toBe('Tedarikçi');
    expect(names.find('Lead')).toBe('Lead');
    expect(names.find('Potansiyel Müşteri (Prospect)')).toBe('Prospect');
    expect(names.find(' potansiyel müşteri (lead) ')).toBe('Lead');
    // While the names are not known, nothing is translated.
    expect(read(null, null).find('Ürün')).toBe('Ürün');
  });

  it('keeps a display name apart from the raw name of another type', () => {
    const names = read(null, { Account: 'Account', 'PLT Ledger': 'Account' });
    expect(names.doctype('Account')).toBe('Account');
    expect(names.doctype('PLT Ledger')).toBe('Account (PLT Ledger)');
    expect(names.find('Account')).toBe('Account');
    expect(names.find('Account (PLT Ledger)')).toBe('PLT Ledger');
    // The raw name counts even if its own type is shown with another name.
    const other = read(null, { Account: 'Hesap', 'PLT Ledger': 'Account' });
    expect(other.doctype('Account')).toBe('Hesap');
    expect(other.doctype('PLT Ledger')).toBe('Account (PLT Ledger)');
    expect(other.find('Account')).toBe('Account');
    // Without the exact case it can be either type.
    expect(other.find('account')).toBe('account');
  });
});
