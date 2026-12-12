import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { CatalogField } from '../catalog';
import type { DocField, DocTypeMeta, DocumentFor, RecordDataAdapter } from '../types';

/**
 * G-69: every Frappe field type maps to one AntD component. One row per field type.
 * The selector is the AntD root class (or the native element) that the component renders.
 */
const FIELD_MAPPING: readonly {
  fieldtype: string;
  component: string;
  selector: string;
  options?: string;
}[] = [
  { fieldtype: 'Data', component: 'input', selector: 'input.ant-input' },
  { fieldtype: 'Small Text', component: 'text-area', selector: 'textarea' },
  { fieldtype: 'Text', component: 'text-area', selector: 'textarea' },
  { fieldtype: 'Long Text', component: 'text-area', selector: 'textarea' },
  { fieldtype: 'Int', component: 'int', selector: '.ant-input-number' },
  { fieldtype: 'Float', component: 'float', selector: '.ant-input-number' },
  { fieldtype: 'Currency', component: 'currency', selector: '.ant-input-number' },
  { fieldtype: 'Percent', component: 'percent', selector: '.ant-input-number' },
  { fieldtype: 'Duration', component: 'duration', selector: '.ant-input-number' },
  { fieldtype: 'Date', component: 'date', selector: '.ant-picker input' },
  { fieldtype: 'Datetime', component: 'datetime', selector: '.ant-picker input' },
  { fieldtype: 'Time', component: 'time', selector: '.ant-picker input' },
  { fieldtype: 'Select', component: 'select', selector: '.ant-select' },
  { fieldtype: 'Link', component: 'link-select', selector: '.ant-select', options: 'User' },
  { fieldtype: 'Dynamic Link', component: 'dynamic-link', selector: '.ant-select' },
  {
    fieldtype: 'Table MultiSelect',
    component: 'table-multiselect',
    selector: '.ant-select-multiple',
    options: 'Expense Tag Link',
  },
  { fieldtype: 'Table', component: 'table', selector: 'table', options: 'Expense Tag Link' },
  { fieldtype: 'Check', component: 'check', selector: '.ant-checkbox, .ant-switch' },
  { fieldtype: 'Attach', component: 'attach', selector: '.ant-upload' },
  { fieldtype: 'Attach Image', component: 'attach-image', selector: '.ant-upload' },
  { fieldtype: 'Text Editor', component: 'text-editor', selector: '[contenteditable], textarea' },
  { fieldtype: 'Color', component: 'color', selector: '.ant-color-picker-trigger' },
  { fieldtype: 'Rating', component: 'rating', selector: '.ant-rate' },
  { fieldtype: 'Geolocation', component: 'geolocation', selector: '.ant-input-number' },
  { fieldtype: 'Signature', component: 'signature', selector: 'canvas' },
  { fieldtype: 'JSON', component: 'json', selector: 'textarea' },
  { fieldtype: 'Code', component: 'code', selector: 'textarea' },
  { fieldtype: 'Password', component: 'password', selector: 'input[type="password"]' },
];

