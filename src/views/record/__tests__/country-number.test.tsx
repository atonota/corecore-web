/** The record form shows and reads numbers in the format of the user's country. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';
import { countryRules, type CountryFormats } from '@/app/locale/country-formats';
import type { NumberFormatCode } from '@/app/locale/country-number';
import { UnreadNumber } from '@/app/locale/unread-number';

import { CatalogField } from '../catalog';
import { RecordView } from '../RecordView';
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
    ['Currency', 'currency', '#.###,##', '1.234,56', 1234.56, '1.234,56'],
    ['Currency', 'currency', '#.###,##', '1234567,5', 1234567.5, '1.234.567,50'],
    ['Currency', 'currency', '#,###.##', '1,234.56', 1234.56, '1,234.56'],
    ['Float', 'float', '#.###,##', '1.234,567', 1234.567, '1.234,567'],
    ['Float', 'float', '#,##,###.##', '1234567.5', 1234567.5, '12,34,567.5'],
    ['Percent', 'percent', '#.###,##', '12,5', 12.5, '12,5'],
    ['Percent', 'percent', '#.###,##', '1250,5', 1250.5, '1.250,5'],
    // A whole number may be a year, so it has no thousands mark.
    ['Int', 'int', '#.###,##', '1.234', 1234, '1234'],
    ['Int', 'int', '#.###,##', '2026', 2026, '2026'],
    // A duration is never a year. The list groups it too.
    ['Duration', 'duration', '#.###,##', '86400', 86400, '86.400'],
  ] as const)('%s (%s), %s: %s', async (type, component, code, typed, value, shown) => {
    const user = userEvent.setup();
    const onChange = show(field(type, component), code);
    const input = screen.getByRole('spinbutton');
    await user.type(input, typed);
    // The text stays as typed until the user leaves the field.
    expect(input).toHaveValue(typed);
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
    const [latitude, longitude] = screen.getAllByRole('spinbutton') as [HTMLElement, HTMLElement];
    await user.type(latitude, '52.520');
    await user.tab();
    expect(latitude).toHaveValue('52,5200');
    // One coordinate is not a place yet, and the empty one is not 0.
    expect(onChange.mock.lastCall?.[0]).toBeInstanceOf(UnreadNumber);
    await user.type(longitude, '13.4');
    const saved = JSON.parse(String(onChange.mock.lastCall?.[0])) as {
      features: { geometry: { coordinates: number[] } }[];
    };
    expect(saved.features[0]?.geometry.coordinates).toEqual([13.4, 52.52]);
  });
});

const FORM_FIELDS: DocField[] = [
  { ...field('Currency', 'currency'), fieldname: 'amount', label: 'Amount' },
  { ...field('Int', 'int'), fieldname: 'count', label: 'Count' },
  { ...field('Currency', 'currency'), fieldname: 'price', label: 'Price', non_negative: true },
  { ...field('Float', 'float'), fieldname: 'rate', label: 'Rate', precision: '3' },
  { ...field('Float', 'float'), fieldname: 'factor', label: 'Factor' },
  { ...field('Geolocation', 'geolocation'), fieldname: 'place', label: 'Place' },
  {
    ...field('Table', 'table'),
    fieldname: 'rows',
    label: 'Rows',
    options: 'Row',
  },
];
const FORM_META: DocTypeMeta = {
  ...META,
  schema: { ...META.schema, fields: FORM_FIELDS },
  child_tables: {
    Row: {
      ...META.schema,
      name: 'Row',
      fields: [{ ...field('Currency', 'currency'), fieldname: 'cost', label: 'Cost' }],
    },
  },
};
const STORED = {
  name: 'K-1',
  modified: '2026-12-27 10:00:00.000000',
  docstatus: 0 as const,
  amount: 5,
  count: 1,
  place: null,
  rows: [{ name: 'r1', cost: 7 }],
};

/** The real record form with a stored record. */
async function openForm(
  code: NumberFormatCode | undefined,
  over: Record<string, unknown> = {},
  locale: 'en' | 'tr' = 'en',
) {
  const stored = { ...STORED, ...over };
  const saveRecord = vi.fn((params: { data: Record<string, unknown> }) =>
    Promise.resolve({ ...stored, ...params.data }),
  );
  render(
    <LanguageProvider
      initialLanguage={locale}
      initialFormatting={{ country: countryRules(code && { number_format: code }) }}
    >
      <RecordView
        doctype="Örnek Kayıt"
        name="K-1"
        locale={locale}
        adapter={{
          ...adapter,
          getDocTypeMeta: () => Promise.resolve(FORM_META),
          getRecord: () => Promise.resolve(stored),
          saveRecord: saveRecord as unknown as RecordDataAdapter['saveRecord'],
        }}
      />
    </LanguageProvider>,
  );
  const amount = await screen.findByRole<HTMLInputElement>('spinbutton', { name: /Amount/ });
  return { amount, saveRecord, user: userEvent.setup() };
}
const save = () => screen.getByRole('button', { name: /^Save/ });

