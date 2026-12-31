/**
 * VIEW-13 / CW-P150: on a wide screen the record opens beside the list.
 * At 320 px the record is a full page. The record address can be shared and Back loses nothing.
 * Isolated sample data only: a local source and a local record component. No server, no production data.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ModuleRegistration } from '@/modules/registry';
import { COMPACT_QUERY } from '@/shell/layout/useMedia';
import CollectionRoute from '@/shell/pages/CollectionRoute';
import { collectionRoutes } from '@/shell/routes';
import {
  DEFAULT_RECORD_LAYOUT,
  RECORD_COMPACT_QUERY,
  recordLayout,
} from '@/shell/pages/recordLayout';
import { render } from '@/shell/testing/turkish';
import type { RecordAddress, ShellViewData } from '@/shell/view-data';
import { ViewDataProvider } from '@/shell/view-data';
import { CollectionError, type CollectionSource } from '@/views/collection';
import { sampleDefinition } from '@/views/collection/sample';

vi.mock('@/modules/registry', async (original) => {
  const registry = await original<{ moduleRegistrations: readonly ModuleRegistration[] }>();
  const sample = registry.moduleRegistrations[0];
  return {
    ...registry,
    moduleRegistrations: [
      ...registry.moduleRegistrations,
      { ...sample, path: '/ui01', id: 'ui01', recordLayout: 'side' },
      { ...sample, path: '/unknown', id: 'unknown', recordLayout: 'floating' },
    ],
  };
});

const recordRoute = collectionRoutes.find(({ path }) => path === '/:module/:doctype/:name');
if (!recordRoute) throw new Error('Missing record route');
const { default: RecordPage } = await recordRoute.load();

/** Controllable `matchMedia`: only the phone shell query follows `compact`. */
let compact = false;
const listeners = new Set<() => void>();
const original = window.matchMedia;

function setCompact(next: boolean) {
  compact = next;
  act(() => {
    listeners.forEach((cb) => cb());
  });
}

beforeEach(() => {
  compact = false;
  window.matchMedia = (query: string) =>
    ({
      get matches() {
        return query === COMPACT_QUERY ? compact : false;
      },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
});

afterEach(() => {
  window.matchMedia = original;
  listeners.clear();
});

function sourceOf(prefix: string): CollectionSource {
  return {
    list: () =>
      Promise.resolve({
        data: [1, 2].map((n) => ({
          name: `${prefix}-000${n}`,
          title: `Örnek veri ${n}`,
          status: 'Açık',
          amount: n,
        })),
        hasNextPage: false,
      }),
  };
}

/** Local record component. It keeps an unsaved draft in its own state. */
function SampleRecord({ name }: RecordAddress) {
  const [draft, setDraft] = useState('');
  return (
    <section aria-label={`Kayıt ${name}`}>
      <label>
        Taslak
        <input value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
    </section>
  );
}

function Where() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="where">{location.pathname + location.search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Geri
      </button>
    </>
  );
}

function data(overrides: Partial<ShellViewData> = {}): ShellViewData {
  return {
    collection: {
      loadDefinition: () => Promise.resolve(sampleDefinition),
      source: sourceOf('ORNEK'),
    },
    record: { Component: SampleRecord },
    ...overrides,
  };
}

function mount(value: ShellViewData, entries: string[]) {
  return render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <ViewDataProvider value={value}>
        <Routes>
          <Route path="/:module/:doctype" element={<CollectionRoute />} />
          <Route path="/:module/:doctype/:name" element={<RecordPage />} />
        </Routes>
        <Where />
      </ViewDataProvider>
    </MemoryRouter>,
  );
}

const LIST = '/satis/teklif?search=veri&size=20';
const RECORD = '/satis/teklif/ORNEK-0001?search=veri&size=20';

