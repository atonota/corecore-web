/**
 * Numbers, short dates, the clock and the first weekday follow the user's country.
 * Words stay in the UI language. The country rules come from `locale.formats` in the boot data.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import { useContext, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { sampleBootstrap } from '@/mocks/fixtures';
import { displayCell } from '@/views/collection/presentation';
import type { CollectionField } from '@/views/collection/types';

import { AppProviders } from '../AppProviders';
import { loadUserLocale } from '../view-data';

import {
  createFormatter,
  localeBundle,
  translate,
  useApplyLocale,
  useFormat,
  useMessage,
  useSetFormatting,
} from './index';
import { countryRules, readCountryFormats } from './country-formats';
import { shortDate, shortDateTime } from './short-date';

// Rows of the server's `config/country_formats.json`, as `session_locale` sends them. CH is not in scope there.
const wire = (over: Record<string, unknown>) => ({
  locale: 'en-GB',
  date_format: 'dd/mm/yyyy',
  time_format: 'HH:mm',
  hour_cycle: 'h23',
  number_format: '#,###.##',
  currency: 'GBP',
  first_day_of_the_week: 'Monday',
  paper_size: 'A4',
  ...over,
});
const US = wire({
  locale: 'en-US',
  date_format: 'mm/dd/yyyy',
  hour_cycle: 'h12',
  currency: 'USD',
  first_day_of_the_week: 'Sunday',
  paper_size: 'Letter',
});
const DE = wire({
  locale: 'de-DE',
  date_format: 'dd.mm.yyyy',
  number_format: '#.###,##',
  currency: 'EUR',
});
const BR = wire({
  locale: 'pt-BR',
  number_format: '#.###,##',
  currency: 'BRL',
  first_day_of_the_week: 'Sunday',
});
const IN = wire({
  locale: 'en-IN',
  hour_cycle: 'h12',
  number_format: '#,##,###.##',
  currency: 'INR',
  first_day_of_the_week: 'Sunday',
});
const JP = wire({
  locale: 'ja-JP',
  date_format: 'yyyy-mm-dd',
  currency: 'JPY',
  first_day_of_the_week: 'Sunday',
});
const SA = wire({
  locale: 'ar-SA',
  hour_cycle: 'h12',
  currency: 'SAR',
  first_day_of_the_week: 'Sunday',
});
const KR = wire({
  locale: 'ko-KR',
  date_format: 'yyyy-mm-dd',
  hour_cycle: 'h12',
  currency: 'KRW',
  first_day_of_the_week: 'Sunday',
});
const CH = wire({ locale: 'de-CH', date_format: 'dd.mm.yyyy', number_format: "#'###.##" });
const FR = wire({ locale: 'fr-FR', number_format: '# ###,##' });
const NORTH_CYPRUS = wire({
  locale: 'tr-CY',
  date_format: 'dd.mm.yyyy',
  hour_cycle: 'h12',
  number_format: '#.###,##',
  currency: 'TRY',
});

const read = (raw: unknown, region?: string) => readCountryFormats(raw, region);
const rules = (raw: unknown) => countryRules(read(raw));
const make = (language: 'en' | 'tr', raw: unknown) =>
  createFormatter({ language, timeZone: 'UTC', currency: 'EUR', country: rules(raw) });

const DAY = '2026-12-27';
const AFTERNOON = new Date('2026-12-27T14:30:00Z');
const NIGHT = new Date('2026-12-27T00:05:00Z');
const status = (name: string) => screen.getByRole('status', { name });
/** Collapses the no-break spaces. */
const flat = (text: string) => text.replace(/\s+/g, ' ');

