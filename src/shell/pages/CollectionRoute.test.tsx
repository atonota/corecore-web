import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { CollectionSource } from '@/views/collection';
import { sampleDefinition } from '@/views/collection/sample';

import type { ShellViewData } from '../view-data';
import { ViewDataProvider } from '../view-data';
import CollectionRoute from './CollectionRoute';

/** Local source that does not call the mock server. Returns a single sample row. */
const sampleSource: CollectionSource = {
  list: () =>
    Promise.resolve({
      data: [{ name: 'ORNEK-0001', title: 'Örnek veri 1', status: 'Açık', amount: 25 }],
      hasNextPage: false,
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
});