describe('VIEW-13 kayıt yerleşimi', () => {
  it('varsayılan yerleşim geniş ekranda yan paneldir, telefonda tam sayfadır', () => {
    expect(DEFAULT_RECORD_LAYOUT).toBe('side');
    expect(recordLayout(false, true)).toBe('side');
    expect(recordLayout(true, true)).toBe('page');
    // Without a list connection there is nothing to show beside the record.
    expect(recordLayout(false, false)).toBe('page');
    // The record page uses the shell's own phone query: 320 px is a phone in both.
    expect(RECORD_COMPACT_QUERY).toBe(COMPACT_QUERY);
  });

  it('geniş ekranda paylaşılan kayıt adresi listeyi ve kaydı yan yana açar', async () => {
    mount(data(), [RECORD]);
    const split = document.querySelector('[data-record-layout]');
    expect(split).toHaveAttribute('data-record-layout', 'side');
    expect(screen.getByRole('region', { name: 'Kayıt ORNEK-0001' })).toBeInTheDocument();
    const open = await screen.findByRole('link', { name: 'ORNEK-0001' });
    expect(open).toHaveAttribute('aria-current', 'page');
    // The list keeps the shared query: the other record link carries it too.
    expect(screen.getByRole('link', { name: 'ORNEK-0002' })).toHaveAttribute(
      'href',
      '/satis/teklif/ORNEK-0002?search=veri&size=20',
    );
    expect(screen.getByRole('link', { name: 'Kapat' })).toHaveAttribute('href', LIST);
  });

  it('320 px ekranda kayıt tam sayfa açılır, liste çizilmez', () => {
    compact = true;
    mount(data(), [RECORD]);
    expect(document.querySelector('[data-record-layout]')).toHaveAttribute(
      'data-record-layout',
      'page',
    );
    expect(screen.getByRole('region', { name: 'Kayıt ORNEK-0001' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kapat' })).toHaveAttribute('href', LIST);
    expect(document.querySelector('.collection-shell')).toBeNull();
  });

  it('ekran daralıp genişleyince aynı kayıt ve taslak korunur', async () => {
    mount(data(), [RECORD]);
    await screen.findByRole('link', { name: 'ORNEK-0002' });
    fireEvent.change(screen.getByLabelText('Taslak'), { target: { value: 'yarım iş' } });
    setCompact(true);
    expect(screen.queryByRole('link', { name: 'ORNEK-0002' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Taslak')).toHaveValue('yarım iş');
    setCompact(false);
    await screen.findByRole('link', { name: 'ORNEK-0002' });
    expect(screen.getByLabelText('Taslak')).toHaveValue('yarım iş');
  });

  it('listeden açılan kayıttan geri dönüş sorguyu kaybetmez', async () => {
    mount(data(), [LIST]);
    fireEvent.click(await screen.findByRole('link', { name: 'ORNEK-0002' }));
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/satis/teklif/ORNEK-0002?search=veri&size=20',
    );
    // Another record from the side list replaces the open one; the query stays.
    fireEvent.click(await screen.findByRole('link', { name: 'ORNEK-0001' }));
    expect(screen.getByTestId('where')).toHaveTextContent(RECORD);
    fireEvent.click(screen.getByRole('button', { name: 'Geri' }));
    fireEvent.click(screen.getByRole('button', { name: 'Geri' }));
    expect(screen.getByTestId('where')).toHaveTextContent(LIST);
    expect(await screen.findByLabelText('Kayıt ara')).toHaveValue('veri');
  });

  it('Kapat bağlantısı aynı sorguyla listeye döner', async () => {
    mount(data(), [RECORD]);
    fireEvent.click(await screen.findByRole('link', { name: 'Kapat' }));
    expect(screen.getByTestId('where')).toHaveTextContent(LIST);
    expect(document.querySelector('[data-record-layout]')).toBeNull();
  });

  it('yetkisiz rolde liste yetki durumunu gösterir, kayıt paneli kendi kapısında kalır', async () => {
    const denied: CollectionSource = {
      list: () => Promise.reject(new CollectionError('unauthorized', 'denied')),
    };
    mount(
      data({
        collection: { loadDefinition: () => Promise.resolve(sampleDefinition), source: denied },
      }),
      [RECORD],
    );
    const list = document.querySelector<HTMLElement>('[data-record-part="list"]');
    expect(list).not.toBeNull();
    expect(await within(list!).findByText(/yetki/i)).toBeInTheDocument();
    expect(within(list!).queryByRole('link', { name: /ORNEK-/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Kayıt ORNEK-0001' })).toBeInTheDocument();
  });

  it('iki şirkette yan liste yalnız açık şirketin kayıtlarını gösterir', async () => {
    const workspace = (current: string) => ({
      items: [
        { id: 'firma-a', name: 'Örnek Şirket A' },
        { id: 'firma-b', name: 'Örnek Şirket B' },
      ],
      current,
    });
    const view = mount(
      data({
        workspaces: workspace('firma-a'),
        collection: {
          loadDefinition: () => Promise.resolve(sampleDefinition),
          source: sourceOf('FIRMA-A'),
        },
      }),
      [RECORD],
    );
    expect(await screen.findByRole('link', { name: 'FIRMA-A-0002' })).toBeInTheDocument();
    view.rerender(
      <MemoryRouter initialEntries={[RECORD]}>
        <ViewDataProvider
          value={data({
            workspaces: workspace('firma-b'),
            collection: {
              loadDefinition: () => Promise.resolve(sampleDefinition),
              source: sourceOf('FIRMA-B'),
            },
          })}
        >
          <Routes>
            <Route path="/:module/:doctype/:name" element={<RecordPage />} />
          </Routes>
        </ViewDataProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('link', { name: 'FIRMA-B-0002' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'FIRMA-A-0002' })).not.toBeInTheDocument();
  });

  it('Kapat ve Geri sonrası odak listede açık kaydın satırına döner', async () => {
    mount(data(), [LIST]);
    fireEvent.click(await screen.findByRole('link', { name: 'ORNEK-0002' }));
    // The row that opened the record is gone, so the record takes the focus.
    expect(document.querySelector('[data-record-part="record"]')).toHaveFocus();
    fireEvent.click(await screen.findByRole('link', { name: 'Kapat' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'ORNEK-0002' })).toHaveFocus());
    fireEvent.click(screen.getByRole('link', { name: 'ORNEK-0001' }));
    fireEvent.click(screen.getByRole('button', { name: 'Geri' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'ORNEK-0001' })).toHaveFocus());
  });

  it('ilk açılışta sayfa odağı değiştirmez', async () => {
    mount(data(), [RECORD]);
    await screen.findByRole('link', { name: 'ORNEK-0001' });
    expect(document.body).toHaveFocus();
  });

  it('sekme adını yalnız kayıt yazar, yan liste yazmaz', async () => {
    document.title = 'corecore';
    mount(data(), [RECORD]);
    await screen.findByRole('link', { name: 'ORNEK-0002' });
    expect(document.title).toBe('corecore');
    fireEvent.click(screen.getByRole('link', { name: 'Kapat' }));
    await screen.findByRole('link', { name: 'ORNEK-0002' });
    expect(document.title).not.toBe('corecore');
  });
});

describe('UI01 modül yerleşimi', () => {
  it.each([
    ['ui01', 'side'],
    ['administration', 'tab'],
    ['unknown', 'page'],
  ])('%s modülünde satır %s yerleşimini açar', async (module, layout) => {
    const list = LIST.replace('satis', module);
    const address = RECORD.replace('satis', module);
    mount(data(), [list]);
    fireEvent.click(await screen.findByRole('link', { name: 'ORNEK-0001' }));
    const form = screen.getByLabelText('Taslak');
    expect(form.closest('[data-record-layout]')).toHaveAttribute('data-record-layout', layout);
    expect(screen.getByTestId('where')).toHaveTextContent(address);
    if (layout === 'side') await screen.findByRole('link', { name: 'ORNEK-0002' });
    else expect(document.querySelector('[data-record-part="list"]')).toBeNull();
    fireEvent.change(form, { target: { value: 'taslak' } });
    setCompact(true);
    expect(form.closest('[data-record-layout]')).toHaveAttribute('data-record-layout', 'page');
    expect(screen.getByLabelText('Taslak')).toHaveValue('taslak');
    expect(screen.getByTestId('where')).toHaveTextContent(address);
    setCompact(false);
    if (layout === 'tab') {
      expect(screen.getByRole('radio', { name: 'Form' })).toBeChecked();
      fireEvent.click(screen.getByRole('radio', { name: 'Kayıtlar' }));
    } else fireEvent.click(screen.getByRole('link', { name: 'Kapat' }));
    expect(screen.getByTestId('where')).toHaveTextContent(list);
    await screen.findByRole('link', { name: 'ORNEK-0001' });
  });
});