const META: DocTypeMeta = {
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
    'Expense Tag Link': {
      name: 'Expense Tag Link',
      module: 'HRMS TR',
      sensitivity: 'standard',
      title_field: null,
      search_fields: '',
      sort_field: null,
      fields: [
        {
          fieldname: 'tag',
          fieldtype: 'Link',
          label: 'Etiket',
          options: 'Tag',
          in_list_view: true,
          read_only: false,
          component: 'link',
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

function stubAdapter(): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(),
    getRecord: vi.fn(),
    saveRecord: vi.fn(),
    searchLink: vi.fn(async () => []),
  };
}

describe('G-69 alan tipi → AntD bileşeni eşlemesi', () => {
  it.each(FIELD_MAPPING)('$fieldtype alanı $selector olarak çizilir', (row) => {
    const field: DocField = {
      fieldname: 'alan',
      fieldtype: row.fieldtype,
      label: row.fieldtype,
      read_only: false,
      component: row.component,
      sensitivity: 'standard',
      ...(row.options ? { options: row.options } : {}),
      ...(row.fieldtype === 'Select'
        ? {
            choices: [
              { value: 'A', label: 'A' },
              { value: 'B', label: 'B' },
            ],
          }
        : {}),
    };
    const { container } = render(
      <CatalogField
        field={field}
        value={null}
        doc={{ name: 'new-1' }}
        doctype="Expense Claim"
        meta={META}
        adapter={stubAdapter()}
        locale="tr"
        onChange={vi.fn()}
      />,
    );
    expect(
      container.querySelector(row.selector),
      `${row.fieldtype} → ${row.selector}`,
    ).not.toBeNull();
  });
});

it('keeps generated core types and runtime custom properties', () => {
  type Core = DocumentFor<'Leave Application'>;
  expectTypeOf<Core['employee']>().toEqualTypeOf<string | null | undefined>();
  expectTypeOf<Core['custom_note']>().toBeUnknown();
  expectTypeOf<DocumentFor<'Custom Doc'>['custom_note']>().toBeUnknown();
});

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['Date', 'date', '2026-02-31', ''],
  ['Datetime', 'datetime', '2026-02-31 12:30:00.123456', ''],
  ['Datetime', 'datetime', '2026-02-31T12:30:00+02:00', ''],
  ['Datetime', 'datetime', '2024-02-29 23:30:00.123456', '29.02.2024 23:30:00'],
  ['Datetime', 'datetime', '2024-02-29T23:30:00.123Z', '01.03.2024 02:30:00'],
  ['Datetime', 'datetime', '2026-03-08 02:30:00', '08.03.2026 02:30:00'],
  ['Datetime', 'datetime', '2026-12-12 16:35:09', '12.12.2026 16:35:09'],
  ['Datetime', 'datetime', '2026-11-27T06:05:00Z', '27.11.2026 09:05:00'],
  ['Datetime', 'datetime', '2026-11-27T08:05:00+02:00', '27.11.2026 09:05:00'],
  ['Datetime', 'datetime', '2026-11-27T06:05:00Z', '27.11.2026 01:05:00', ''],
  ['Datetime', 'datetime', '2026-11-27 25:15:00', ''],
  ['Datetime', 'datetime', '2026-11-27T24:00:00+02:00', ''],
  ['Time', 'time', '25:15:00', ''],
  ['Time', 'time', '23:60:00', ''],
  ['Time', 'time', '23:59:60', ''],
  ['Time', 'time', '23:59:59.123456', '23:59:59'],
  ['Time', 'time', '23:59', '23:59:00'],
  ['Datetime', 'datetime', '2026-11-27T23:59+02:00', '28.11.2026 00:59:00'],
  ['Time', 'time', '16:35:09'],
])(
  'restores %s without changing the stored wall time',
  (fieldtype, component, value, expected?: string, zone?: string) => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(new Date(2026, 2, 8, 2, 30).getHours()).toBe(3);
    const field: DocField = {
      fieldname: 'stamp',
      fieldtype,
      component,
      read_only: false,
      sensitivity: 'standard',
    };
    const change = vi.fn();
    render(
      <CatalogField
        field={field}
        value={value}
        doc={{ stamp: value }}
        formatting={{
          time_zone: zone ?? 'Europe/Istanbul',
          currency: null,
          number_format: '#,###.##',
          rounding_method: '',
        }}
        doctype={META.schema.name}
        meta={META}
        adapter={stubAdapter()}
        locale="tr"
        onChange={change}
      />,
    );
    expect(screen.getByRole('textbox')).toHaveValue(expected ?? value);
    expect(change).not.toHaveBeenCalled();
  },
);