describe('kayıtlı sayıda binlik ayırıcı (G-69)', () => {
  it.each([
    ['Türkiye', '#.###,##', '1.234.567,50', '1234567,50'],
    ['ABD', '#,###.##', '1,234,567.50', '1234567.50'],
    ['Hindistan', '#,##,###.##', '12,34,567.50', '1234567.50'],
  ] as const)(
    '%s: alan %s ile %s gösterir, odakta %s; girip çıkmak formu değiştirmez',
    async (_country, code, shown, plain) => {
      const { amount, saveRecord, user } = await openForm(code, { amount: 1234567.5 });
      expect(amount).toHaveValue(shown);
      await user.click(amount);
      expect(amount).toHaveValue(plain);
      await user.tab();
      expect(amount).toHaveValue(shown);
      expect(screen.queryByText(/unsaved change/)).toBeNull();
      await user.type(amount, '{End}{Backspace}{Backspace}25');
      await user.tab();
      await user.click(save());
      await waitFor(() =>
        expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: 1234567.25 }),
      );
    },
  );

  it('alt tablo hücresi gruplanır, tam sayı ve koordinat gruplanmaz', async () => {
    await openForm('#.###,##', {
      count: 2026,
      factor: 1234.5,
      rows: [{ name: 'r1', cost: 9876.5 }],
    });
    const box = (name: RegExp) => screen.getByRole('spinbutton', { name });
    expect(box(/Cost/)).toHaveValue('9.876,50');
    expect(box(/Factor/)).toHaveValue('1.234,5');
    expect(box(/Count/)).toHaveValue('2026');
    expect(box(/Latitude/)).toHaveValue('');
  });

  it('salt okunur kayıt sayıyı gruplu gösterir, odakta da', async () => {
    const { amount, user } = await openForm('#.###,##', { amount: 1234567.5, docstatus: 1 });
    expect(amount).toHaveAttribute('readonly');
    expect(amount).toHaveValue('1.234.567,50');
    await user.click(amount);
    expect(amount).toHaveValue('1.234.567,50');
  });
});
const EXAMPLE = {
  '#,###.##': '1,234.56',
  '#.###,##': '1.234,56',
  '#,##,###.##': '1,234.56',
};
const COUNTRIES = [
  ['ABD', '#,###.##', '.'],
  ['Almanya', '#.###,##', ','],
  ['Hindistan', '#,##,###.##', '.'],
  ['Türkiye', '#.###,##', ','],
] as const;

