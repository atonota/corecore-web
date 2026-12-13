import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CatalogField } from '../catalog';
import { indexBaseRows } from '../childBase';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

function createStubAdapter(): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(),
    getRecord: vi.fn(),
    saveRecord: vi.fn(),
    searchLink: vi.fn(async () => []),
  };
}

const CHILD_META: DocTypeMeta = {
  schema: {
    name: 'Expense Claim',
    module: 'HRMS TR',
    sensitivity: 'standard',
    fields: [],
    title_field: null,
    search_fields: '',
    sort_field: null,
  },
  child_tables: {
    'Expense Line': {
      name: 'Expense Line',
      module: 'HRMS TR',
      sensitivity: 'standard',
      title_field: 'voucher_code',
      search_fields: 'voucher_code',
      sort_field: null,
      fields: [
        {
          fieldname: 'voucher_code',
          fieldtype: 'Data',
          label: 'Fiş Kodu',
          in_list_view: true,
          set_only_once: true,
          read_only: false,
          component: 'input',
          sensitivity: 'standard',
        },
      ],
    },
  },
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

const TABLE_FIELD: DocField = {
  fieldname: 'lines',
  fieldtype: 'Table',
  label: 'Harcama Satırları',
  options: 'Expense Line',
  read_only: false,
  component: 'table',
  sensitivity: 'standard',
};

describe('alt tabloda bir kez yazılan hücre kilidi (G-69)', () => {
  it('kayıtlı kayıtta, kayıtlı satırda, kayıtlı değeri dolu hücre salt okunurdur', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const savedRows = [{ name: 'ROW-1', voucher_code: 'FIS-001' }];

    render(
      <CatalogField
        field={TABLE_FIELD}
        value={savedRows}
        baseValue={savedRows}
        isExistingRecord
        doc={{ lines: savedRows }}
        doctype="Expense Claim"
        meta={CHILD_META}
        adapter={createStubAdapter()}
        locale="tr"
        onChange={onChange}
      />,
    );

    const cellInput = screen.getByRole('textbox', { name: 'Fiş Kodu' });
    expect(cellInput).toHaveValue('FIS-001');
    expect(cellInput).toHaveAttribute('readonly');
    await user.type(cellInput, 'X');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('kayıtlı kayıtta, kayıtlı satırda, kayıtlı değeri boş hücre yazılabilir', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const savedEmptyRows = [{ name: 'ROW-1', voucher_code: '' }];
    const draftTypedRows = [{ name: 'ROW-1', voucher_code: 'TASLAK' }];

    const { rerender } = render(
      <CatalogField
        field={TABLE_FIELD}
        value={savedEmptyRows}
        baseValue={savedEmptyRows}
        isExistingRecord
        doc={{ lines: savedEmptyRows }}
        doctype="Expense Claim"
        meta={CHILD_META}
        adapter={createStubAdapter()}
        locale="tr"
        onChange={onChange}
      />,
    );

    const cellInput = screen.getByRole('textbox', { name: 'Fiş Kodu' });
    expect(cellInput).not.toHaveAttribute('readonly');
    await user.type(cellInput, 'A');
    expect(onChange).toHaveBeenCalledWith('lines', [{ name: 'ROW-1', voucher_code: 'A' }]);

    rerender(
      <CatalogField
        field={TABLE_FIELD}
        value={draftTypedRows}
        baseValue={savedEmptyRows}
        isExistingRecord
        doc={{ lines: draftTypedRows }}
        doctype="Expense Claim"
        meta={CHILD_META}
        adapter={createStubAdapter()}
        locale="tr"
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('textbox', { name: 'Fiş Kodu' })).not.toHaveAttribute('readonly');
  });

  it('kayıtlı kayıtta, name alanı olmayan yeni satırın hücresi yazılabilir', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const draftNewRows = [{ voucher_code: 'YENI-001' }];

    render(
      <CatalogField
        field={TABLE_FIELD}
        value={draftNewRows}
        baseValue={[]}
        isExistingRecord
        doc={{ lines: draftNewRows }}
        doctype="Expense Claim"
        meta={CHILD_META}
        adapter={createStubAdapter()}
        locale="tr"
        onChange={onChange}
      />,
    );

    const cellInput = screen.getByRole('textbox', { name: 'Fiş Kodu' });
    expect(cellInput).toHaveValue('YENI-001');
    expect(cellInput).not.toHaveAttribute('readonly');
    await user.type(cellInput, 'B');
    expect(onChange).toHaveBeenCalledWith('lines', [{ voucher_code: 'YENI-001B' }]);
  });

  it('indexBaseRows dizi olmayan değerde boş eşlem döndürür ve name alanı olmayan satırı atlar', () => {
    expect(indexBaseRows(undefined).size).toBe(0);
    expect(indexBaseRows(null).size).toBe(0);
    expect(indexBaseRows('metin').size).toBe(0);
    expect(indexBaseRows({ name: 'ROW-1' }).size).toBe(0);

    const savedRow = { name: 'ROW-1', voucher_code: 'FIS-001' };
    const indexedRows = indexBaseRows([
      null,
      'satir',
      ['dizi'],
      {},
      { voucher_code: 'ADSIZ' },
      { name: '', voucher_code: 'BOS' },
      { name: '   ', voucher_code: 'BOSLUK' },
      { name: 42, voucher_code: 'SAYI' },
      savedRow,
    ]);

    expect(indexedRows.size).toBe(1);
    expect(indexedRows.get('ROW-1')).toBe(savedRow);
  });
});
