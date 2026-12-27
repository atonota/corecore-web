import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CatalogField } from '../catalog';
import { decimalSeparatorOf } from '../numberFormat';
import type { DocField, DocTypeMeta, RecordDataAdapter, SiteFormatting } from '../types';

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

const FLOAT_FIELD: DocField = {
  fieldname: 'miktar',
  fieldtype: 'Float',
  label: 'Miktar',
  read_only: false,
  component: 'float',
  sensitivity: 'standard',
};

const CURRENCY_FIELD: DocField = {
  fieldname: 'tutar',
  fieldtype: 'Currency',
  label: 'Tutar',
  read_only: false,
  component: 'currency',
  sensitivity: 'standard',
};

function formattingFor(numberFormat: string): SiteFormatting {
  return {
    time_zone: 'Europe/Istanbul',
    currency: 'TRY',
    number_format: numberFormat,
    rounding_method: "Banker's Rounding",
  };
}

function stubAdapter(): RecordDataAdapter {
  return {
    getDocTypeMeta: vi.fn(),
    getRecord: vi.fn(),
    saveRecord: vi.fn(),
    searchLink: vi.fn(),
  };
}

function CurrencyHarness(props: {
  formatting: SiteFormatting;
  onChange: (fieldname: string, nextAmount: unknown) => void;
}) {
  const [amount, setAmount] = useState<unknown>(null);
  return (
    <CatalogField
      field={CURRENCY_FIELD}
      value={amount}
      doc={{ tutar: amount }}
      doctype="Örnek Kayıt"
      meta={META}
      adapter={stubAdapter()}
      locale="tr"
      formatting={props.formatting}
      onChange={(fieldname, nextAmount) => {
        setAmount(nextAmount);
        props.onChange(fieldname, nextAmount);
      }}
    />
  );
}

describe('sayı alanı ondalık ayırıcısı (G-69)', () => {
  it("decimalSeparatorOf iki virgüllü biçim için ',' döndürür", () => {
    expect(decimalSeparatorOf('#.###,##')).toBe(',');
    expect(decimalSeparatorOf('# ###,##')).toBe(',');
  });

  it("decimalSeparatorOf #,###.##, bilinmeyen bir değer ve undefined için '.' döndürür", () => {
    expect(decimalSeparatorOf('#,###.##')).toBe('.');
    expect(decimalSeparatorOf('bilinmeyen')).toBe('.');
    expect(decimalSeparatorOf(undefined)).toBe('.');
  });

  it('sayı biçimi #.###,## iken Float alanı 12.5 değerini "12,5" diye gösterir', () => {
    render(
      <CatalogField
        field={FLOAT_FIELD}
        value={12.5}
        doc={{ miktar: 12.5 }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={stubAdapter()}
        locale="tr"
        formatting={formattingFor('#.###,##')}
        onChange={vi.fn()}
      />,
    );

    const input = screen.getByRole('spinbutton', { name: /Miktar/ });
    expect(input).toHaveValue('12,5');
  });

  it('sayı biçimi #,###.## iken Float alanı 12.5 değerini "12.5" diye gösterir', () => {
    render(
      <CatalogField
        field={FLOAT_FIELD}
        value={12.5}
        doc={{ miktar: 12.5 }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={stubAdapter()}
        locale="tr"
        formatting={formattingFor('#,###.##')}
        onChange={vi.fn()}
      />,
    );

    const input = screen.getByRole('spinbutton', { name: /Miktar/ });
    expect(input).toHaveValue('12.5');
  });

  it('sayı biçimi #.###,## iken kullanıcı Currency alanına "7,25" yazar ve onChange 7.25 sayısını alır', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<CurrencyHarness formatting={formattingFor('#.###,##')} onChange={onChange} />);

    const input = screen.getByRole('spinbutton', { name: /Tutar/ });
    await user.type(input, '7,25');

    expect(onChange).toHaveBeenLastCalledWith('tutar', 7.25);
  });
});