describe('anlaşılmayan sayı metni', () => {
  const UNREAD = [
    ['ABD', '#,###.##', '12,34,567'],
    ['ABD', '#,###.##', '1,2345'],
    ['ABD', '#,###.##', '1,5'],
    ['Almanya', '#.###,##', '1.234.56'],
    ['Almanya', '#.###,##', '1.2345'],
    ['Türkiye', '#.###,##', '1.5'],
    ['Türkiye', '#.###,##', '12,34,567'],
    ['Hindistan', '#,##,###.##', '12,34'],
    ['Hindistan', '#,##,###.##', '12,34,56'],
  ] as const;
  const ways = UNREAD.flatMap((row) =>
    (['yazma', 'yapıştırma'] as const).flatMap((how) =>
      (['Tab', 'Enter'] as const).map((key) => [...row, how, key] as const),
    ),
  );
  it.each(ways)(
    '%s, %s, %j: %s ve %s sonrası metin kalır, alan geçersizdir, kayıt durur',
    async (_country, code, text, how, key) => {
      const { amount, saveRecord, user } = await openForm(code);
      await user.clear(amount);
      if (how === 'yazma') await user.type(amount, text);
      else await user.paste(text);
      expect(amount).toHaveValue(text);
      await user.keyboard(`{${key}}`);
      expect(amount).toHaveValue(text);
      expect(amount).toHaveAttribute('aria-invalid', 'true');
      expect(amount).toHaveAccessibleDescription(
        `Amount must be a valid number. Example: ${EXAMPLE[code]}`,
      );
      await user.click(save());
      expect(saveRecord).not.toHaveBeenCalled();
      expect(amount).toHaveValue(text);
      expect(amount).toHaveFocus();
    },
  );

  it.each([
    ['ABD', '#,###.##', '1,234.56', 1234.56],
    ['Almanya', '#.###,##', '1.234,56', 1234.56],
    ['Türkiye', '#.###,##', '1.234.567', 1234567],
    ['Hindistan', '#,##,###.##', '12,34,567', 1234567],
    ['Hindistan', '#,##,###.##', '1,234,567', 1234567],
  ] as const)('%s, %s: %j yapıştırılınca %d kaydedilir', async (_country, code, text, value) => {
    const { amount, saveRecord, user } = await openForm(code);
    await user.clear(amount);
    await user.paste(text);
    await user.tab();
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.click(save());
    await waitFor(() => expect(saveRecord).toHaveBeenCalledOnce());
    expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: value });
  });

  it('yazarken uyarı çıkmaz; metin düzelince uyarı gider ve kayıt sürer', async () => {
    const { amount, saveRecord, user } = await openForm('#,###.##');
    await user.clear(amount);
    await user.type(amount, '1,2');
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.tab();
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    await user.type(amount, '34');
    expect(amount).toHaveValue('1,234');
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.click(save());
    await waitFor(() => expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: 1234 }));
  });

  it('boşaltmak uyarıyı kaldırır ve değeri siler', async () => {
    const { amount, saveRecord, user } = await openForm('#.###,##');
    await user.clear(amount);
    await user.type(amount, '1.5');
    await user.tab();
    await user.clear(amount);
    await user.tab();
    expect(amount).toHaveValue('');
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.click(save());
    await waitFor(() => expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: null }));
  });

  it('ok tuşu anlaşılmayan metni sayıya çevirmez', async () => {
    const { amount, user } = await openForm('#.###,##');
    await user.clear(amount);
    await user.type(amount, '1.5{ArrowUp}');
    expect(amount).toHaveValue('1.5');
  });

  it('değişikliklerden vazgeçmek kayıtlı sayıyı geri getirir', async () => {
    const { amount, user } = await openForm('#.###,##');
    await user.clear(amount);
    await user.type(amount, '1.5');
    await user.tab();
    await user.click(screen.getByRole('button', { name: /Discard/ }));
    expect(amount).toHaveValue('5,00');
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('tam sayı alanı kendi iletisini gösterir', async () => {
    const { user } = await openForm('#.###,##');
    const count = screen.getByRole('spinbutton', { name: /Count/ });
    await user.clear(count);
    await user.type(count, '1.23');
    await user.tab();
    expect(count).toHaveValue('1.23');
    expect(count).toHaveAccessibleDescription('Count must be a whole number. Example: 1.234');
  });

  it('alt tablo hücresindeki metin de kaydı durdurur', async () => {
    const { saveRecord, user } = await openForm('#,###.##');
    const cost = screen.getByRole('spinbutton', { name: /Cost/ });
    await user.clear(cost);
    await user.type(cost, '1,2345');
    await user.click(save());
    expect(cost).toHaveValue('1,2345');
    expect(cost).toHaveAttribute('aria-invalid', 'true');
    expect(cost).toHaveFocus();
    expect(
      screen.getByText('Row 1: Cost must be a valid number. Example: 1,234.56'),
    ).toBeInTheDocument();
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it('koordinattaki metin de kaydı durdurur, öteki koordinat kalır', async () => {
    const { saveRecord, user } = await openForm('#.###,##');
    const [lat, lng] = ['Latitude', 'Longitude'].map((name) =>
      screen.getByRole('spinbutton', { name }),
    ) as [HTMLElement, HTMLElement];
    await user.clear(lng);
    await user.type(lng, '13,4');
    await user.clear(lat);
    await user.type(lat, '52.5.2');
    await user.tab();
    expect(lat).toHaveValue('52.5.2');
    expect(lat).toHaveAttribute('aria-invalid', 'true');
    expect(lng).not.toHaveAttribute('aria-invalid', 'true');
    expect(lng).toHaveValue('13,4000');
    await user.click(save());
    expect(saveRecord).not.toHaveBeenCalled();
  });

  it('ülke biçimi yokken alan bugünkü gibi davranır', async () => {
    const { amount, saveRecord, user } = await openForm(undefined);
    await user.clear(amount);
    await user.type(amount, '1.2.3');
    await user.tab();
    expect(amount).toHaveValue('1.20');
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.click(save());
    await waitFor(() => expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: 1.2 }));
  });
});