it.each([
  ['Date', 'date', 'Bugün', '2026-12-13', 'Europe/Istanbul'],
  ['Datetime', 'datetime', 'Şimdi', '2026-12-13 01:30:00', 'Europe/Istanbul'],
  ['Time', 'time', 'Şimdi', '01:30:00', 'Europe/Istanbul'],
  ['Time', 'time', 'Şimdi', '22:30:00', ''],
])(
  'uses the effective clock for %s (%s, %s → %s, zone "%s")',
  async (fieldtype, component, shortcut, expected, zone) => {
    vi.stubEnv('TZ', 'UTC');
    vi.setSystemTime(new Date('2026-12-12T22:30:00Z'));
    const change = vi.fn();
    try {
      render(
        <CatalogField
          field={{
            fieldname: 'stamp',
            fieldtype,
            component,
            read_only: false,
            sensitivity: 'standard',
          }}
          value={null}
          doc={{}}
          formatting={{
            time_zone: zone,
            currency: null,
            number_format: '',
            rounding_method: '',
          }}
          doctype={META.schema.name}
          meta={META}
          adapter={stubAdapter()}
          locale="tr"
          onChange={change}
        />,
      );
      fireEvent.click(screen.getByRole('textbox'));
      fireEvent.click(await screen.findByText(shortcut));
      expect(change).toHaveBeenCalledWith('stamp', expected);
    } finally {
      vi.useRealTimers();
    }
  },
);

it.each([false, true])(
  'resolves constructor fields in Link filters (explicitly assigned=%s)',
  async (assigned) => {
    const doc: Record<string, unknown> = assigned ? { constructor: 'child value' } : {};
    const parentDoc: Record<string, unknown> = assigned ? { constructor: 'parent value' } : {};
    const current = assigned ? 'child value' : null;
    const parent = assigned ? 'parent value' : null;
    const adapter = stubAdapter();
    render(
      <CatalogField
        field={{
          fieldname: 'employee',
          fieldtype: 'Link',
          component: 'link-select',
          options: 'Employee',
          read_only: false,
          sensitivity: 'standard',
          link_filters: { current: 'doc.constructor', parent: 'parent.constructor' },
        }}
        value={null}
        doc={doc}
        parentDoc={parentDoc}
        doctype={META.schema.name}
        meta={META}
        adapter={adapter}
        locale="tr"
        onChange={vi.fn()}
      />,
    );
    fireEvent.mouseDown(screen.getByRole('combobox'));
    await waitFor(() =>
      expect(adapter.searchLink).toHaveBeenCalledWith(
        expect.objectContaining({ filters: { current, parent } }),
      ),
    );
  },
);

it('passes the child Link filter to a Table MultiSelect lookup', async () => {
  const child = META.child_tables['Expense Tag Link']!;
  const meta = {
    ...META,
    child_tables: {
      [child.name]: {
        ...child,
        fields: child.fields.map((field) => ({
          ...field,
          link_filters: { company: 'parent.company' },
        })),
      },
    },
  };
  const field: DocField = {
    fieldname: 'tags',
    fieldtype: 'Table MultiSelect',
    options: child.name,
    component: 'table-multiselect',
    read_only: false,
    sensitivity: 'standard',
  };
  const adapter = stubAdapter();
  render(
    <CatalogField
      field={field}
      value={[]}
      doc={{ company: 'C1' }}
      doctype={META.schema.name}
      meta={meta}
      adapter={adapter}
      locale="tr"
      onChange={vi.fn()}
    />,
  );
  fireEvent.mouseDown(screen.getByRole('combobox'));
  await waitFor(() =>
    expect(adapter.searchLink).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'Tag', filters: { company: 'C1' } }),
    ),
  );
});

it('prefers the Table MultiSelect link_filters over the child Link filter', async () => {
  const child = META.child_tables['Expense Tag Link']!;
  const meta = {
    ...META,
    child_tables: {
      [child.name]: {
        ...child,
        fields: child.fields.map((field) => ({
          ...field,
          link_filters: { company: 'parent.other_company' },
        })),
      },
    },
  };
  const field: DocField = {
    fieldname: 'tags',
    fieldtype: 'Table MultiSelect',
    options: child.name,
    component: 'table-multiselect',
    read_only: false,
    sensitivity: 'standard',
    link_filters: { company: 'doc.company' },
  };
  const adapter = stubAdapter();
  render(
    <CatalogField
      field={field}
      value={[]}
      doc={{ company: 'C1', other_company: 'C2' }}
      doctype={META.schema.name}
      meta={meta}
      adapter={adapter}
      locale="tr"
      onChange={vi.fn()}
    />,
  );
  fireEvent.mouseDown(screen.getByRole('combobox'));
  await waitFor(() =>
    expect(adapter.searchLink).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'Tag', filters: { company: 'C1' } }),
    ),
  );
});

