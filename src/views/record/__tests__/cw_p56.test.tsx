import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import RecordRoute from '@/app/RecordRoute';
import { LanguageProvider } from '@/app/locale';
import { HARNESS_META } from '../harness/expenseFixture';

function invoice(submit: boolean, cancel: boolean, docstatus = 0) {
  const doctype = 'Sales Invoice';
  const schema = { ...HARNESS_META.schema, name: doctype, is_submittable: true, fields: [] };
  const permissions = { read: true, submit, cancel };
  const callMcp = vi.fn<ApiClient['callMcp']>(async () => ({
    status: 'ok',
    response: { jsonrpc: '2.0', id: 1, result: { structuredContent: { doctype, permissions } } },
  }));
  const requestDocument = vi.fn<ApiClient['requestDocument']>(async ({ path, body }) => ({
    ok: true,
    status: 200,
    etag: undefined,
    body: path.endsWith('get_doctype')
      ? { message: { ...HARNESS_META, schema } }
      : { data: { name: 'INV-1', modified: 'v1', docstatus, ...(body as object) } },
  }));
  return { requestDocument, callMcp };
}

function page(api: ReturnType<typeof invoice>, tenant: string) {
  return (
    <MemoryRouter>
      <LanguageProvider initialLanguage="tr">
        <RecordRoute
          api={api}
          tenant={tenant}
          module="accounts"
          doctype="sales-invoice"
          name="INV-1"
        />
      </LanguageProvider>
    </MemoryRouter>
  );
}

it('hides both actions when the next tenant denies them', async () => {
  const view = render(page(invoice(true, true, 1), 'first'));
  expect(await screen.findByRole('button', { name: 'İptal et' })).toBeVisible();
  view.rerender(page(invoice(false, false, 1), 'second'));
  await screen.findByText('Kesin');
  expect(screen.queryByRole('button', { name: 'İptal et' })).toBeNull();
  view.rerender(page(invoice(false, true), 'third'));
  await screen.findByText('Taslak');
  expect(screen.queryByRole('button', { name: 'Kesinleştir' })).toBeNull();
});

it('previews the invoice before submitting and respects separate cancellation rights', async () => {
  const api = invoice(true, false);
  const user = userEvent.setup();
  render(page(api, 'first'));
  await user.click(await screen.findByRole('button', { name: 'Kesinleştir' }));
  const preview = within(await screen.findByRole('dialog'));
  expect(preview.getByText(/düzenlenemez/)).toBeInTheDocument();
  const writes = () => api.requestDocument.mock.calls.filter(([r]) => r.method === 'PUT');
  expect(writes()).toHaveLength(0);
  await user.click(preview.getByRole('button', { name: 'Kaydı kesinleştir' }));
  expect(await screen.findByText('Kesin')).toBeVisible();
  expect(writes()).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'İptal et' })).toBeNull();
});

it('keeps the draft readable without a permission response', async () => {
  const api = invoice(true, true);
  api.callMcp.mockRejectedValue(new Error('Unavailable'));
  render(page(api, 'first'));
  expect(await screen.findByText('Taslak')).toBeVisible();
  expect(api.callMcp).toHaveBeenCalledWith(
    expect.objectContaining({
      params: { name: 'plt_get_doctype_schema', arguments: { doctype: 'Sales Invoice' } },
    }),
    expect.anything(),
  );
  expect(screen.queryByRole('button', { name: 'Kesinleştir' })).toBeNull();
});