const TOO_LONG = (name: string) => `${name} has too many digits. Write a shorter number.`;

describe('okunan ama kurala uymayan sayı', () => {
  // [field, text, message]
  const broken = (mark: '.' | ',', code: keyof typeof EXAMPLE) => {
    const group = mark === '.' ? ',' : '.';
    return [
      ['Price', '-5', 'Price cannot be negative.'],
      ['Count', `1${mark}5`, `Count must be a whole number. Example: 1${group}234`],
      ['Count', `1${mark}234`, `Count must be a whole number. Example: 1${group}234`],
      [
        'Amount',
        `1${mark}234`,
        `Amount can have at most 2 decimal places. Example: ${EXAMPLE[code]}`,
      ],
      [
        'Rate',
        `1${mark}2345`,
        `Rate can have at most 3 decimal places. Example: 1${group}234${mark}560`,
      ],
      ['Count', '9007199254740993', TOO_LONG('Count')],
      ['Amount', `12345678901234567${mark}89`, TOO_LONG('Amount')],
      ['Latitude', '91', 'Latitude must be between -90 and 90.'],
    ] as const;
  };
  const rows = COUNTRIES.flatMap(([country, code, mark]) =>
    broken(mark, code).flatMap(([name, text, message]) =>
      (['yazma', 'yapıştırma'] as const).flatMap((how) =>
        (['Tab', 'Enter', 'Kaydet'] as const).map(
          (way) => [country, name, text, how, way, code, message] as const,
        ),
      ),
    ),
  );
  it.each(rows)(
    '%s, %s, %j, %s, %s: metin kalır, alan geçersizdir, kayıt durur',
    async (_country, name, text, how, way, code, message) => {
      const { saveRecord, user } = await openForm(code);
      const input = screen.getByRole('spinbutton', { name: new RegExp(name) });
      await user.clear(input);
      if (how === 'yazma') await user.type(input, text);
      else await user.paste(text);
      if (way !== 'Kaydet') {
        await user.keyboard(`{${way}}`);
        expect(input).toHaveValue(text);
        expect(input).toHaveAttribute('aria-invalid', 'true');
      }
      await user.click(save());
      expect(input).toHaveValue(text);
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveAccessibleDescription(message);
      expect(input.closest('.ant-input-number-status-error')).not.toBeNull();
      expect(input).toHaveFocus();
      expect(saveRecord).not.toHaveBeenCalled();
    },
  );

  it.each(COUNTRIES)('%s: sondaki sıfırlar basamak sayılmaz', async (_country, code, mark) => {
    const { amount, saveRecord, user } = await openForm(code);
    await user.clear(amount);
    await user.type(amount, `12${mark}500`);
    await user.tab();
    expect(amount).toHaveValue(`12${mark}50`);
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.click(save());
    await waitFor(() => expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: 12.5 }));
  });

  it.each(['Tab', 'Enter'])(
    'dokunulmayan fazla basamaklı ya da eksi kayıtlı değer %s ile değişmez',
    async (key) => {
      const { amount, user } = await openForm('#.###,##', { amount: 1.23456, price: -5 });
      const price = screen.getByRole('spinbutton', { name: /Price/ });
      for (const [input, shown] of [
        [amount, '1,23'],
        [price, '-5,00'],
      ] as const) {
        await user.click(input);
        await user.keyboard(`{${key}}`);
        await user.tab();
        expect(input).toHaveValue(shown);
        expect(input).not.toHaveAttribute('aria-invalid', 'true');
      }
      expect(screen.queryByText(/unsaved change/)).toBeNull();
    },
  );

  it.each([
    ['0,1', 0.1],
    ['1.234,50', 1234.5],
    ['9007199254740991', 9007199254740991],
    ['1234567890123,45', 1234567890123.45],
    ['100000000000000000000', 1e20],
    ['0000000000000000001,50', 1.5],
    [',50', 0.5],
  ])('sayı olarak tam saklanan %s kabul edilir', async (text, value) => {
    const { amount, saveRecord, user } = await openForm('#.###,##');
    await user.clear(amount);
    await user.type(amount, text);
    await user.tab();
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await user.click(save());
    await waitFor(() => expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ amount: value }));
  });

  // `Factor` has no digit limit. A number has one result, however it is written.
  it.each([
    [',1234567890123456', 0.1234567890123456],
    ['0,1234567890123456', 0.1234567890123456],
    ['-,1234567890123456', -0.1234567890123456],
    ['0,00000012', 1.2e-7],
    [',00000012', 1.2e-7],
    ['0,0000001234567890123456', 1.234567890123456e-7],
    ['0,12345678901234567', undefined],
    [',12345678901234567', undefined],
    ['0,000000123456789012345678', undefined],
  ])('basamak sınırı olmayan alanda %s', async (text, value) => {
    const { saveRecord, user } = await openForm('#.###,##');
    const factor = screen.getByRole('spinbutton', { name: /Factor/ });
    await user.type(factor, text);
    await user.tab();
    await user.click(save());
    if (value === undefined) {
      expect(factor).toHaveValue(text);
      expect(factor).toHaveAccessibleDescription(TOO_LONG('Factor'));
      expect(saveRecord).not.toHaveBeenCalled();
    } else
      await waitFor(() => expect(saveRecord.mock.calls[0]?.[0].data).toEqual({ factor: value }));
  });

  // `Intl` writes at most 100 digits after the mark and throws for more.
  it('100 basamaktan küçük kayıtlı sayı formu düşürmez ve değişmez', async () => {
    const { user } = await openForm('#.###,##', { factor: 1e-120 });
    const factor = screen.getByRole('spinbutton', { name: /Factor/ });
    await user.click(factor);
    await user.tab();
    expect(factor).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/unsaved change/)).toBeNull();
  });

  it('kayıtlı çok küçük sayı ülkenin işaretiyle görünür ve değişmez', async () => {
    const { user } = await openForm('#.###,##', { factor: 1.2e-7 });
    const factor = screen.getByRole('spinbutton', { name: /Factor/ });
    expect(factor).toHaveValue('0,00000012');
    await user.click(factor);
    await user.tab();
    expect(factor).toHaveValue('0,00000012');
    expect(factor).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/unsaved change/)).toBeNull();
  });

  it('dokunulmayan çok uzun kayıtlı sayı değişmez', async () => {
    const { user } = await openForm('#.###,##', { count: 9007199254740992, amount: 0.1 + 0.2 });
    for (const name of [/Count/, /Amount/]) {
      const input = screen.getByRole('spinbutton', { name });
      await user.click(input);
      await user.tab();
      expect(input).not.toHaveAttribute('aria-invalid', 'true');
    }
    expect(screen.queryByText(/unsaved change/)).toBeNull();
  });

  it('kayıtta olmayan alt tablo hücresindeki yanlış metin formu değişmiş yapar', async () => {
    const { user } = await openForm('#,###.##', { rows: [{ name: 'r1' }] });
    expect(screen.queryByText(/unsaved change/)).toBeNull();
    await user.type(screen.getByRole('spinbutton', { name: /Cost/ }), '1,2345');
    expect(screen.getByText(/unsaved change/)).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it('Türkçe ileti örneği ülkenin biçimiyle yazar', async () => {
    const { amount, user } = await openForm('#,###.##', {}, 'tr');
    await user.clear(amount);
    await user.type(amount, '1,5');
    await user.tab();
    expect(amount).toHaveAccessibleDescription(
      'Amount alanı geçerli bir sayı olmalıdır. Örnek: 1,234.56',
    );
    await user.clear(amount);
    await user.type(amount, '1.234');
    await user.tab();
    expect(amount).toHaveAccessibleDescription(
      'Amount alanında en çok 2 ondalık basamak olabilir. Örnek: 1,234.56',
    );
    await user.clear(amount);
    await user.type(amount, '12345678901234567.89');
    await user.tab();
    expect(amount).toHaveAccessibleDescription(
      'Amount alanındaki sayı çok uzun. Daha kısa bir sayı yazın.',
    );
  });

  it('ülke biçimi yokken çekme ve yuvarlama bugünkü gibidir', async () => {
    const { saveRecord, user } = await openForm(undefined);
    for (const [name, text, shown] of [
      ['Price', '-5', '0.00'],
      ['Count', '1.5', '2'],
      ['Amount', '1.234', '1.23'],
      ['Latitude', '91', '90.0000'],
      ['Longitude', '13.4', '13.4000'],
    ] as const) {
      const input = screen.getByRole('spinbutton', { name: new RegExp(name) });
      await user.clear(input);
      await user.type(input, text);
      await user.tab();
      expect(input).toHaveValue(shown);
      expect(input).not.toHaveAttribute('aria-invalid', 'true');
    }
    await user.click(save());
    await waitFor(() =>
      expect(saveRecord.mock.calls[0]?.[0].data).toMatchObject({
        price: 0,
        count: 2,
        amount: 1.23,
      }),
    );
  });
});

