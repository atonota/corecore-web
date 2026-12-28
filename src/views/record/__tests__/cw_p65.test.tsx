import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { LanguageProvider } from '@/app/locale';
import RecordRoute from '@/app/RecordRoute';

function session(readOnly: boolean) {
  const requestDocument = vi.fn<ApiClient['requestDocument']>(async (request) => {
    const body = request.path.includes('get_doctype')
      ? {
          message: {
            schema: {
              name: 'Visit',
              module: 'Demo',
              sensitivity: 'standard',
              title_field: null,
              search_fields: '',
              sort_field: null,
              fields: [
                {
                  fieldname: 'title',
                  fieldtype: 'Data',
                  label: 'Title',
                  component: 'input',
                  sensitivity: 'standard',
                  read_only: readOnly,
                },
              ],
            },
            meta_hash: 'h',
            perm_version: readOnly ? 'viewer' : 'admin',
            child_tables: {},
            catalog_version: 1,
            mobile_cache_allowed: false,
          },
        }
      : {
          data: { name: 'V1', title: readOnly ? 'Public' : 'Stored', docstatus: 0, modified: 'v1' },
        };
    return { ok: true, status: 200, etag: undefined, body };
  });
  return { requestDocument };
}

const warned = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

function openForm() {
  const admin = session(false);
  const viewer = session(true);
  function Page() {
    const [scope, setScope] = useState('admin');
    return (
      <>
        <button onClick={() => setScope('tenant')}>Switch company</button>
        <button onClick={() => setScope('viewer')}>Switch role</button>
        <RecordRoute
          api={scope === 'viewer' ? viewer : admin}
          tenant={scope === 'tenant' ? 'b.example.test' : 'a.example.test'}
          module="demo"
          doctype="visit"
          name="V1"
        />
      </>
    );
  }
  const router = createMemoryRouter([
    { path: '/', element: <Page /> },
    { path: '/away', element: <p>Destination</p> },
  ]);
  render(
    <LanguageProvider initialLanguage="en-GB">
      <RouterProvider router={router} />
    </LanguageProvider>,
  );
  return { router, user: userEvent.setup(), admin, viewer };
}

it('reverting the last change releases both unload and route navigation', async () => {
  const { router, user } = openForm();
  const field = await screen.findByRole('textbox', { name: /Title/ });
  await user.type(field, 'x');
  expect(warned()).toBe(true);
  await act(() => router.navigate('/away'));
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(field).toHaveFocus();
  await user.keyboard('{Backspace}');
  expect(field).toHaveValue('Stored');
  expect(warned()).toBe(false);
  await act(() => router.navigate('/away'));
  expect(await screen.findByText('Destination')).toBeVisible();
});

it.each(['company', 'role'])('drops the draft and its warning on a %s change', async (change) => {
  const { user, admin, viewer } = openForm();
  await user.type(await screen.findByRole('textbox', { name: /Title/ }), ' private');
  expect(warned()).toBe(true);
  await user.click(screen.getByText('Switch ' + change));
  if (change === 'company') expect(await screen.findByDisplayValue('Stored')).toBeVisible();
  else expect(await screen.findByDisplayValue('Public')).toHaveAttribute('readonly');
  await waitFor(() => expect(warned()).toBe(false));
  expect(screen.queryByDisplayValue(/private/)).toBeNull();
  for (const client of [admin, viewer]) {
    expect(client.requestDocument.mock.calls.some(([request]) => request.method === 'PUT')).toBe(
      false,
    );
  }
});
