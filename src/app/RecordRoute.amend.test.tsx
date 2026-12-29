import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';

import RecordRoute from './RecordRoute';

/** "Amend" on the record route: the address moves to the copy, a normal save does not move it. */
const META = {
  schema: {
    name: 'Visit',
    module: 'Demo',
    sensitivity: 'standard',
    title_field: null,
    search_fields: '',
    sort_field: null,
    is_submittable: true,
    fields: [
      {
        fieldname: 'title',
        fieldtype: 'Data',
        label: 'Başlık',
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
    ],
  },
  meta_hash: 'h',
  perm_version: 'p',
  child_tables: {},
  catalog_version: 1,
  mobile_cache_allowed: false,
};

function openRecord(name: string, savedName?: string) {
  const store = new Map<string, Record<string, unknown>>([
    ['V 1', { name: 'V 1', title: 'Eski', docstatus: 2, modified: 'v1' }],
    ['V 2', { name: 'V 2', title: 'Taslak kayıt', docstatus: 0, modified: 'v1' }],
  ]);
  const requestDocument = vi.fn<ApiClient['requestDocument']>(async (request) => {
    const ok = (body: unknown) => ({ ok: true as const, status: 200, etag: undefined, body });
    if (request.path.includes('get_doctype')) return ok({ message: META });
    const body = request.body as Record<string, unknown> | undefined;
    if (request.method === 'POST') {
      store.set('V 1-1', { ...body, name: 'V 1-1', docstatus: 0, modified: 'v1' });
      return ok({ data: store.get('V 1-1') });
    }
    const key = decodeURIComponent(request.path.split('/').pop() ?? '');
    if (request.method === 'PUT') {
      store.set(key, { ...store.get(key), ...body, modified: 'v2' });
      // The server may answer with the name in another form. That is still the same record.
      return ok({ data: { ...store.get(key), name: savedName ?? key } });
    }
    return ok({ data: store.get(key) });
  });
  const api = { requestDocument } as Pick<ApiClient, 'requestDocument'>;
  function Page() {
    const { module = '', doctype = '', name: record = '' } = useParams();
    return <RecordRoute api={api} module={module} doctype={doctype} name={record} />;
  }
  const router = createMemoryRouter([{ path: '/:module/:doctype/:name', element: <Page /> }], {
    initialEntries: [`/demo/visit/${encodeURIComponent(name)}`],
  });
  render(
    <LanguageProvider initialLanguage="tr">
      <RouterProvider router={router} />
    </LanguageProvider>,
  );
  return { router, user: userEvent.setup() };
}

describe('RecordRoute address after a save', () => {
  it('opens the copy at its own address, and Back returns to the cancelled record', async () => {
    const { router, user } = openRecord('V 1');
    await user.click(await screen.findByRole('button', { name: 'Değiştir' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/demo/visit/V%201-1'));
    expect(await screen.findByRole('heading', { level: 1, name: 'V 1-1' })).toBeInTheDocument();
    expect(await screen.findByText('Taslak')).toBeInTheDocument();
    // The page of the copy is built again. The focus and the result still reach the user.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Yeni taslak oluşturuldu.'),
    );

    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/demo/visit/V%201');
    expect(await screen.findByRole('button', { name: 'Değiştir' })).toBeInTheDocument();
  });

  it.each([undefined, 'v 2'])('keeps the address after a normal save (%s)', async (savedName) => {
    const { router, user } = openRecord('V 2', savedName);
    const key = await screen.findByLabelText(/Başlık/);
    const before = router.state.location.key;
    await user.type(key, ' yeni');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await screen.findByText('Güncel', { exact: false });
    expect(router.state.location.key).toBe(before);
    expect(screen.getByLabelText(/Başlık/)).toHaveValue('Taslak kayıt yeni');
  });
});
