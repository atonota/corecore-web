// CW-P190: the list route picks the default table and the ready views the readable schema can fill.
import { screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import CollectionRoute from '@/shell/pages/CollectionRoute';
import { render } from '@/shell/testing/turkish';
import { ViewDataProvider } from '@/shell/view-data';
import { sampleMeta } from '@/views/collection/sample';

import { createShellViewData } from './view-data';

const LAZY_VIEW = { timeout: 5000 };
const rows = [{ name: 'ORNEK-0001', title: 'Örnek veri 1', status: 'Açık', amount: 25 }];
/** The server leaves out a field the role may not read. */
const withoutStatus = {
  ...sampleMeta,
  schema: {
    ...sampleMeta.schema,
    fields: sampleMeta.schema.fields.filter((field) => field.fieldname !== 'status'),
  },
};

/** One tenant's server: its schema for the current role, its records and its saved views. */
function tenant(meta: typeof sampleMeta) {
  const listDocuments = vi.fn().mockResolvedValue({ data: rows, hasNextPage: false });
  const api = {
    getDocType: vi.fn().mockResolvedValue({ status: 'fresh', meta }),
    listDocuments,
    requestDocument: vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: {
        message: {
          views: [{ id: 'acik', label: 'Açıklar', query: { filter: 'status', value: 'Açık' } }],
        },
      },
    }),
  };
  return { data: createShellViewData(api as never), listDocuments };
}

function open(server: ReturnType<typeof tenant>, path: string, current: string) {
  const items = [
    { id: 'kurum-a', name: 'Kurum A' },
    { id: 'kurum-b', name: 'Kurum B' },
  ];
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ViewDataProvider value={{ ...server.data, workspaces: { items, current } }}>
        <Routes>
          <Route path="/:module/:doctype" element={<CollectionRoute />} />
        </Routes>
      </ViewDataProvider>
    </MemoryRouter>,
  );
}

const base = '/ornek/' + encodeURIComponent('örnek-kayıt');

describe('CW-P190 default table and schema views on the list route', () => {
  it('opens the table by default and offers Kanban when the role reads a select field', async () => {
    open(tenant(sampleMeta), base, 'kurum-a');
    expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
    expect(document.querySelector('[data-view="table"]')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Görünüm' })).toBeEnabled();
    expect(screen.queryByText(/İstenen görünüm şu anda kapalı/)).not.toBeInTheDocument();
  });

  it('opens Kanban from a direct link for a role that reads the select field', async () => {
    open(tenant(sampleMeta), base + '?view=kanban', 'kurum-a');
    await waitFor(() => {
      expect(document.querySelector('[data-view="kanban"]')).toHaveTextContent('Açık');
    }, LAZY_VIEW);
    expect(document.querySelector('[data-view="table"]')).not.toBeInTheDocument();
  });

  it('falls back to the table from the same link when the role cannot read the field', async () => {
    open(tenant(withoutStatus), base + '?view=kanban', 'kurum-b');
    expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
    expect(document.querySelector('[data-view="table"]')).toBeInTheDocument();
    expect(document.querySelector('[data-view="kanban"]')).not.toBeInTheDocument();
    expect(screen.getByText(/İstenen görünüm şu anda kapalı/)).toHaveAttribute('role', 'status');
  });

  it('keeps each tenant to its own schema', async () => {
    const a = tenant(sampleMeta);
    const b = tenant(withoutStatus);
    const first = open(a, base + '?view=kanban', 'kurum-a');
    await waitFor(() => {
      expect(document.querySelector('[data-view="kanban"]')).toBeInTheDocument();
    }, LAZY_VIEW);
    first.unmount();
    open(b, base + '?view=kanban', 'kurum-b');
    expect(await screen.findByText('ORNEK-0001')).toBeInTheDocument();
    expect(document.querySelector('[data-view="kanban"]')).not.toBeInTheDocument();
    expect(b.listDocuments.mock.calls[0]?.[1].fields).not.toContain('status');
  });

  it('applies the saved view and keeps the chosen Kanban view', async () => {
    const server = tenant(sampleMeta);
    open(server, base + '?saved=acik&view=kanban', 'kurum-a');
    await waitFor(() => {
      expect(document.querySelector('[data-view="kanban"]')).toBeInTheDocument();
    }, LAZY_VIEW);
    expect(screen.getByRole('radio', { name: 'Açıklar' })).toBeChecked();
    expect(server.listDocuments.mock.calls.map(([, options]) => options.filters)).toEqual([
      [['status', '=', 'Açık']],
    ]);
  });
});
