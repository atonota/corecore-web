/** The record form shows and reads numbers in the format of the user's country. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { countryRules } from '@/app/locale/country-formats';
import type { NumberFormatCode } from '@/app/locale/country-number';

import { CatalogField } from '../catalog';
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
const adapter: RecordDataAdapter = {
  getDocTypeMeta: vi.fn(),
  getRecord: vi.fn(),
  saveRecord: vi.fn(),
  searchLink: vi.fn(),
};
const field = (fieldtype: string, component: string): DocField => ({
  fieldname: 'x',
  fieldtype,
  label: 'Alan',
  read_only: false,
  component,
  sensitivity: 'standard',
});

function show(target: DocField, code: NumberFormatCode | undefined, formatting?: SiteFormatting) {
  const onChange = vi.fn();
  function Form() {
    const [value, setValue] = useState<unknown>(null);
    return (
      <CatalogField
        field={target}
        value={value}
        doc={{ x: value }}
        doctype="Örnek Kayıt"
        meta={META}
        adapter={adapter}
        locale="en"
        formatting={formatting}
        onChange={(_name, next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  render(
    <LanguageProvider
      initialLanguage="en"
      initialFormatting={{ country: countryRules(code && { number_format: code }) }}
    >
      <Form />
    </LanguageProvider>,
  );
  return onChange;
}

describe('kayıt formunda ülke sayı biçimi', () => {
  it.each([
    ['Currency', 'currency', '#.###,##', '1.234,56', 1234.56, '1234,56'],
    ['Currency', 'currency', '#,###.##', '1,234.56', 1234.56, '1234.56'],
    ['Float', 'float', '#.###,##', '1.234,567', 1234.567, '1234,567'],
    ['Percent', 'percent', '#.###,##', '12,5', 12.5, '12,5'],
    ['Int', 'int', '#.###,##', '1.234', 1234, '1234'],
  ] as const)('%s (%s), %s: %s', async (type, component, code, typed, value, shown) => {
    const user = userEvent.setup();
    const onChange = show(field(type, component), code);
    const input = screen.getByRole('spinbutton');
    await user.type(input, typed);
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(value);
    expect(input).toHaveValue(shown);
  });

  it('ülkenin biçimi sitenin biçiminden önce gelir', async () => {
    const user = userEvent.setup();
    const onChange = show(field('Currency', 'currency'), '#.###,##', {
      time_zone: 'UTC',
      currency: 'EUR',
      number_format: '#,###.##',
      rounding_method: "Banker's Rounding",
    });
    await user.type(screen.getByRole('spinbutton'), '1.234,56');
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(1234.56);
  });

  it('eski sunucuda alan bugünkü gibi okur', async () => {
    const user = userEvent.setup();
    const onChange = show(field('Float', 'float'), undefined);
    await user.type(screen.getByRole('spinbutton'), '1,234.5');
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith(1234.5);
  });

  it('koordinatta tek işaret ondalıktır, binlik değildir', async () => {
    const user = userEvent.setup();
    const onChange = show(field('Geolocation', 'geolocation'), '#.###,##');
    const latitude = screen.getAllByRole('spinbutton')[0]!;
    await user.type(latitude, '52.520');
    await user.tab();
    expect(latitude).toHaveValue('52,5200');
    const saved = JSON.parse(String(onChange.mock.lastCall?.[0])) as {
      features: { geometry: { coordinates: number[] } }[];
    };
    expect(saved.features[0]?.geometry.coordinates).toEqual([0, 52.52]);
  });
});