describe('readCountryFormats', () => {
  it('panelin kullandığı alanları okur; para birimi ve dil etiketi alınmaz', () => {
    expect(read(US)).toEqual({
      date_format: 'mm/dd/yyyy',
      hour_cycle: 'h12',
      number_format: '#,###.##',
      first_day_of_the_week: 'Sunday',
      paper_size: 'Letter',
    });
  });

  it('bozuk değer tek başına düşer, diğerleri kalır', () => {
    const { locale: _tag, ...untagged } = DE;
    expect(read({ ...untagged, date_format: 'yyyy/dd/mm', hour_cycle: 24 })).toEqual({
      number_format: '#.###,##',
      first_day_of_the_week: 'Monday',
      paper_size: 'A4',
    });
    expect(read({ ...untagged, number_format: 'constructor' })?.number_format).toBeUndefined();
  });

  it('formats içinde locale yoksa eksik parça region alanından tamamlanır', () => {
    const own = { date_format: 'yyyy-mm-dd', paper_size: 'bozuk' };
    for (const formats of [own, { ...own, locale: 'bozuk etiket' }])
      expect(read(formats, 'US')).toEqual({
        date_format: 'yyyy-mm-dd',
        hour_cycle: 'h12',
        number_format: '#,###.##',
        first_day_of_the_week: 'Sunday',
        paper_size: 'Letter',
      });
    // With a tag of its own, the region adds nothing.
    expect(read({ locale: 'de-DE' }, 'US')?.number_format).toBe('#.###,##');
    // A private region has no data.
    expect(read({ hour_cycle: 'h12' }, 'QN')).toEqual({ hour_cycle: 'h12' });
  });

  it('saat döngüsü gelmezse 12 saatlik düzen ülke etiketinden okunur', () => {
    const { hour_cycle: _us, ...usWire } = US;
    const { hour_cycle: _de, ...deWire } = DE;
    // Turkish texts with a user in the USA, and English texts with a user in Germany.
    expect(flat(make('tr', usWire).time(AFTERNOON))).toBe('ÖS 2:30');
    expect(make('en', deWire).time(AFTERNOON)).toBe('14:30');
  });

  it('eksik ya da bozuk parça aynı alandaki ülke etiketinden gelir', () => {
    expect(read({ ...US, date_format: 'x', locale: 'es-AR' })).toMatchObject({
      date_format: 'dd/mm/yyyy',
      number_format: '#,###.##',
    });
    expect(read({ locale: 'bozuk etiket', hour_cycle: 'h12' })).toEqual({ hour_cycle: 'h12' });
  });

  it.each([
    ['ko-KR', 'yyyy-mm-dd', 'h12', '#,###.##', 'Sunday', 'A4'],
    ['es-AR', 'dd/mm/yyyy', 'h12', '#.###,##', 'Monday', 'A4'],
    ['de-CH', 'dd.mm.yyyy', 'h23', "#'###.##", 'Monday', 'A4'],
    ['fr-FR', 'dd/mm/yyyy', 'h23', '# ###,##', 'Monday', 'A4'],
    ['en-IN', 'dd/mm/yyyy', 'h12', '#,##,###.##', 'Sunday', 'A4'],
    ['ar-SA', 'dd/mm/yyyy', 'h12', '#,###.##', 'Sunday', 'A4'],
    ['ar-EG', 'dd/mm/yyyy', 'h12', '#,###.##', 'Saturday', 'A4'],
    ['es-MX', 'dd/mm/yyyy', 'h12', '#,###.##', 'Sunday', 'Letter'],
    ['tr-CY', 'dd.mm.yyyy', 'h12', '#.###,##', 'Monday', 'A4'],
  ])(
    'yalnız etiket gelirse biçim tarayıcıdan okunur: %s',
    (tag, date, clock, number, day, paper) => {
      expect(read({ locale: tag })).toEqual({
        date_format: date,
        hour_cycle: clock,
        number_format: number,
        first_day_of_the_week: day,
        paper_size: paper,
      });
    },
  );

  it('formats, region alanından önce gelir', () => {
    // The region is that of the language tag: `en-GB` for a user who lives in Germany.
    expect(read(DE, 'GB')?.date_format).toBe('dd.mm.yyyy');
  });

  it.each([
    ['US', 'mm/dd/yyyy', '#,###.##', 'Sunday', 'Letter'],
    ['GB', 'dd/mm/yyyy', '#,###.##', 'Monday', 'A4'],
    ['TR', 'dd.mm.yyyy', '#.###,##', 'Monday', 'A4'],
    ['BR', 'dd/mm/yyyy', '#.###,##', 'Sunday', 'A4'],
    ['JP', 'yyyy-mm-dd', '#,###.##', 'Sunday', 'A4'],
    ['CY', 'dd/mm/yyyy', '#.###,##', 'Monday', 'A4'],
  ])('formats yoksa region karar verir: %s', (region, date, number, day, paper) => {
    for (const formats of [undefined, 'x', {}, { date_format: 'x' }])
      expect(read(formats, region)).toMatchObject({
        date_format: date,
        number_format: number,
        first_day_of_the_week: day,
        paper_size: paper,
      });
  });

  it.each(['', undefined, 'QN', 'ZZ', '001', 'bozuk'])(
    'formats yok, region %j: ülke biçimi yoktur, bugünkü davranış kalır',
    (region) => expect(read(undefined, region)).toBeUndefined(),
  );

  it.each([undefined, null, 'x', 5, [], {}, { date_format: 'x' }])(
    'alan %j ise sonuç yoktur',
    (raw) => expect(read(raw)).toBeUndefined(),
  );
});