describe('tarih alanının altındaki okunur satır', () => {
  const US: CountryFormats = {
    date_format: 'mm/dd/yyyy',
    hour_cycle: 'h12',
    number_format: '#,###.##',
  };
  const DE: CountryFormats = {
    date_format: 'dd.mm.yyyy',
    hour_cycle: 'h23',
    number_format: '#.###,##',
  };
  function showField(
    type: string,
    value: unknown,
    formats: CountryFormats | undefined,
    locale: 'en' | 'tr' = 'en',
    extra: { error?: string; description?: string; readOnly?: boolean } = {},
  ) {
    const onChange = vi.fn();
    const target: DocField = {
      ...field(type, type === 'Read Only' ? 'read-only' : type.toLowerCase()),
      ...(extra.description ? { description: extra.description } : {}),
      read_only: extra.readOnly === true,
    };
    const ui = (next: unknown) => (
      <LanguageProvider
        initialLanguage={locale}
        initialFormatting={{ country: countryRules(formats) }}
      >
        <CatalogField
          field={target}
          value={next}
          doc={{ x: next }}
          doctype="Örnek Kayıt"
          meta={META}
          adapter={adapter}
          locale={locale}
          error={extra.error}
          onChange={onChange}
        />
      </LanguageProvider>
    );
    const { container } = render(ui(value));
    return { onChange, container, input: container.querySelector('input') as HTMLInputElement };
  }
  const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ');
  const line = (container: HTMLElement) =>
    flat(container.querySelector('.rv-field-value-note')?.textContent);

  it.each([
    ['Date', '2026-11-12', US, 'en', 'November 12, 2026'],
    ['Date', '2026-11-12', DE, 'en', '12 November 2026'],
    ['Date', '2026-11-12', US, 'tr', '12 Kasım 2026'],
    ['Datetime', '2026-11-12 14:30:00.000000', US, 'en', 'November 12, 2026 at 2:30 PM'],
    ['Datetime', '2026-11-12 14:30:00', DE, 'en', '12 November 2026 at 14:30'],
    ['Datetime', '2026-11-12 14:30:00', US, 'tr', '12 Kasım 2026 ÖS 2:30'],
    ['Time', '14:30:00', US, 'en', '2:30 PM'],
    ['Time', '9:05:07', US, 'en', '9:05:07 AM'],
    ['Time', '14:30:00', DE, 'en', '14:30'],
  ] as const)('%s %s', (type, value, formats, locale, shown) => {
    const { container, input } = showField(type, value, formats, locale);
    expect(line(container)).toBe(shown);
    expect(
      flat(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent),
    ).toBe(shown);
  });

  it('açıklama ve hata bağları kalır', () => {
    const { input } = showField('Date', '2026-11-12', US, 'en', {
      error: 'Too late.',
      description: 'Day of the invoice.',
    });
    const text = flat(
      input
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' | '),
    );
    expect(text).toBe('November 12, 2026 | Day of the invoice. | Too late.');
  });

  it('kaydedilen değer ISO kalır', () => {
    const { onChange, input } = showField('Date', '2026-11-12', US);
    expect(input).toHaveValue('2026-11-12');
    fireEvent.change(input, { target: { value: '2026-12-01' } });
    expect(onChange).toHaveBeenLastCalledWith('x', '2026-12-01');
  });

  it.each([
    ['ülke biçimi yoksa', 'Date', '2026-11-12', undefined],
    ['alan boşsa', 'Date', '', US],
    ['değer bozuksa', 'Date', '2026-02-31', US],
    ['yıl yazılırken', 'Date', '0002-11-12', US],
    ['tarih dışında', 'Data', '2026-11-12', US],
  ] as const)('%s satır çıkmaz', (_name, type, value, formats) => {
    const { container, input } = showField(type, value, formats);
    expect(container.querySelector('.rv-field-value-note')).toBeNull();
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it.each([
    [US, 1234567.891, '1,234,567.891'],
    [DE, 1234567.891, '1.234.567,891'],
    [undefined, 1234567.891, '1234567.891'],
    [US, '1234.5', '1234.5'],
  ] as const)('Read Only alanı: %j, %j', (formats, value, shown) => {
    showField('Read Only', value, formats);
    expect(screen.getByRole('textbox')).toHaveTextContent(shown);
  });
});
