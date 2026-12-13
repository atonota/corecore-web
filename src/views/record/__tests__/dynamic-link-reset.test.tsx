import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { dynamicLinkDependents } from '../dynamicLink';
import { RecordView } from '../index';
import type { DocField, DocTypeMeta, RecordDataAdapter, RecordDocument } from '../types';

const DYNAMIC_LINK_META: DocTypeMeta = {
  schema: {
    name: 'Örnek Kayıt',
    module: 'Örnek',
    sensitivity: 'standard',
    title_field: 'hedef_turu',
    search_fields: 'hedef_turu',
    sort_field: 'modified',
    fields: [
      {
        fieldname: 'hedef_turu',
        fieldtype: 'Data',
        label: 'Hedef Türü',
        length: 8,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'ilgili_kayit',
        fieldtype: 'Dynamic Link',
        label: 'İlgili kayıt',
        options: 'hedef_turu',
        reqd: true,
        read_only: false,
        component: 'link-select',
        sensitivity: 'standard',
      },
    ],
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'aaaa',
  perm_version: 'bbbb',
  mobile_cache_allowed: false,
};

const SAMPLE_RECORD: RecordDocument = {
  name: 'ORNEK-0001',
  modified: '2026-11-22 09:00:00.000001',
  docstatus: 0,
  hedef_turu: 'Customer',
  ilgili_kayit: 'ACME',
};

function createAdapter(overrides?: Partial<RecordDataAdapter>): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(async () => DYNAMIC_LINK_META),
    getRecord: vi.fn(async () => SAMPLE_RECORD),
    saveRecord: vi.fn(async () => SAMPLE_RECORD),
    searchLink: vi.fn(async () => []),
    ...overrides,
  };
}

function makeField(
  overrides: Partial<DocField> & Pick<DocField, 'fieldname' | 'fieldtype'>,
): DocField {
  return {
    read_only: false,
    component: 'link-select',
    sensitivity: 'standard',
    ...overrides,
  };
}

describe('dynamic link reset when target doctype field changes (G-69)', () => {
  it('returns the names of two dependent Dynamic Link fields', () => {
    const fields: readonly DocField[] = [
      makeField({ fieldname: 'hedef_turu', fieldtype: 'Data', component: 'input' }),
      makeField({
        fieldname: 'birinci_baglanti',
        fieldtype: 'Dynamic Link',
        options: 'hedef_turu',
      }),
      makeField({ fieldname: 'ikinci_baglanti', fieldtype: 'Dynamic Link', options: 'hedef_turu' }),
    ];

    expect(dynamicLinkDependents(fields, 'hedef_turu')).toEqual([
      'birinci_baglanti',
      'ikinci_baglanti',
    ]);
  });

  it('ignores Dynamic Link fields bound to other fields, empty options, and regular Link fields', () => {
    const fields: readonly DocField[] = [
      makeField({ fieldname: 'baska_baglanti', fieldtype: 'Dynamic Link', options: 'baska_tur' }),
      makeField({ fieldname: 'bos_secenek', fieldtype: 'Dynamic Link', options: '' }),
      makeField({ fieldname: 'tanimsiz_secenek', fieldtype: 'Dynamic Link', options: null }),
      makeField({ fieldname: 'duz_baglanti', fieldtype: 'Link', options: 'hedef_turu' }),
    ];

    expect(dynamicLinkDependents(fields, 'hedef_turu')).toEqual([]);
    expect(dynamicLinkDependents(fields, '')).toEqual([]);
  });

  it('follows chained Dynamic Link dependents and stops on mutually bound fields', () => {
    const chainFields: readonly DocField[] = [
      makeField({ fieldname: 'kind', fieldtype: 'Data', component: 'input' }),
      makeField({ fieldname: 'target_type', fieldtype: 'Dynamic Link', options: 'kind' }),
      makeField({ fieldname: 'target_record', fieldtype: 'Dynamic Link', options: 'target_type' }),
    ];

    expect(dynamicLinkDependents(chainFields, 'kind')).toEqual(['target_type', 'target_record']);

    const cyclicFields: readonly DocField[] = [
      makeField({ fieldname: 'first_link', fieldtype: 'Dynamic Link', options: 'second_link' }),
      makeField({ fieldname: 'second_link', fieldtype: 'Dynamic Link', options: 'first_link' }),
    ];

    expect(dynamicLinkDependents(cyclicFields, 'first_link')).toEqual(['second_link']);
  });

  it('clears the Dynamic Link value in RecordView when the user changes the target type field', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter();

    render(<RecordView doctype="Örnek Kayıt" name="ORNEK-0001" adapter={adapter} />);

    const targetInput = await screen.findByLabelText('Hedef Türü');
    expect(targetInput).toHaveValue('Customer');
    expect(screen.getByText('ACME')).toBeInTheDocument();

    await user.clear(targetInput);
    await user.type(targetInput, 'Supplier');

    expect(targetInput).toHaveValue('Supplier');
    expect(screen.queryByText('ACME')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(screen.getByRole('combobox', { name: /İlgili kayıt/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await user.clear(targetInput);
    await user.type(targetInput, 'Employee');
    expect(screen.getByRole('combobox', { name: /İlgili kayıt/ })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('preserves the Dynamic Link value in RecordView when the user writes the same target type value', async () => {
    const user = userEvent.setup();
    const adapter = createAdapter();

    render(<RecordView doctype="Örnek Kayıt" name="ORNEK-0001" adapter={adapter} />);

    const targetInput = await screen.findByLabelText('Hedef Türü');
    expect(targetInput).toHaveValue('Customer');
    expect(screen.getByText('ACME')).toBeInTheDocument();

    // `hedef_turu` has length 8, so typing past 8 graphemes truncates back to "Customer" and emits onChange("Customer").
    await user.type(targetInput, 'Customer');

    expect(targetInput).toHaveValue('Customer');
    expect(screen.getByText('ACME')).toBeInTheDocument();
  });

  it('preserves the Dynamic Link value in RecordView when the user appends trailing whitespace to the target type', async () => {
    const user = userEvent.setup();
    const widerMeta: DocTypeMeta = {
      ...DYNAMIC_LINK_META,
      schema: {
        ...DYNAMIC_LINK_META.schema,
        fields: DYNAMIC_LINK_META.schema.fields.map((field) =>
          field.fieldname === 'hedef_turu' ? { ...field, length: 16 } : field,
        ),
      },
    };
    const adapter = createAdapter({
      getDocTypeMeta: vi.fn(async () => widerMeta),
    });

    render(<RecordView doctype="Örnek Kayıt" name="ORNEK-0001" adapter={adapter} />);

    const targetInput = await screen.findByLabelText('Hedef Türü');
    expect(targetInput).toHaveValue('Customer');
    expect(screen.getByText('ACME')).toBeInTheDocument();

    await user.type(targetInput, ' ');

    expect(targetInput).toHaveValue('Customer ');
    expect(screen.getByText('ACME')).toBeInTheDocument();
  });
});