describe('createFormatter: ülke biçimi, dilin sözcükleri', () => {
  it.each([
    // language, country, short date, number, afternoon, just after midnight
    ['en', 'US', US, '12/27/2026', '1,234.5', '2:30 PM', '12:05 AM'],
    ['en', 'DE', DE, '27.12.2026', '1.234,5', '14:30', '00:05'],
    ['tr', 'US', US, '12/27/2026', '1,234.5', 'ÖS 2:30', 'ÖÖ 12:05'],
    ['tr', 'KKTC', NORTH_CYPRUS, '27.12.2026', '1.234,5', 'ÖS 2:30', 'ÖÖ 12:05'],
    ['en', 'BR', BR, '27/12/2026', '1.234,5', '14:30', '00:05'],
    ['en', 'IN', IN, '27/12/2026', '1,234.5', '2:30 pm', '12:05 am'],
    ['en', 'JP', JP, '2026-12-27', '1,234.5', '14:30', '00:05'],
    ['en', 'SA', SA, '27/12/2026', '1,234.5', '2:30 pm', '12:05 am'],
    ['en', 'KR', KR, '2026-12-27', '1,234.5', '2:30 pm', '12:05 am'],
    ['en', 'CH', CH, '27.12.2026', '1’234.5', '14:30', '00:05'],
    ['en', 'FR', FR, '27/12/2026', '1 234,5', '14:30', '00:05'],
  ] as const)('%s arayüz, ülke %s', (language, _country, raw, date, number, pm, am) => {
    const format = make(language, raw);
    expect(shortDate(format, DAY)).toBe(date);
    expect(flat(format.number(1234.5))).toBe(number);
    expect(flat(format.time(AFTERNOON))).toBe(pm);
    expect(flat(format.time(NIGHT))).toBe(am);
    expect(flat(shortDateTime(format, '2026-12-27 14:30:00'))).toBe(`${date} ${pm}`);
  });

  it('Türkçe arayüz ve ABD: ay ve gün adları Türkçe kalır', () => {
    const format = make('tr', US);
    expect(format.date(DAY)).toBe('27 Aralık 2026 Pazar');
    expect(flat(format.dateTime(AFTERNOON))).toContain('27 Aralık 2026 Pazar');
    expect(flat(format.dateTime(AFTERNOON))).toContain('ÖS 2:30');
  });

  // The record form writes `fieldText`. The administration screens write `date` and `documentDateTime`.
  it.each([
    ['en', US, 'Thursday, November 12, 2026', 'November 12, 2026', /2:30 PM$/],
    ['en', DE, 'Thursday, 12 November 2026', '12 November 2026', /14:30$/],
    ['en', IN, 'Thursday, 12 November 2026', '12 November 2026', /2:30 pm$/],
    ['tr', US, '12 Kasım 2026 Perşembe', '12 Kasım 2026', /ÖS 2:30$/],
  ] as const)(
    'uzun tarih %s: formdaki sıra ve saat yazımıyla aynıdır',
    (language, raw, long, day, time) => {
      const format = make(language, raw);
      const plain = (text: string) => flat(text).replace(',', '');
      expect(plain(format.date('2026-11-12'))).toBe(plain(long));
      expect(format.country?.fieldText(format.intl, '2026-11-12')).toBe(day);
      const stamp = '2026-11-12 14:30:00';
      expect(plain(format.documentDateTime(stamp))).toContain(plain(long));
      expect(flat(format.documentDateTime(stamp))).toMatch(time);
      expect(flat(format.country?.fieldText(format.intl, stamp) ?? '')).toMatch(time);
    },
  );

  it('Hindistan basamakları 3 ve sonra 2 hane gruplar', () => {
    const format = make('en', IN);
    expect(format.number(1234567.5)).toBe('12,34,567.5');
    expect(format.number(-123456789)).toBe('-12,34,56,789');
    expect(format.number(999)).toBe('999');
    expect(format.currency(1234567.5, 'INR')).toBe('₹12,34,567.50');
  });

  it('para birimi işlemin kendi birimidir, ülkenin birimi değildir', () => {
    const format = make('en', BR);
    expect(format.currency(1234.5)).toBe('€1.234,50');
    expect(format.currency(1234.5, 'USD')).toBe('US$1.234,50');
    expect(format.currencyCode).toBe('EUR');
  });

  it('sayı seçenekleri korunur: işaret, yüzde, gruplama kapalı', () => {
    const format = make('en', DE);
    expect(format.number(3.2, { signDisplay: 'exceptZero' })).toBe('+3,2');
    expect(format.number(0.125, { style: 'percent', maximumFractionDigits: 1 })).toBe('12,5%');
    expect(format.number(12345.5, { useGrouping: false })).toBe('12345,5');
    expect(flat(format.distance(1234.5))).toBe('1.234,5 km');
  });

  it('sunucu tutarı yuvarlanmaz; açık pazar yereli eskisi gibi çalışır', () => {
    const format = make('en', DE);
    expect(format.money(1234.567, 'EUR')).toBe('€1.234,567');
    const plain = createFormatter({ language: 'en' });
    for (const locale of ['de-CH', 'en-US', 'ja-JP'])
      expect(format.money(1234.5, 'CHF', locale)).toBe(plain.money(1234.5, 'CHF', locale));
  });

  it('kısa gün ve saat kullanıcının saat dilimindedir', () => {
    const format = createFormatter({
      language: 'en',
      timeZone: 'America/New_York',
      country: rules(US),
    });
    expect(flat(shortDateTime(format, '2026-12-27T02:30:00Z'))).toBe('12/26/2026 9:30 PM');
    // A value without an offset is already in the user's zone.
    expect(flat(shortDateTime(format, '2026-12-27 02:30:00.000000'))).toBe('12/27/2026 2:30 AM');
    expect(shortDateTime(format, 'bozuk')).toBe('bozuk');
    expect(shortDate(format, '2026-02-31')).toBe('2026-02-31');
  });

  it('alan yoksa ya da bozuksa bugünkü biçim aynen kalır', () => {
    const plain = createFormatter({ language: 'en', timeZone: 'UTC', currency: 'EUR' });
    for (const raw of [undefined, 'x', { number_format: '#' }]) {
      const format = make('en', raw);
      expect(format.number(1234567.891)).toBe('1,234,567.891');
      expect(format.time(AFTERNOON)).toBe('14:30');
      expect(shortDate(format, DAY)).toBe(plain.date(DAY));
      expect(shortDateTime(format, '2026-12-27 14:30:00')).toBe('2026-12-27 14:30:00');
      expect(format.dateTime(AFTERNOON)).toBe(plain.dateTime(AFTERNOON));
      expect(format.currency(1234.5)).toBe('€1,234.50');
    }
  });
});

