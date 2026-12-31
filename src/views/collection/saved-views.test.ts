import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api';

import { SAVED_VIEWS_PATH, loadSavedViews, parseSavedViews } from './saved-views';

const serverView = {
  id: '3f2a9c1b7e',
  label: 'Açık işler',
  query: { search: '', sort: 'modified', direction: 'desc', filter: 'status', value: 'Open' },
};

describe('parseSavedViews (G-70 kayıtlı görünüm)', () => {
  it('sunucunun görünümlerini SavedView biçimine çevirir', () => {
    expect(parseSavedViews({ message: { views: [serverView] } }, 200)).toEqual([
      {
        id: '3f2a9c1b7e',
        label: 'Açık işler',
        query: { sort: 'modified', direction: 'desc', filter: 'status', value: 'Open' },
      },
    ]);
  });

  it('boş liste boş dizi döner', () => {
    expect(parseSavedViews({ message: { views: [] } }, 200)).toEqual([]);
  });

  it('biçimi bozuk görünümü atlar, sağlamları tutar', () => {
    const views = parseSavedViews(
      {
        message: {
          views: [
            serverView,
            { id: '', label: 'Kimliksiz', query: {} },
            { id: 'x1', label: 7, query: {} },
            { id: 'x2', label: 'Sorgusuz' },
            null,
          ],
        },
      },
      200,
    );
    expect(views.map((view) => view.id)).toEqual(['3f2a9c1b7e']);
  });

  it('bilinmeyen sıralama yönünü ve metin olmayan alanı almaz', () => {
    const [view] = parseSavedViews(
      {
        message: {
          views: [
            { id: 'a', label: 'A', query: { direction: 'yukarı', sort: 5, filter: 'status' } },
          ],
        },
      },
      200,
    );
    expect(view?.query).toEqual({ filter: 'status' });
  });

  it('yanıt biçimi bozuksa geçersiz yanıt hatası verir', () => {
    expect(() => parseSavedViews({ message: {} }, 200)).toThrow(ApiError);
    expect(() => parseSavedViews('x', 200)).toThrow(ApiError);
  });
});

describe('loadSavedViews', () => {
  it('görünümleri ortak istemciyle sunucudan okur', async () => {
    const requestDocument = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: { message: { views: [serverView] } },
    });
    const signal = new AbortController().signal;
    const views = await loadSavedViews({ requestDocument }, 'ToDo', signal);
    expect(requestDocument).toHaveBeenCalledWith({
      method: 'GET',
      path: SAVED_VIEWS_PATH,
      query: { doctype: 'ToDo' },
      signal,
    });
    expect(SAVED_VIEWS_PATH).toBe('/api/method/platform_core.api.list_view.get_saved_views');
    expect(views).toHaveLength(1);
  });

  it('sunucu reddederse hatayı iletir', async () => {
    const error = new ApiError({ kind: 'forbidden', status: 403 });
    const requestDocument = vi.fn().mockResolvedValue({ ok: false, error, body: undefined });
    await expect(
      loadSavedViews({ requestDocument }, 'ToDo', new AbortController().signal),
    ).rejects.toBe(error);
  });
});
