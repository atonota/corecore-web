/**
 * Formats of the user's country: short date, clock, number, first weekday and paper size.
 * They never follow the UI language, and no language file is loaded for them.
 * Order: the server's `locale.formats`, then `locale.region`, then nothing (the UI language decides).
 * `region` is the region of the language tag, not the user's country. So `formats` comes first.
 */
// Only the type: the caller gives Day.js. A real import would put it in its own file on the first page.
import type dayjsModule from 'dayjs';

import {
  NUMBER_FORMATS,
  decimalMark,
  parseTypedNumber,
  writeCountryNumber,
} from './country-number';
import { weekDayNumber, type FormatPreferences } from './preferences';
import type { LocaleBundle } from './locale-map';

type Dayjs = typeof dayjsModule;

const VALUES = {
  date_format: ['dd.mm.yyyy', 'dd/mm/yyyy', 'dd-mm-yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd'],
  hour_cycle: ['h12', 'h23'],
  number_format: NUMBER_FORMATS,
  first_day_of_the_week: ['Monday', 'Sunday', 'Saturday'],
  paper_size: ['A4', 'Letter'],
} as const;

/**
 * The server also sends a display currency. The panel does not read it:
 * it must not replace the transaction currency.
 */
export type CountryFormats = { [K in keyof typeof VALUES]?: (typeof VALUES)[K][number] };

/** Regions that print on Letter paper (CLDR). `Intl` does not carry this. */
const LETTER = 'BZ CA CL CO CR GT MX NI PA PH PR SV US VE';

/** Keeps the known values. A wrong value is dropped alone. */
function pick(raw: Record<string, unknown>): CountryFormats {
  return Object.fromEntries(
    Object.entries(VALUES).flatMap(([key, list]) =>
      (list as readonly unknown[]).includes(raw[key]) ? [[key, raw[key]]] : [],
    ),
  );
}

type WeekLocale = Intl.Locale & {
  getWeekInfo?: () => { firstDay: number };
  weekInfo?: { firstDay: number };
};

