import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, RouterProvider, useParams } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import type { ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';

import RecordRoute from './RecordRoute';

/** VIEW-13: leaving a record with an unsaved draft asks first, and moves inside a list keep its query. */
const field = (fieldname: string, more: object = {}) => ({
  fieldname,
  fieldtype: 'Data',
  label: fieldname === 'title' ? 'Başlık' : fieldname,
  read_only: false,
  component: 'input',
  sensitivity: 'standard',
  ...more,
});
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
      field('title'),
      field('previous', {
        fieldtype: 'Link',
        options: 'Visit',
        component: 'link',
        read_only: true,
      }),
    ],
  },
  meta_hash: 'h',
  perm_version: 'p',
  child_tables: {},
  catalog_version: 1,
  mobile_cache_allowed: false,
};
const LIST = '/demo/visit?page=2&size=20';
const A = '/demo/visit/A?page=2&size=20';
const B = '/demo/visit/B?page=2&size=20';

const requestDocument: ApiClient['requestDocument'] = async (request) => {
  const ok = (body: unknown) => ({ ok: true as const, status: 200, etag: undefined, body });
  if (request.path.includes('get_doctype')) return ok({ message: META });
  if (request.method === 'POST')
    return ok({ data: { name: 'C-1', title: 'Kopya', docstatus: 0, modified: 'v1' } });
  const name = decodeURIComponent(request.path.split('/').pop() ?? '');
  return ok({
    data: {
      name,
      title: `Metin ${name}`,
      previous: name === 'A' ? 'B' : null,
      docstatus: name === 'C' ? 2 : 0,
      modified: 'v1',
    },
  });
};

const api = { requestDocument };

function Page() {
  const { module = '', doctype = '', name = '' } = useParams();
  return (
    <>
      <Link to={B}>Başka kayıt</Link>
      <Link to="?page=3">Süzgeç</Link>
      <RecordRoute api={api} module={module} doctype={doctype} name={name} />
    </>
  );
}

function open(...entries: string[]) {
  const router = createMemoryRouter(
    [
      { path: '/demo/visit', element: <p>Liste</p> },
      { path: '/:module/:doctype/:name', element: <Page /> },
    ],
    { initialEntries: entries },
  );
  render(
    <LanguageProvider initialLanguage="tr">
      <RouterProvider router={router} />
    </LanguageProvider>,
  );
  const where = () => router.state.location.pathname + router.state.location.search;
  return { router, where, user: userEvent.setup() };
}

it('marks record text with its language and keeps the label in the UI language', async () => {
  const router = createMemoryRouter([{ path: '/:module/:doctype/:name', element: <Page /> }], {
    initialEntries: [A],
  });
  render(
    <LanguageProvider initialLanguage="en-GB" initialContentLanguage="de">
      <RouterProvider router={router} />
    </LanguageProvider>,
  );
  expect(await screen.findByDisplayValue('Metin A')).toHaveAttribute('lang', 'de');
  expect(screen.getByText('Başlık').closest('[lang="de"]')).toBeNull();
});

describe('RecordRoute: leaving with an unsaved draft', () => {
  it('asks before another record opens, and "stay" keeps the draft and the focus', async () => {
    const { user, where } = open(LIST, A);
    const title = await screen.findByLabelText(/Başlık/);
    await user.type(title, ' taslak');
    const other = screen.getByRole('link', { name: 'Başka kayıt' });
    await user.click(other);
    expect(where()).toBe(A);
    expect(
      await screen.findByText('Kaydedilmemiş değişiklikleriniz var.', { exact: false }),
    ).toBeInTheDocument();
    const stay = screen.getByRole('button', { name: 'Düzenlemeye devam edin' });
    expect(stay).toHaveFocus();
    await user.click(stay);
    expect(screen.queryByRole('button', { name: 'Değişiklikleri silin' })).toBeNull();
    expect(screen.getByLabelText(/Başlık/)).toHaveValue('Metin A taslak');
    expect(other).toHaveFocus();

    await user.click(other);
    await user.click(await screen.findByRole('button', { name: 'Değişiklikleri silin' }));
    await waitFor(() => expect(where()).toBe(B));
    await waitFor(() => expect(screen.getByLabelText(/Başlık/)).toHaveValue('Metin B'));
  });

  it('asks on the browser Back too, and a query change on the same record does not ask', async () => {
    const { user, router, where } = open(LIST, A);
    await user.type(await screen.findByLabelText(/Başlık/), ' taslak');
    await user.click(screen.getByRole('link', { name: 'Süzgeç' }));
    expect(where()).toBe('/demo/visit/A?page=3');
    await act(() => router.navigate(-2));
    expect(where()).toBe('/demo/visit/A?page=3');
    await user.click(await screen.findByRole('button', { name: 'Değişiklikleri silin' }));
    await waitFor(() => expect(where()).toBe(LIST));
  });

  it('warns before the tab closes only while there is a draft', async () => {
    const warned = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    const { user } = open(LIST, A);
    const title = await screen.findByLabelText(/Başlık/);
    expect(warned()).toBe(false);
    await user.type(title, 'x');
    expect(warned()).toBe(true);
    await user.type(title, '{Backspace}');
    expect(warned()).toBe(false);
  });

  it('does not ask without a draft', async () => {
    const { user, where } = open(LIST, A);
    await screen.findByLabelText(/Başlık/);
    await user.click(screen.getByRole('link', { name: 'Başka kayıt' }));
    await waitFor(() => expect(where()).toBe(B));
  });
});

describe('RecordRoute: moves inside the same list', () => {
  it('a record link of the same type keeps the list query', async () => {
    open(A);
    expect(await screen.findByRole('link', { name: 'B' })).toHaveAttribute('href', B);
  });

  it('the copy of a correction keeps the list query', async () => {
    const { user, where } = open('/demo/visit/C?page=2&size=20');
    await user.click(await screen.findByRole('button', { name: 'Değiştir' }));
    await waitFor(() => expect(where()).toBe('/demo/visit/C-1?page=2&size=20'));
  });
});