describe('liste hücresi', () => {
  const field = (fieldtype: string, component: string): CollectionField => ({
    sensitivity: 'standard',
    fieldname: 'x',
    fieldtype,
    label: 'X',
    component,
    choices: [],
    filterable: false,
  });
  const text = (key: Parameters<typeof translate>[1], values?: Parameters<typeof translate>[2]) =>
    translate('en', key, values);

  it('gün, gün ve saat ve sayı ülkenin biçimindedir', () => {
    const format = make('en', US);
    expect(displayCell({ name: 'a', x: DAY }, field('Date', 'date'), format, text)).toBe(
      '12/27/2026',
    );
    const stamp = displayCell(
      { name: 'a', x: '2026-12-27 14:30:00.000000' },
      field('Datetime', 'datetime'),
      format,
      text,
    );
    expect(flat(stamp)).toBe('12/27/2026 2:30 PM');
    expect(
      displayCell({ name: 'a', x: 1234.5 }, field('Currency', 'number'), make('en', DE), text),
    ).toBe('1.234,5');
  });

  // The backend names the date component `date-picker` (platform_core/shell/catalog.py).
  it('sunucunun gönderdiği tarih bileşeni de ülkenin biçimindedir', () => {
    const cell = (country: typeof US | undefined, value: string) =>
      displayCell({ name: 'a', x: value }, field('Date', 'date-picker'), make('en', country), text);
    expect(cell(US, DAY)).toBe('12/27/2026');
    expect(cell(DE, DAY)).toBe('27.12.2026');
    expect(cell(US, '2026-13-45')).toBe(text('collection.cell.invalidDate'));
    expect(cell(undefined, DAY)).toBe(DAY);
    // The Turkish sentence form adds a word to a long date, not to a short one.
    expect(
      displayCell(
        { name: 'a', x: DAY },
        field('Date', 'date-picker'),
        make('tr', DE),
        (key, values) => translate('tr', key, values),
      ),
    ).toBe('27.12.2026');
  });

  it.each([
    [US, '2:30 PM', '1,234,567'],
    [DE, '14:30', '1.234.567'],
    [undefined, '14:30:00', '1234567'],
  ] as const)('saat ve süre sütunu ülkenin biçimindedir', (raw, time, seconds) => {
    const cell = (type: string, component: string, x: string | number) =>
      flat(displayCell({ name: 'a', x }, field(type, component), make('en', raw), text));
    expect(cell('Time', 'time-picker', '14:30:00')).toBe(time);
    expect(cell('Duration', 'duration', 1234567)).toBe(seconds);
    expect(cell('Time', 'time-picker', 'bozuk')).toBe('bozuk');
  });

  it('eski sunucuda hücreler bugünkü gibidir', () => {
    const format = make('en', undefined);
    expect(displayCell({ name: 'a', x: DAY }, field('Date', 'date'), format, text)).toBe(
      'Sunday, 27 December 2026',
    );
    expect(
      displayCell(
        { name: 'a', x: '2026-12-27 14:30:00' },
        field('Datetime', 'datetime'),
        format,
        text,
      ),
    ).toBe('2026-12-27 14:30:00');
  });
});

