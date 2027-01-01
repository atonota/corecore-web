import { act, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

import { createShellViewData } from '@/app/view-data';
import { sampleDocTypeMeta } from '@/mocks/fixtures';
import CollectionRoute from '@/shell/pages/CollectionRoute';
import { render } from '@/shell/testing/turkish';
import { ViewDataProvider } from '@/shell/view-data';
import { SAVED_VIEWS_PATH } from './saved-views';

function session(tenant: string, create: boolean) {
  const api = {
    getDocType: async () => ({ status: 'fresh', meta: sampleDocTypeMeta }),
    listDocuments: async () => ({ data: [], hasNextPage: false }),
    callMcp: vi.fn(async () => ({
      status: 'ok',
      response: {
        id: 1,
        result: {
          structuredContent: {
            doctype: sampleDocTypeMeta.schema.name,
            permissions: { read: true, create },
          },
        },
      },
    })),
    requestDocument: vi.fn(),
  };
  return { data: createShellViewData(api as never, tenant), api };
}

it('only offers creation in the authorised session and refuses a direct URL after a tenant switch', async () => {
  const first = session('https://one.example.test', true);
  const second = session('https://two.example.test', false);
  const router = createMemoryRouter([{ path: '/:module/:doctype', element: <CollectionRoute /> }], {
    initialEntries: ['/demo/örnek-kayıt'],
  });
  const page = (value: typeof first.data) => (
    <ViewDataProvider value={value}>
      <RouterProvider router={router} />
    </ViewDataProvider>
  );
  const view = render(page(first.data));
  expect(
    await screen.findByRole('button', { name: 'Yeni kayıt' }, { timeout: 5000 }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Hızlı ekle' })).toBeVisible();
  view.rerender(page(second.data));
  expect(screen.queryByRole('button', { name: 'Yeni kayıt' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Hızlı ekle' })).toBeNull();
  await act(() => router.navigate('/demo/örnek-kayıt?new=1'));
  expect(await screen.findByRole('alert')).toHaveTextContent(/erişim/i);
  // The list may read its saved views (G-70). No record is read or created.
  const paths = second.api.requestDocument.mock.calls.map(([sent]) => sent as { path: string });
  expect(paths.filter(({ path }) => path !== SAVED_VIEWS_PATH)).toEqual([]);
});
