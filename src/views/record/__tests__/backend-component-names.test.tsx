import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CatalogField } from '../catalog';
import { resolveCatalogEntry } from '../catalogRegistry';
import type { DocField, DocTypeMeta, RecordDataAdapter } from '../types';

// Copy of FIELD_COMPONENTS in the backend shell catalog, without Icon, HTML Editor and Long Int.
const BACKEND_FIELD_COMPONENTS: readonly { fieldtype: string; component: string }[] = [
  { fieldtype: 'Data', component: 'input' },
  { fieldtype: 'Phone', component: 'input' },
  { fieldtype: 'Autocomplete', component: 'input' },
  { fieldtype: 'Barcode', component: 'input' },
  { fieldtype: 'Read Only', component: 'text' },
  { fieldtype: 'Password', component: 'password' },
  { fieldtype: 'Small Text', component: 'text-area' },
  { fieldtype: 'Long Text', component: 'text-area' },
  { fieldtype: 'Text', component: 'text-area' },
  { fieldtype: 'Text Editor', component: 'rich-text' },
  { fieldtype: 'Markdown Editor', component: 'markdown' },
  { fieldtype: 'Code', component: 'code-editor' },
  { fieldtype: 'JSON', component: 'code-editor' },
  { fieldtype: 'Int', component: 'number' },
  { fieldtype: 'Float', component: 'number' },
  { fieldtype: 'Currency', component: 'number' },
  { fieldtype: 'Percent', component: 'number' },
  { fieldtype: 'Date', component: 'date-picker' },
  { fieldtype: 'Datetime', component: 'date-time-picker' },
  { fieldtype: 'Time', component: 'time-picker' },
  { fieldtype: 'Select', component: 'select' },
  { fieldtype: 'Link', component: 'link-select' },
  { fieldtype: 'Dynamic Link', component: 'link-select' },
  { fieldtype: 'Table', component: 'table' },
  { fieldtype: 'Table MultiSelect', component: 'multi-select' },
  { fieldtype: 'Check', component: 'checkbox' },
  { fieldtype: 'Attach', component: 'upload' },
  { fieldtype: 'Attach Image', component: 'upload' },
  { fieldtype: 'Color', component: 'color-picker' },
  { fieldtype: 'Rating', component: 'rating' },
  { fieldtype: 'Duration', component: 'duration' },
  { fieldtype: 'Geolocation', component: 'map' },
  { fieldtype: 'Signature', component: 'signature' },
  { fieldtype: 'Section Break', component: 'section' },
  { fieldtype: 'Column Break', component: 'column' },
  { fieldtype: 'Tab Break', component: 'tab' },
];

const META: DocTypeMeta = {
  schema: {
    name: 'Örnek Kayıt',
    module: 'Örnek',
    sensitivity: 'standard',
    fields: [],
    title_field: 'title',
    search_fields: 'title',
    sort_field: null,
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

function datetimeField(overrides: Partial<DocField> = {}): DocField {
  return {
    fieldname: 'baslangic_zamani',
    fieldtype: 'Datetime',
    label: 'Başlangıç zamanı',
    read_only: false,
    component: 'date-time-picker',
    sensitivity: 'standard',
    ...overrides,
  };
}

function adapterWith(searchLink: RecordDataAdapter['searchLink']): RecordDataAdapter {
  return { getDocTypeMeta: vi.fn(), getRecord: vi.fn(), saveRecord: vi.fn(), searchLink };
}

describe('kayıt görünümü: arka ucun gönderdiği bileşen adları', () => {
  it.each(BACKEND_FIELD_COMPONENTS)(
    '$fieldtype alanı $component bileşen adıyla desteklenir',
    ({ fieldtype, component }) => {
      const entry = resolveCatalogEntry({ fieldtype, component });
      expect(entry.supported).toBe(true);
      // catalogRegistry normalises 'Markdown Editor' to canonicalType 'Markdown'.
      expect(entry.canonicalType).toBe(fieldtype === 'Markdown Editor' ? 'Markdown' : fieldtype);
    },
  );

  it('Datetime alanı date-time-picker adıyla "Desteklenmeyen alan" olmadan çizilir', () => {
    render(
      <CatalogField
        field={datetimeField()}
        value="2026-12-13 09:30:45"
        doc={{ baslangic_zamani: '2026-12-13 09:30:45' }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={adapterWith(vi.fn())}
        locale="tr"
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Desteklenmeyen alan/)).toBeNull();
    const input = screen.getByLabelText('Başlangıç zamanı');
    expect(input).toHaveAttribute('type', 'datetime-local');
    expect(input).toHaveValue('2026-12-13T09:30:45');
  });
});