describe('sağlayıcılar', () => {
  afterEach(() => {
    dayjs.locale('en');
  });

  function Probe() {
    const format = useFormat();
    const m = useMessage();
    const applyLocale = useApplyLocale();
    const setFormatting = useSetFormatting();
    const [draft, setDraft] = useState('');
    const picker = useContext(ConfigProvider.ConfigContext).locale?.DatePicker;
    return (
      <>
        <output aria-label="Sayı">{format.number(1234567.5)}</output>
        <output aria-label="Gün">{format.date(DAY)}</output>
        <output aria-label="İleti">{m('genui.table.rowCount', { count: 12345 })}</output>
        <input aria-label="Taslak" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <output aria-label="Takvim">
          {[
            picker?.lang.fieldDateFormat,
            picker?.lang.fieldTimeFormat,
            picker?.lang.fieldDateTimeFormat,
            picker?.lang.locale,
            // `weekStart` of the global Day.js locale: 0 is Sunday, 1 is Monday.
            dayjs.Ls[dayjs.locale()]?.weekStart,
            dayjs(DAY).format('dddd'),
          ].join(' | ')}
        </output>
        <button type="button" onClick={() => applyLocale('tr-TR')}>
          Türkçe
        </button>
        <button type="button" onClick={() => setFormatting({ country: rules(US) })}>
          ABD
        </button>
      </>
    );
  }
  const show = (raw: unknown, language = 'en') =>
    render(
      <AppProviders
        engines={false}
        initialLanguage={language}
        initialFormatting={{ country: rules(raw) }}
      >
        <Probe />
      </AppProviders>,
    );

  it('dil değişince sayı biçimi, taslak ve odak aynı kalır; sözcükler değişir', async () => {
    show(IN);
    const draft = screen.getByRole('textbox', { name: 'Taslak' });
    fireEvent.change(draft, { target: { value: 'yarım' } });
    draft.focus();
    expect(status('Sayı')).toHaveTextContent('12,34,567.5');
    expect(status('Gün')).toHaveTextContent('Sunday, 27 December 2026');
    expect(status('İleti')).toHaveTextContent('12,345');
    fireEvent.click(screen.getByRole('button', { name: 'Türkçe' }));
    await waitFor(() => expect(status('Gün')).toHaveTextContent('27 Aralık 2026 Pazar'));
    expect(status('Sayı')).toHaveTextContent('12,34,567.5');
    expect(status('İleti')).toHaveTextContent('12,345');
    expect(screen.getByRole('textbox', { name: 'Taslak' })).toBe(draft);
    expect(draft).toHaveValue('yarım');
    expect(draft).toHaveFocus();
  });

  it('ileti içindeki sayı da ülkenin biçimindedir', () => {
    show(DE);
    expect(status('İleti')).toHaveTextContent('12.345');
  });

  // The calendar itself is checked in the browser: `e2e/country-formats.spec.ts`.
  it.each([
    ['en', US, 'MM/DD/YYYY | h:mm:ss A | MM/DD/YYYY h:mm:ss A | en-gb-sunday | 0 | Sunday'],
    ['en', DE, 'DD.MM.YYYY | HH:mm:ss | DD.MM.YYYY HH:mm:ss | en_GB | 1 | Sunday'],
    ['tr', US, 'MM/DD/YYYY | h:mm:ss A | MM/DD/YYYY h:mm:ss A | tr-sunday | 0 | Pazar'],
    ['tr', DE, 'DD.MM.YYYY | HH:mm:ss | DD.MM.YYYY HH:mm:ss | tr_TR | 1 | Pazar'],
    ['en', undefined, ' |  |  | en_GB | 1 | Sunday'],
  ] as const)('takvim ayarı: %s arayüz, %j', (language, raw, expected) => {
    show(raw, language);
    expect(status('Takvim').textContent).toBe(expected);
  });

  it('aynı ülke için aynı dil nesnesi döner; antd boşuna yeniden çizmez', () => {
    expect(localeBundle('en', rules(US))).toBe(localeBundle('en', rules(US)));
    expect(localeBundle('en').dayjs).toBe('en-gb');
  });

  it('Türkçe arayüzde de haftanın ilk günü ülkeden gelir', () => {
    expect(localeBundle('tr-TR', rules(US)).dayjs).toBe('tr-sunday');
    expect(localeBundle('en-GB', rules({ locale: 'ar-EG' })).dayjs).toBe('en-gb-saturday');
    expect(dayjs.Ls['en-gb-saturday']?.weekStart).toBe(6);
  });

  it('kâğıt boyutu ülkeden gelir; ülke yoksa yazdırma kuralı eklenmez', () => {
    const rules = () =>
      [...document.querySelectorAll('style')]
        .map((style) => style.textContent)
        .filter((css) => css?.startsWith('@page'));
    const { unmount } = show(US);
    expect(rules()).toEqual(['@page { size: Letter; }']);
    unmount();
    expect(rules()).toEqual([]);
    show(undefined);
    expect(rules()).toEqual([]);
  });

  it('açılış verisi geç gelirse biçim yerinde değişir', () => {
    show(undefined);
    const draft = screen.getByRole('textbox', { name: 'Taslak' });
    fireEvent.change(draft, { target: { value: 'yarım' } });
    act(() => fireEvent.click(screen.getByRole('button', { name: 'ABD' })));
    expect(status('Takvim')).toHaveTextContent('en-gb-sunday | 0');
    expect(screen.getByRole('textbox', { name: 'Taslak' })).toBe(draft);
    expect(draft).toHaveValue('yarım');
  });
});

describe('loadUserLocale', () => {
  it('formats alanını taşır; işlem para birimi değişmez', async () => {
    const getBootstrap = vi.fn().mockResolvedValue({ ...sampleBootstrap, locale: { formats: BR } });
    const locale = await loadUserLocale({ getBootstrap }, sampleBootstrap.user.name);
    expect(locale?.country?.formats.number_format).toBe('#.###,##');
    expect(locale?.currency).toBe('TRY');
  });

  it('eski sunucuda formats yoktur', async () => {
    const getBootstrap = vi.fn().mockResolvedValue(sampleBootstrap);
    const locale = await loadUserLocale({ getBootstrap }, sampleBootstrap.user.name);
    expect(locale).not.toHaveProperty('country');
  });
});
