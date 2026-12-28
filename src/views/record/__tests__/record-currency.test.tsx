/** The code beside an amount comes from the record. An unknown currency has no code. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RecordView } from '../RecordView';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

const field = (fieldname: string, fieldtype: string, over: Partial<DocField> = {}): DocField => ({
  fieldname,
  fieldtype,
  label: fieldname,
  read_only: false,
  component: fieldtype.toLowerCase(),
  sensitivity: 'standard',
  ...over,
});
const schema = {
  name: 'Bill',
  module: 'Demo',
  sensitivity: 'standard' as const,
  title_field: null,
  search_fields: '',
  sort_field: null,
};

/** Opens a form with one amount and one table row. `options` is the setting of both amounts. */
async function open(
  options: string | undefined,
  record: Record<string, unknown> = {},
  { row = {}, readOnly = false }: { row?: Record<string, unknown>; readOnly?: boolean } = {},
) {
  const over = { read_only: readOnly, ...(options === undefined ? {} : { options }) };
  const meta: DocTypeMeta = {
    schema: {
      ...schema,
      fields: [
        field('currency', 'Data'),
        field('Total', 'Currency', over),
        field('Items', 'Table', { options: 'Row' }),
      ],
    },
    child_tables: {
      Row: {
        ...schema,
        name: 'Row',
        fields: [
          field('Cost', 'Currency', { ...over, in_list_view: true }),
          field('currency', 'Data'),
        ],
      },
    },
    catalog_version: 2,
    meta_hash: 'aaaa',
    perm_version: 'bbbb',
    mobile_cache_allowed: false,
  };
  const stored = {
    name: 'K-1',
    modified: '2026-12-27 10:00:00.000000',
    docstatus: 0 as const,
    Total: 5,
    Items: [{ name: 'r1', Cost: 7, ...row }],
    ...record,
  };
  const adapter = {
    getDocTypeMeta: () => Promise.resolve(meta),
    getRecord: () => Promise.resolve(stored),
    saveRecord: vi.fn(),
    searchLink: vi.fn(),
  } as unknown as RecordDataAdapter;
  render(<RecordView doctype="Bill" name="K-1" locale="en" adapter={adapter} />);
  await screen.findByRole('spinbutton', { name: /Total/ });
}
const amount = (name: RegExp) => screen.getByRole<HTMLInputElement>('spinbutton', { name });
/** The text beside the number, inside the same box. */
const code = (name: RegExp) =>
  amount(name).closest('.ant-input-number-affix-wrapper')?.textContent ?? '';

describe('kayıt formunda para birimi kodu', () => {
  it.each([false, true])(
    'kod kaydın para birimi alanından gelir (salt okunur: %s)',
    async (readOnly) => {
      await open('currency', { currency: 'EUR' }, { readOnly });
      expect(code(/Total/)).toBe('EUR');
      expect(code(/Cost/)).toBe('EUR');
    },
  );

  it('alt tabloda önce satırın para birimi okunur', async () => {
    await open('currency', { currency: 'EUR' }, { row: { currency: 'USD' } });
    expect(code(/Total/)).toBe('EUR');
    expect(code(/Cost/)).toBe('USD');
  });

  it.each([
    ['alan boşsa', 'currency', { currency: '' }],
    ['alan kayıtta yoksa', 'account_currency', {}],
    ['kısa alan adı kod sayılmaz', 'curr', {}],
    ['ayar yoksa', undefined, { currency: 'EUR' }],
    ['bilgi başka kayıttaysa', 'Company:company:default_currency', { company: 'Demo' }],
    ['alan adı nesnenin kendi adıysa', 'constructor', {}],
  ] as const)('%s hiçbir kod yazılmaz', async (_case, options, record) => {
    await open(options, record);
    expect(code(/Total/)).toBe('');
    expect(code(/Cost/)).toBe('');
  });

  it('ayar para birimi koduysa o kod yazılır', async () => {
    await open('GBP');
    expect(code(/Total/)).toBe('GBP');
  });

  it('para birimi değişince kod değişir, tutar kutusu yerinde kalır', async () => {
    await open('currency');
    const before = amount(/Total/);
    await userEvent.type(screen.getByRole('textbox', { name: /currency/ }), 'JPY');
    expect(code(/Total/)).toBe('JPY');
    expect(code(/Cost/)).toBe('JPY');
    expect(amount(/Total/)).toBe(before);
  });
});
