import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RecordView } from '@/views/record';
import type { DocField, DocTypeMeta, NewRecordContext, RecordDataAdapter } from '@/views/record';

/** Every test field shares these properties. */
function field(fieldname: string, fieldtype: string, label: string, extra: Partial<DocField> = {}) {
  return {
    fieldname,
    fieldtype,
    label,
    read_only: false,
    component: fieldtype === 'Table' ? 'table' : 'input',
    sensitivity: 'standard',
    in_list_view: true,
    ...extra,
  } as DocField;
}

const ORDER_META: DocTypeMeta = {
  schema: {
    name: 'Sales Order',
    module: 'Selling',
    sensitivity: 'standard',
    title_field: 'customer_name',
    search_fields: 'customer_name',
    sort_field: 'modified',
    fields: [
      field('customer_name', 'Data', 'Customer'),
      field('quotation_ref', 'Data', 'Quotation'),
      field('items', 'Table', 'Items', { options: 'Sales Order Item' }),
    ],
  },
  child_tables: {
    'Sales Order Item': {
      name: 'Sales Order Item',
      module: 'Selling',
      sensitivity: 'standard',
      title_field: 'item_code',
      search_fields: 'item_code',
      sort_field: null,
      fields: [field('item_code', 'Data', 'Item'), field('qty', 'Int', 'Quantity')],
    },
  },
  catalog_version: 2,
  meta_hash: 'cw-p57',
  perm_version: 'cw-p57',
  mobile_cache_allowed: false,
};

/** A quotation turned into an order: two item rows and two single values. */
const CONTEXT: NewRecordContext = {
  values: { customer_name: 'Örnek Müşteri', quotation_ref: 'QTN-TEST-0001' },
  sources: { customer_name: 'Quotation', quotation_ref: 'Quotation', items: 'Quotation' },
  rows: {
    items: [
      // Source row identity and unknown columns must not reach the new record.
      { name: 'QTN-ROW-1', parent: 'QTN-TEST-0001', item_code: 'ITEM-A', qty: 2, rate: 10 },
      { name: 'QTN-ROW-2', item_code: 'ITEM-B', qty: 3 },
    ],
  },
  readOnly: ['quotation_ref'],
};

function setup(context: NewRecordContext | undefined = CONTEXT) {
  const adapter: RecordDataAdapter = {
    getNewRecordContext: vi.fn(async () => context),
    getDocTypeMeta: vi.fn(async () => ORDER_META),
    getRecord: vi.fn(async () => ({ name: 'unused' })),
    saveRecord: vi.fn(async (params) => ({ name: 'SO-TEST-0001', ...params.data })),
    searchLink: vi.fn(async () => []),
  };
  render(<RecordView doctype="Sales Order" createMode locale="en" adapter={adapter} />);
  return adapter;
}

describe('CW-P57 new record opens with given item rows', () => {
  it('shows the given item rows and single values in the new form', async () => {
    setup();
    expect(await screen.findByLabelText('Customer')).toHaveValue('Örnek Müşteri');
    expect(screen.getByLabelText('Quotation')).toHaveValue('QTN-TEST-0001');
    expect(screen.getByLabelText('Quotation')).toHaveAttribute('readonly');
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByDisplayValue('ITEM-A')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByDisplayValue('ITEM-B')).toBeInTheDocument();
  });

  it('saves the same items without source row identity', async () => {
    const adapter = setup();
    await screen.findByLabelText('Customer');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(adapter.saveRecord).toHaveBeenCalledTimes(1);
    const data = vi.mocked(adapter.saveRecord).mock.calls[0]?.[0].data ?? {};
    expect(data).toMatchObject({
      customer_name: 'Örnek Müşteri',
      items: [
        { item_code: 'ITEM-A', qty: 2 },
        { item_code: 'ITEM-B', qty: 3 },
      ],
    });
    const items = data['items'] as Record<string, unknown>[];
    for (const row of items) {
      expect(row).not.toHaveProperty('name');
      expect(row).not.toHaveProperty('parent');
      expect(row).not.toHaveProperty('rate');
    }
  });

  it('opens an empty item table when rows have no source', async () => {
    setup({ ...CONTEXT, sources: { ...CONTEXT.sources, items: null } });
    expect(await screen.findByLabelText('Customer')).toHaveValue('Örnek Müşteri');
    const table = screen.getByRole('table');
    expect(within(table).queryByDisplayValue('ITEM-A')).not.toBeInTheDocument();
  });
});