/** Asks the browser for the formats of a tag. Examples: `ko-KR`, `es-AR`, `und-BR`. */
function formatsOfTag(tag: string): CountryFormats {
  let locale: WeekLocale;
  try {
    locale = new Intl.Locale(tag).maximize();
  } catch {
    return {};
  }
  const { language, region } = locale;
  // Without the script: the browser reads `en-Latn-GB` as American English.
  const intl = region ? `${language}-${region}` : language;
  const date = new Intl.DateTimeFormat(intl, {
    calendar: 'gregory',
    numberingSystem: 'latn',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const parts = date.formatToParts(0);
  const first = parts.find(({ type }) => /year|month|day/.test(type))?.type;
  const mark = /[./-]/.exec(parts.find(({ type }) => type === 'literal')?.value ?? '')?.[0] ?? '/';
  // Every known format writes this number in its own way.
  const sample = 1234567.5;
  const plain = (text: string) => text.replace(/\s/g, ' ').replace(/'/g, '\u2019');
  const latin = { numberingSystem: 'latn' };
  const number = plain(new Intl.NumberFormat(intl, latin).format(sample));
  const week = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
  return pick({
    date_format:
      first === 'year' ? 'yyyy-mm-dd' : first === 'month' ? 'mm/dd/yyyy' : `dd${mark}mm${mark}yyyy`,
    hour_cycle: date.resolvedOptions().hour12 ? 'h12' : 'h23',
    number_format: NUMBER_FORMATS.find(
      (code) => plain(writeCountryNumber(intl, sample, latin, code)) === number,
    ),
    first_day_of_the_week: week && { 1: 'Monday', 6: 'Saturday', 7: 'Sunday' }[week],
    paper_size: region && LETTER.includes(region) ? 'Letter' : 'A4',
  });
}

/** `true` for a real country code. A private code such as `QN` has no data in the browser. */
const isCountry = (region: string) =>
  /^[A-Z]{2}$/.test(region) &&
  region !== 'ZZ' &&
  !!new Intl.DisplayNames(undefined, { type: 'region', fallback: 'none' }).of(region);

/**
 * Reads `locale.formats`. A missing or wrong part comes from the tag in the same field.
 * Without a usable tag it comes from `region`.
 */
export function readCountryFormats(raw: unknown, region = ''): CountryFormats | undefined {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const { locale } = value;
  let rest = typeof locale === 'string' ? formatsOfTag(locale) : {};
  if (Object.keys(rest).length === 0 && isCountry(region)) rest = formatsOfTag(`und-${region}`);
  const out = { ...rest, ...pick(value) };
  return Object.keys(out).length > 0 ? out : undefined;
}

/** What the panel does with the formats of one country. */
export interface CountryRules {
  formats: CountryFormats;
  /** Undefined without a number format. Then the UI language decides. */
  writeNumber?: (intl: string, value: number, options?: Intl.NumberFormatOptions) => string;
  /** Mark of the number format. Example: `,` in Germany. */
  decimalMark?: ',' | '.';
  /** Reads typed text with the marks of the number format. See `parseTypedNumber`. */
  readNumber?: (text: string, grouping?: boolean) => string;
  /** `Intl` options of the 12-hour or 24-hour clock. Empty without an hour cycle. */
  clock: Intl.DateTimeFormatOptions;
  /** Writes a valid ISO day. Undefined without a date format. Example: "12/27/2026" in the US. */
  shortDate?: (isoDay: string) => string;
  /** `Intl` tag for dates in words: month first where the country writes it so. The language stays. */
  dateTag: (intl: string) => string;
  /**
   * Writes the value of a date or time field in words. Examples: "November 12, 2026" and "12 November 2026".
   * The words are in the language `intl`. Empty for a missing, unfinished or wrong value.
   */
  fieldText: (intl: string, value: unknown) => string;
  /** Puts the first weekday, short date and clock into the calendars of a language. Words do not change. */
  bundle: (base: LocaleBundle, dayjs: Dayjs) => LocaleBundle;
  /** Sets the paper size of a printed page. The result removes the rule. */
  applyPaperSize: () => (() => void) | undefined;
}

function calendarBundle(
  base: LocaleBundle,
  formats: CountryFormats,
  dayjs: Dayjs,
  preferences: FormatPreferences,
): LocaleBundle {
  const { date_format: date, hour_cycle: hours, first_day_of_the_week: firstDay } = formats;
  const picker = base.antd.DatePicker;
  if (!picker) return base;
  let name = base.dayjs;
  // A first day other than the Day.js locale's own needs its own Day.js locale. `en` and `en-ca` start on Sunday.
  const first = preferences.firstDay;
  const usual = (dayjs.Ls[base.dayjs] as { weekStart?: number } | undefined)?.weekStart ?? 0;
  const weekStart = first
    ? weekDayNumber(first) % 7
    : firstDay
      ? { Sunday: 0, Monday: 1, Saturday: 6 }[firstDay]
      : usual;
  const ownWeek = weekStart !== usual;
  if (ownWeek) {
    name += `-${first ?? firstDay?.toLowerCase()}`;
    const week = { ...dayjs.Ls[base.dayjs], name, weekStart, yearStart: 1 };
    dayjs.locale(week as Parameters<Dayjs['locale']>[0], undefined, true);
  }
  const day = date?.toUpperCase();
  const cycle = preferences.hourCycle ?? hours;
  const time = cycle === 'h12' || cycle === 'h11' ? 'h:mm:ss A' : 'HH:mm:ss';
  const lang = {
    ...picker.lang,
    // The calendar reads the first weekday from this Day.js locale.
    ...(ownWeek && { locale: name }),
    ...(day && { fieldDateFormat: day }),
    ...(cycle && { fieldTimeFormat: time }),
    ...(day && cycle && { fieldDateTimeFormat: `${day} ${time}` }),
  };
  const DatePicker = { ...picker, lang };
  const own = { DatePicker, Calendar: DatePicker };
  return { ...base, antd: { ...base.antd, ...own }, x: { ...base.x, ...own }, dayjs: name };
}

/** Value of a Frappe date, datetime or time field: `2026-11-12`, `2026-11-12 14:30:00.000000`, `9:05:00`. */
const FIELD_VALUE =
  /^(?=.)(\d{4}-\d{2}-\d{2})?(?:(?:^|[ T])(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

function createRules(formats: CountryFormats, preferences: FormatPreferences = {}): CountryRules {
  const {
    date_format: date,
    hour_cycle: defaultCycle,
    number_format: number,
    paper_size: paper,
  } = formats;
  const hourCycle = preferences.hourCycle ?? defaultCycle;
  // A 12-hour clock has no leading zero: "2:30 pm".
  const clock: Intl.DateTimeFormatOptions = {
    ...(hourCycle && { hourCycle }),
    ...((hourCycle === 'h12' || hourCycle === 'h11') && { hour: 'numeric' }),
  };
  // The same language gives the same object, so antd does not render again.
  const bundles = new Map<LocaleBundle, LocaleBundle>();
  const dateTag = (intl: string) =>
    date === 'mm/dd/yyyy' ? `${new Intl.Locale(intl).language}-US` : intl;
  return {
    formats,
    clock,
    dateTag,
    ...(number && {
      decimalMark: decimalMark(number),
      readNumber: (text, grouping) => parseTypedNumber(text, number, grouping),
      writeNumber: (intl, value, options) => writeCountryNumber(intl, value, options, number),
    }),
    ...(date && {
      // The digits come from the ISO day, so they are Latin and Gregorian in every browser.
      shortDate: (isoDay) => {
        const [year = '', month = '', day = ''] = isoDay.slice(0, 10).split('-');
        return date.replace('yyyy', year).replace('mm', month).replace('dd', day);
      },
    }),
    fieldText: (intl, value) => {
      const match = FIELD_VALUE.exec(typeof value === 'string' ? value : '');
      if (!match) return '';
      const [, day, hours, minutes, seconds] = match;
      const iso = day ?? '2000-01-01';
      const time = hours ? `${hours.padStart(2, '0')}:${minutes}:${seconds ?? '00'}` : '00:00:00';
      const instant = new Date(`${iso}T${time}Z`);
      // The browser turns 31 February into March. A year below 1583 is a year still being typed.
      if (Number.isNaN(instant.getTime()) || !instant.toISOString().startsWith(iso) || iso < '1583')
        return '';
      return new Intl.DateTimeFormat(dateTag(intl), {
        calendar: preferences.calendar ?? 'gregory',
        numberingSystem: preferences.numberingSystem ?? 'latn',
        timeZone: 'UTC',
        ...(day && { day: 'numeric', month: 'long', year: 'numeric' }),
        ...(hours && {
          hour: '2-digit',
          minute: '2-digit',
          ...(seconds && seconds !== '00' && { second: '2-digit' }),
          ...clock,
        }),
      }).format(instant);
    },
    bundle: (base, dayjs) => {
      const done = bundles.get(base) ?? calendarBundle(base, formats, dayjs, preferences);
      bundles.set(base, done);
      return done;
    },
    applyPaperSize: () => {
      if (!paper) return undefined;
      const style = document.createElement('style');
      style.textContent = `@page { size: ${paper}; }`;
      document.head.append(style);
      return () => style.remove();
    },
  };
}

const known = new Map<string, CountryRules>();

/** Rules for the formats. Equal formats give the same object, so the screen does not render again. */
export function countryRules(formats: CountryFormats | undefined): CountryRules | undefined {
  if (!formats) return undefined;
  const key = JSON.stringify(formats);
  const rules = known.get(key) ?? createRules(formats);
  known.set(key, rules);
  return rules;
}

/**
 * Only the first weekday and the paper size (CW-P6). The first weekday comes from `region`, else from the tag.
 * The paper size comes only from `region`. Example: region `US` gives Sunday and `Letter`.
 * Without a region, `en-US` gives Sunday and `de-CH` Monday; the browser keeps its paper size.
 */
export function regionCalendar(region: string | null | undefined, tag: string): CountryRules {
  const code = (region ?? '').trim().toUpperCase();
  const country = isCountry(code);
  const { first_day_of_the_week, paper_size } = formatsOfTag(country ? `und-${code}` : tag);
  const formats = pick({ first_day_of_the_week, ...(country && { paper_size }) });
  // The same formats give the same object, so the screen does not render again.
  return countryRules(formats) ?? createRules(formats);
}

/** Country rules from the `formats` and `region` fields of the boot data. */
export function readCountry(
  formats: unknown,
  region?: string,
  preferences?: FormatPreferences,
): CountryRules | undefined {
  const rules = readCountryFormats(formats, region);
  // Keep personal overrides out of the shared country cache.
  return preferences && Object.keys(preferences).length
    ? createRules(rules ?? {}, preferences)
    : countryRules(rules);
}
