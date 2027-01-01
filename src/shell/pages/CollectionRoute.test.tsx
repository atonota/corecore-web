import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { useSetTenantTerms } from '@/app/locale';
import type { CollectionSource, SavedView } from '@/views/collection';
import { sampleDefinition } from '@/views/collection/sample';

import { ShareContext } from '../screen-share/share-context';
import type { ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import CollectionRoute from './CollectionRoute';
import { render } from '../testing/turkish';

const sampleRows = [{ name: 'ORNEK-0001', title: 'Örnek veri 1', status: 'Açık', amount: 25 }];
/** Local source that does not call the mock server. It has one sample row and obeys `limit_start`. */
const sampleSource: CollectionSource = {
  list: ({ limit_start: from, limit_page_length: size }) =>
    Promise.resolve({
      data: sampleRows.slice(from, from + size),
      hasNextPage: sampleRows.length > from + size,
    }),
};

function mount(data: ShellViewData | null, path = '/satis/teklif') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ViewDataProvider value={data}>
        <Routes>
          <Route path="/:module/:doctype" element={<CollectionRoute />} />
        </Routes>
      </ViewDataProvider>
    </MemoryRouter>,
  );
}

describe('CollectionRoute', () => {
  it('koleksiyonu views-collection CollectionView bileşeniyle çizer', async () => {
    const loadDefinition = vi.fn(() => Promise.resolve(sampleDefinition));
    mount({ collection: { loadDefinition, source: sampleSource } });
    expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Örnek kayıtlar' })).toBeInTheDocument();
    expect(loadDefinition).toHaveBeenCalledWith(
      { module: 'satis', doctype: 'teklif' },
      expect.any(AbortSignal),
    );
  });

  it('kayıt adını aynı modül ve türün kayıt adresine bağlar', async () => {
    mount(
      {
        collection: {
          loadDefinition: () => Promise.resolve(sampleDefinition),
          source: sampleSource,
        },
      },
      `/ornek/${encodeURIComponent('örnek-kayıt')}`,
    );
    const link = await screen.findByRole('link', { name: 'ORNEK-0001' });
    expect(link).toHaveAttribute('href', `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0001`);
  });

  it('kabuk kendi örnek tablosunu çizmez', async () => {
    mount({
      collection: {
        loadDefinition: () => Promise.resolve(sampleDefinition),
        source: sampleSource,
      },
    });
    await screen.findByText('ORNEK-0001');
    expect(screen.queryByText('TEK-0001')).not.toBeInTheDocument();
  });

  it('veri kaynağı bağlı değilse bunu açıkça söyler', () => {
    mount(null);
    expect(screen.getByRole('status')).toHaveTextContent('Veri kaynağı bağlı değil');
  });

  it('tanım alınamazsa hata ve yeniden dene gösterir', async () => {
    mount({
      collection: { loadDefinition: () => Promise.reject(new Error('x')), source: sampleSource },
    });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yeniden dene' })).toBeInTheDocument();
  });

  it('kayıtlı görünümleri sunucudan alır ve "Tümü" ile birlikte gösterir (G-70)', async () => {
    const loadSavedViews = vi.fn(() =>
      Promise.resolve([{ id: 'v1', label: 'Açıklar', query: { filter: 'status', value: 'Açık' } }]),
    );
    mount({
      collection: {
        loadDefinition: () => Promise.resolve(sampleDefinition),
        loadSavedViews,
        source: sampleSource,
      },
    });
    expect(await screen.findByRole('radio', { name: 'Açıklar' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Tümü' })).toBeChecked();
    expect(loadSavedViews).toHaveBeenCalledWith(sampleDefinition.doctype, expect.any(AbortSignal));
  });

  it('kayıtlı görünüm okunamazsa liste yalnız "Tümü" ile açılır', async () => {
    mount({
      collection: {
        loadDefinition: () => Promise.resolve(sampleDefinition),
        loadSavedViews: () => Promise.reject(new Error('x')),
        source: sampleSource,
      },
    });
    expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['tumu']);
  });

  describe('naming and saving a view (CW-P168)', () => {
    const open = (
      saveSavedView: NonNullable<NonNullable<ShellViewData['collection']>['saveSavedView']>,
    ) =>
      mount(
        {
          collection: {
            loadDefinition: () => Promise.resolve(sampleDefinition),
            loadSavedViews: () => Promise.resolve([]),
            saveSavedView,
            source: sampleSource,
          },
        },
        `/satis/teklif?filter=status&value=${encodeURIComponent('Açık')}&sort=title`,
      );
    const save = async (name: string) => {
      const add = await screen.findByRole('button', { name: /Görünüm olarak ekle/ });
      // The record form beside the list has its own "Kaydet". The list action must not share it.
      expect(screen.queryByRole('button', { name: /kaydet/i })).not.toBeInTheDocument();
      fireEvent.click(add);
      fireEvent.change(screen.getByRole('textbox', { name: 'Görünüm adı' }), {
        target: { value: name },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Kaydet/ }));
    };

    it('saves the current filter and sort under the name and opens the view from the answer', async () => {
      const saveSavedView = vi.fn(() =>
        Promise.resolve([{ id: 'v9', label: 'Açıklar', query: { sort: 'title' } }]),
      );
      open(saveSavedView);
      expect(await screen.findByText('Durum: Açık')).toBeInTheDocument();
      await save(' Açıklar ');
      await waitFor(() => expect(screen.getByRole('radio', { name: 'Açıklar' })).toBeChecked());
      expect(saveSavedView).toHaveBeenCalledTimes(1);
      expect(saveSavedView).toHaveBeenCalledWith(
        sampleDefinition.doctype,
        {
          label: 'Açıklar',
          query: { sort: 'title', direction: 'asc', filter: 'status', value: 'Açık' },
        },
        expect.any(AbortSignal),
      );
      // The server reset the filter the user may no longer read. The list does not show it.
      expect(screen.queryByText('Durum: Açık')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Görünüm olarak ekle/ })).toHaveFocus();
    });

    it.each([
      ['the save fails', () => Promise.reject(new Error('x'))],
      ['the answer omits the new view', () => Promise.resolve([])],
    ] as const)('keeps the name and says so when %s', async (_, write) => {
      open(write);
      await save('Açıklar');
      expect(await screen.findByRole('alert')).toHaveTextContent('Görünüm kaydedilemedi.');
      expect(screen.getByRole('textbox', { name: 'Görünüm adı' })).toHaveValue('Açıklar');
      expect(screen.queryByRole('radio', { name: 'Açıklar' })).not.toBeInTheDocument();
    });
  });

  describe('address that only names a saved view (G-70)', () => {
    const path = '/satis/teklif?saved=v1';
    const open = (loadSavedViews?: () => Promise<readonly SavedView[]>, at = path) => {
      const list = vi.fn(sampleSource.list);
      mount(
        {
          collection: {
            loadDefinition: () => Promise.resolve(sampleDefinition),
            ...(loadSavedViews ? { loadSavedViews } : {}),
            source: { list },
          },
        },
        at,
      );
      return list;
    };

    it('sends only the request of the view, after the views arrive', async () => {
      let release: (views: readonly SavedView[]) => void = () => undefined;
      const list = open(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
      expect(await screen.findByText('Kayıtlar yükleniyor.')).toBeInTheDocument();
      await act(() => new Promise((done) => setTimeout(done, 50)));
      expect(list).not.toHaveBeenCalled();
      await act(async () => {
        release([{ id: 'v1', label: 'Açıklar', query: { filter: 'status', value: 'Açık' } }]);
        await Promise.resolve();
      });
      expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
      expect(list.mock.calls.map(([request]) => request.filters)).toEqual([
        [['status', '=', 'Açık']],
      ]);
      expect(screen.getByRole('radio', { name: 'Açıklar' })).toBeChecked();
    });

    it('opens the unfiltered list with a message when the read fails', async () => {
      const list = open(() => Promise.reject(new Error('x')));
      expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
      expect(screen.getByText('Kayıtlı görünümler yüklenemedi.')).toHaveAttribute('role', 'status');
      expect(list.mock.calls.map(([request]) => request.filters)).toEqual([[]]);
    });

    it('does not wait when the data source has no saved views', async () => {
      open();
      expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
      expect(screen.getByText('Kayıtlı görünüm bulunamadı.')).toBeInTheDocument();
    });

    it('shows no message about a failed read when the address names no view', async () => {
      open(() => Promise.reject(new Error('x')), '/satis/teklif');
      expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
      expect(screen.queryByText('Kayıtlı görünümler yüklenemedi.')).not.toBeInTheDocument();
    });
  });

  it('sayfa değişince eski tanım isteği iptal edilir (RE-7)', async () => {
    const signals: AbortSignal[] = [];
    const loadDefinition = vi.fn((_: unknown, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<typeof sampleDefinition>(() => undefined);
    });
    const r = mount({ collection: { loadDefinition, source: sampleSource } });
    r.unmount();
    await waitFor(() => expect(signals[0]?.aborted).toBe(true));
  });

  it('kurum değişince eski kurumun geç gelen tanımını göstermez (AJA-6153)', async () => {
    let releaseA: (definition: typeof sampleDefinition) => void = () => undefined;
    let calls = 0;
    const loadDefinition = vi.fn(() => {
      calls += 1;
      if (calls === 1)
        return new Promise<typeof sampleDefinition>((resolve) => {
          releaseA = resolve;
        });
      return Promise.resolve({ ...sampleDefinition, label: 'Kurum B kayıtları' });
    });
    const collection = { loadDefinition, source: sampleSource };
    const items = [
      { id: 'kurum-a', name: 'Kurum A' },
      { id: 'kurum-b', name: 'Kurum B' },
    ];
    const view = (current: string) => (
      <MemoryRouter initialEntries={['/satis/teklif']}>
        <ViewDataProvider value={{ collection, workspaces: { items, current } }}>
          <Routes>
            <Route path="/:module/:doctype" element={<CollectionRoute />} />
          </Routes>
        </ViewDataProvider>
      </MemoryRouter>
    );
    const mounted = render(view('kurum-a'));
    await waitFor(() => expect(loadDefinition).toHaveBeenCalledTimes(1));
    mounted.rerender(view('kurum-b'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Kurum B kayıtları' }),
    ).toBeInTheDocument();
    await act(async () => {
      releaseA({ ...sampleDefinition, label: 'Kurum A kayıtları' });
      await Promise.resolve();
    });
    expect(screen.queryByRole('heading', { name: 'Kurum A kayıtları' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Kurum B kayıtları' }),
    ).toBeInTheDocument();
  });

  it('reads the column names again after the language is saved and keeps the list until then', async () => {
    const named = (title: string) => ({
      ...sampleDefinition,
      columns: sampleDefinition.columns.map((c) =>
        c.fieldname === 'title' ? { ...c, label: title } : c,
      ),
    });
    const answers = [
      () => Promise.resolve(named('Başlık')),
      () => Promise.reject(new Error('x')),
      () => Promise.resolve(named('Title')),
    ];
    const loadDefinition = vi.fn(() => answers[loadDefinition.mock.calls.length - 1]!());
    const collection = { loadDefinition, source: sampleSource };
    const tree = (profileLanguageCode?: string) => (
      <MemoryRouter initialEntries={['/satis/teklif']}>
        <ViewDataProvider
          value={{ collection, ...(profileLanguageCode ? { profileLanguageCode } : {}) }}
        >
          <Routes>
            <Route path="/:module/:doctype" element={<CollectionRoute />} />
          </Routes>
        </ViewDataProvider>
      </MemoryRouter>
    );
    const r = render(tree('tr'));
    expect(await screen.findByRole('columnheader', { name: /Başlık/ })).toBeInTheDocument();
    // A failed read keeps the list on screen.
    r.rerender(tree('de'));
    await waitFor(() => expect(loadDefinition).toHaveBeenCalledTimes(2));
    await act(() => Promise.resolve());
    expect(screen.getByRole('columnheader', { name: /Başlık/ })).toBeInTheDocument();
    r.rerender(tree('en'));
    expect(screen.getByRole('columnheader', { name: /Başlık/ })).toBeInTheDocument();
    expect(await screen.findByRole('columnheader', { name: /Title/ })).toBeInTheDocument();
    expect(loadDefinition).toHaveBeenCalledTimes(3);
  });

  it('loads the list once while a tenant term renames it and support sharing is on', async () => {
    const list = vi.fn(sampleSource.list);
    const setPart = vi.fn();
    const collection = {
      loadDefinition: () => Promise.resolve(sampleDefinition),
      source: { list },
    };
    function Terms() {
      const setTerms = useSetTenantTerms();
      useEffect(() => {
        setTerms({
          language: 'tr',
          version: '1',
          overrides: [
            { source_text: 'Örnek kayıtlar', translated_text: 'Dosyalar', context: null },
          ],
        });
      }, [setTerms]);
      return null;
    }
    render(
      <ShareContext.Provider value={{ setPart }}>
        <Terms />
        <MemoryRouter initialEntries={['/satis/teklif']}>
          <ViewDataProvider value={{ collection }}>
            <Routes>
              <Route path="/:module/:doctype" element={<CollectionRoute />} />
            </Routes>
          </ViewDataProvider>
        </MemoryRouter>
      </ShareContext.Provider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Dosyalar' })).toBeInTheDocument();
    expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
    // Time for a repeated load to show itself.
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(list).toHaveBeenCalledTimes(1);
    expect(screen.getByText('ORNEK-0001')).toBeInTheDocument();
  });
});