function renderTurkishDate(value: string, fieldtype = 'Date') {
  const onChange = vi.fn();
  render(
    <CatalogField
      field={{
        fieldname: 'stamp',
        fieldtype,
        component: fieldtype === 'Date' ? 'date' : 'datetime',
        read_only: false,
        sensitivity: 'standard',
      }}
      value={value}
      doc={{ stamp: value }}
      doctype={META.schema.name}
      meta={META}
      adapter={stubAdapter()}
      locale="tr"
      onChange={onChange}
    />,
  );
  return onChange;
}

it('displays a stored date in the Turkish input format', () => {
  renderTurkishDate('2026-12-17');
  expect(screen.getByRole('textbox')).toHaveValue('17.12.2026');
});

it('saves a typed Turkish date in the server format', async () => {
  const onChange = renderTurkishDate('');
  const input = screen.getByRole('textbox');
  fireEvent.click(input);
  fireEvent.change(input, { target: { value: '18.12.2026' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('stamp', '2026-12-18'));
});

it('displays a stored datetime in the Turkish input format', () => {
  renderTurkishDate('2026-12-17 09:05:00', 'Datetime');
  expect(screen.getByRole('textbox')).toHaveValue('17.12.2026 09:05:00');
});

it('saves a typed Turkish datetime in the server format', async () => {
  const onChange = renderTurkishDate('', 'Datetime');
  const input = screen.getByRole('textbox');
  fireEvent.click(input);
  fireEvent.change(input, { target: { value: '18.12.2026 14:30:15' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('stamp', '2026-12-18 14:30:15'));
});

describe.each([
  ['Link', 'link-select', 'Employee', 'Employee'],
  ['Dynamic Link', 'dynamic-link', 'target_type', 'Customer'],
])('%s search', (fieldtype, component, options, target) => {
  it.each([true, false])(
    'passes the target and metadata filters (filtered=%s)',
    async (filtered) => {
      const adapter = stubAdapter();
      render(
        <CatalogField
          field={{
            fieldname: 'reference',
            fieldtype,
            component,
            options,
            read_only: false,
            sensitivity: 'standard',
            ...(filtered && { link_filters: { company: 'doc.company' } }),
          }}
          value={null}
          doc={{ target_type: 'Customer', company: 'C1' }}
          doctype={META.schema.name}
          meta={META}
          adapter={adapter}
          locale="tr"
          onChange={vi.fn()}
        />,
      );
      fireEvent.mouseDown(screen.getByRole('combobox'));
      await waitFor(() => expect(adapter.searchLink).toHaveBeenCalled());
      const [request] = vi.mocked(adapter.searchLink).mock.calls[0]!;
      expect(request.doctype).toBe(target);
      expect(request.filters).toEqual(filtered ? { company: 'C1' } : undefined);
    },
  );
});

it.each([
  ['Date', 'date', 'Başlangıç tarihi', '2026-12-17', '17.12.2026', '18.12.2026'],
  [
    'Datetime',
    'datetime',
    'İşlem zamanı',
    '2026-12-17 09:05:00',
    '17.12.2026 09:05:00',
    '18.12.2026 14:30:15',
  ],
  ['Time', 'time', 'Başlangıç saati', '16:35:09', '16:35:09', '18:45:00'],
])(
  'focuses a locked %s field with Tab, shows the localized value, and rejects typing',
  async (fieldtype, component, label, stored, displayed, typed) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <CatalogField
        field={{
          fieldname: 'stamp',
          fieldtype,
          label,
          component,
          read_only: true,
          sensitivity: 'standard',
        }}
        value={stored}
        doc={{ stamp: stored }}
        doctype={META.schema.name}
        meta={META}
        adapter={stubAdapter()}
        locale="tr"
        onChange={onChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: label });
    expect(input).toHaveValue(displayed);
    expect(input).toHaveAttribute('readonly');
    expect(container.querySelector('.ant-picker')).toBeNull();

    await user.tab();
    expect(input).toHaveFocus();

    await user.keyboard(`{Backspace}${typed}{Enter}`);
    await user.type(input, typed);
    expect(input).toHaveValue(displayed);
    expect(onChange).not.toHaveBeenCalled();
  },
);
