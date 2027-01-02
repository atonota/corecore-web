/**
 * Date, time, number, currency and list formats (IC-13).
 * Words come from the UI language. Separators and the clock come from the user's country.
 * The country formats, the time zone and the currency come from the boot data.
 * Components do not build `Intl` objects with a hard-coded locale; they use the `useFormat()` hook.
 */
import type { CountryRules } from './country-formats';
import {
  resolveCountryCode,
  resolvePersonNameOrder,
  type PersonNameOrder,
  type ServerNameOrder,
} from './person-name';
import type { PhoneDisplayStyle } from './phone';
import { FALLBACK_LOCALE, type AppLanguage, type LocaleTag } from './language';
import { localeBundle } from './locale-map';
import {
  distanceUnit,
  type DistanceUnit,
  type MeasurementSystem,
  type TrendColors,
} from './market';
import { writeNumber } from './number-format';
import { weekDayNumber, type FormatPreferences } from './preferences';

export {
  formatPersonName,
  resolveCountryCode,
  resolvePersonNameOrder,
  type PersonNameOrder,
  type PersonNameParts,
  type ServerNameOrder,
} from './person-name';
// Phone and e-mail code is imported from `./phone` and `./email` by the screens that use it,
// so pages that do not use it do not download it.
export type { PhoneDisplayStyle, PhoneFormatOptions, PhoneRegionRule } from './phone';

/** The boot data format fields that the UI uses. */
export interface SiteFormatting {
  /** Validated profile preferences, cleared with the session. */
  preferences?: FormatPreferences | undefined;
  /** The site's IANA time zone. Example: `Europe/Istanbul`. If absent, the browser's time zone is used. */
  time_zone?: string | null | undefined;
  /** The site's default currency. Example: `TRY`. If absent, the amount is written as a plain number. */
  currency?: string | null | undefined;
  /** The region subtag of the UI language in the `locale` field. Example: `GB`. Used for the distance unit fallback. */
  region?: string | null | undefined;
  /** ISO 3166-1 alpha-2 country of the user or company. Used for phone and person name rules, never derived from the UI language. */
  country_code?: string | null | undefined;
  /** The measurement system in the `locale` field. It takes precedence over the region. */
  measurement_system?: MeasurementSystem | null | undefined;
  /** Site number format pattern from bootstrap `formatting`. */
  number_format?: string | null | undefined;
  /** Site rounding method from bootstrap `formatting`. */
  rounding_method?: string | null | undefined;
  /** Person name field order from the server country rule (`given_first`, `family_first` or `auto`). */
  name_order?: ServerNameOrder | null | undefined;
  /** Phone display style from the server (`national`, `local` or `international`). */
  phone_format?: PhoneDisplayStyle | 'local' | null | undefined;
  /** Colours of a rise and a fall from the `locale` field (CC-P275). If absent, the screen keeps its good and bad colours. */
  trend_colors?: TrendColors | null | undefined;
  /** Formats of the user's country. If absent, formats follow the UI language. */
  country?: CountryRules | null | undefined;
}

export interface FormatSettings {
  language: AppLanguage;
  /** Full locale tag. If absent, the language's default locale is used. Example: `tr-TR`. */
  locale?: LocaleTag | undefined;
  timeZone?: string | null | undefined;
  currency?: string | null | undefined;
  region?: string | null | undefined;
  countryCode?: string | null | undefined;
  measurementSystem?: MeasurementSystem | null | undefined;
  nameOrder?: ServerNameOrder | null | undefined;
  /**
   * Display preferences from the language tag's `-u-` keywords (CW-P9). Example: `{ hourCycle: 'h12' }`.
   * They change only the shown text. Parsing and stored values stay the same.
   */
  preferences?: FormatPreferences | undefined;
  country?: CountryRules | null | undefined;
}

/** Kilometres in one mile. */
const KM_PER_MILE = 1.609344;

export interface Formatter {
  language: AppLanguage;
  /** `Intl` locale tag. */
  intl: string;
  /** The site's time zone. Undefined if the boot data has not arrived or the zone is not recognised. */
  timeZone: string | undefined;
  /** The site's currency. `null` if none is selected or it is not recognised. */
  currencyCode: string | null;
  /** Rules of the user's country. `short-date.ts` writes short dates with them. */
  country: CountryRules | null | undefined;
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** Calendar day. Example: `2026-11-27` -> "Friday, 27 November 2026". An unparseable value is returned as is. */
  date: (value: string) => string;
  /** Hour and minute, in the site's time zone. On a daylight saving night, a repeated hour also gets the time zone abbreviation. */
  time: (value: Date) => string;
  /** Day and time, in the site's time zone. On a daylight saving night, a repeated hour also gets the time zone abbreviation. */
  dateTime: (value: Date) => string;
  /**
   * Frappe datetime value. The value is read in the site's time zone. An unparseable value is returned as is.
   * The abbreviation is added only to a value that states its offset. Example: `2026-10-25T01:30:00+01:00` -> "01:30 BST".
   * A value without a time zone gets no abbreviation. The screen cannot know which instant that value is.
   */
  documentDateTime: (value: string) => string;
  /** The time of a Frappe datetime value. The abbreviation rule is the same as `documentDateTime`. An unparseable value yields no result. */
  documentTime: (value: string) => string | undefined;
  /** Parses a Frappe datetime value in the site's time zone. */
  parseDocumentDatetime: (value: string) => Date | undefined;
  /** Amount. If no currency is given, the site's currency is used. */
  currency: (value: number, code?: string | null) => string;
  /**
   * Amount the server has already rounded (CW-P29). The screen never rounds it again:
   * it keeps every digit the server sent, and at least the currency's own minor digits.
   * `locale` is the market's format tag, for example `de-CH`. Without it the UI locale is used.
   * Example: 1234.5 CHF in `de-CH` gives "CHF 1’234.50".
   */
  money: (value: number, code: string, locale?: string | null) => string;
  /** List. Example: "a, b and c". */
  list: (items: readonly string[]) => string;
  /** The unit for road distance. It comes from the measurement system and region, not from the language. */
  distanceUnit: DistanceUnit;
  /** Road distance. The value is in kilometres. Example: in region `GB`, 42.195 -> "26.2 mi". */
  distance: (kilometres: number) => string;
  /** Active ISO 3166-1 alpha-2 country of the user or company, never derived from the UI language. */
  countryCode: string | undefined;
  /** Person name field order from the server country rule (`given_first` or `family_first`). */
  nameOrder: PersonNameOrder;
  /** The display preferences in use. An empty object means the locale defaults. */
  preferences: FormatPreferences;
  /** First day of the week, Monday is 1 and Sunday is 7. It comes from `-u-fw-`, else from the locale. */
  firstDayOfWeek: number;
  /** Lower case according to the user's language. In Turkish `I` becomes dotless i (U+0131). */
  lower: (text: string) => string;
  /** Upper case according to the user's language. In Turkish `i` becomes dotted capital I (U+0130). */
  upper: (text: string) => string;
}

const DAY: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  weekday: 'long',
};
const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;
const ZONED_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const FRAPPE_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?$/;

/** Parses a calendar day as UTC midnight. An invalid day yields no result. */
function calendarDay(value: string): Date | undefined {
  const match = DATE_ONLY.exec(value);
  if (!match) return undefined;
  const [, y, mo, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
    ? date
    : undefined;
}

/** Returns the name if `Intl` recognises the time zone. Otherwise yields no result. Example: `Mars/Base`. */
function validTimeZone(timeZone: string | null | undefined): string | undefined {
  if (!timeZone) return undefined;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return timeZone;
  } catch {
    return undefined;
  }
}

/** Returns the code if `Intl` recognises the currency code. Otherwise returns `null`. Example: `XX`. */
function validCurrency(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    new Intl.NumberFormat(undefined, { style: 'currency', currency: code });
    return code;
  } catch {
    return null;
  }
}

/** A valid `Intl` locale tag, or `undefined`. Example: `de-CH` is valid, `de_CH!` is not. */
function validLocale(tag: string | null | undefined): string | undefined {
  if (!tag) return undefined;
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
}

/** Number of digits after the decimal point. Example: 1234.567 gives 3. */
function fractionDigits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const [mantissa = '', exponent = '0'] = String(Math.abs(value)).split('e');
  const decimals = (mantissa.split('.')[1] ?? '').length - Number(exponent);
  return Math.max(0, decimals);
}

/**
 * Formats a server amount without rounding it again (CW-P29).
 * An unknown currency code falls back to the plain number and the code. Example: "12.5 XX".
 * `country` replaces the marks of `locale` with those of the user's country.
 */
export function formatMoney(
  value: number,
  code: string,
  locale: string,
  country?: CountryRules | null,
): string {
  const tag = validLocale(locale) ?? FALLBACK_LOCALE;
  const currency = validCurrency(code);
  if (!currency) {
    const options = { maximumFractionDigits: Math.min(20, fractionDigits(value)) };
    return `${writeNumber(tag, value, options, country)} ${code}`;
  }
  const own = new Intl.NumberFormat(tag, { style: 'currency', currency }).resolvedOptions();
  const minimum = own.minimumFractionDigits ?? 0;
  const options: Intl.NumberFormatOptions = {
    style: 'currency',
    currency,
    minimumFractionDigits: minimum,
    maximumFractionDigits: Math.min(20, Math.max(minimum, fractionDigits(value))),
  };
  return writeNumber(tag, value, options, country);
}

/** Formatters that read the offset. Each time zone's formatter is built only once. */
const offsetFormats = new Map<string, Intl.DateTimeFormat>();

function offsetFormat(timeZone: string): Intl.DateTimeFormat {
  let format = offsetFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat(undefined, {
      timeZone,
      hourCycle: 'h23',
      numberingSystem: 'latn',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    offsetFormats.set(timeZone, format);
  }
  return format;
}

/** The time zone's offset at a given instant, in milliseconds. Example: +3 hours for Istanbul. */
function zoneOffset(instant: number, timeZone: string): number {
  const parts = offsetFormat(timeZone).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const wall = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/** Six hours in milliseconds. Every daylight saving shift is shorter than this. */
const SIX_HOURS = 6 * 60 * 60 * 1000;

/**
 * Tells whether the instant's wall-clock time happens twice in this time zone.
 * Example: in London, 01:30 on 25 October 2026 is first BST, then GMT.
 */
function isRepeatedWallTime(instant: number, timeZone: string): boolean {
  const offset = zoneOffset(instant, timeZone);
  const wall = instant + offset;
  const neighbours = [
    zoneOffset(instant - SIX_HOURS, timeZone),
    zoneOffset(instant + SIX_HOURS, timeZone),
  ];
  return neighbours.some(
    (other) => other !== offset && zoneOffset(wall - other, timeZone) === other,
  );
}

/**
 * Tells whether the value states an offset.
 * Example: `2026-10-25T01:30:00+01:00` or a value ending in `Z`.
 */
function hasZoneOffset(value: string): boolean {
  return ZONED_DATETIME.test(value.trim());
}

/**
 * Parses a Frappe datetime value in the site's time zone.
 * The Frappe value carries no time zone. Example: `2026-11-27 09:05:00` in Istanbul is 06:05 UTC.
 * If no time zone is given or it is not recognised, the value is read in the browser's time zone.
 */
export function parseDocumentDatetime(
  value: string,
  timeZone: string | null | undefined,
): Date | undefined {
  const text = value.trim();
  // A value with a written offset comes from the server as an exact instant. Example: `2026-11-27T06:05:00Z`.
  if (hasZoneOffset(text)) {
    const instant = Date.parse(text);
    return Number.isFinite(instant) ? new Date(instant) : undefined;
  }
  const match = FRAPPE_DATETIME.exec(text);
  if (!match) return undefined;
  const [y, mo, d, h, mi, s] = match.slice(1, 7).map((part) => Number(part ?? 0)) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const ms = Number((match[7] ?? '').padEnd(3, '0').slice(0, 3));
  const wall = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  const check = new Date(wall);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d ||
    check.getUTCHours() !== h ||
    check.getUTCMinutes() !== mi ||
    check.getUTCSeconds() !== s
  ) {
    return undefined;
  }
  const zone = validTimeZone(timeZone);
  if (!zone) return new Date(y, mo - 1, d, h, mi, s, ms);
  // The offset changes with daylight saving time. The offset of the first guess is checked a second time.
  // In a repeated hour the value can point to two different instants. The later instant is chosen here.
  // The screen does not present this choice as certain: no time zone abbreviation is added to this value.
  const first = wall - zoneOffset(wall, zone);
  const second = wall - zoneOffset(first, zone);
  return new Date(second);
}

/** First day of the week of a locale. Monday is 1. Engines without week data give Monday. */
/** First weekday of the tag, `1` Monday to `7` Sunday. A region replaces the tag's region (CW-P6). */
function localeFirstDay(intl: string, region?: string | null): number {
  const code = (region ?? '').trim().toUpperCase();
  const locale = new Intl.Locale(
    intl,
    /^[A-Z]{2}$/.test(code) ? { region: code } : {},
  ) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const info = locale.getWeekInfo?.() ?? locale.weekInfo;
  return info?.firstDay ?? 1;
}

/** Builds a formatter from the language, time zone and currency. */
export function createFormatter(settings: FormatSettings): Formatter {
  const intl = localeBundle(settings.locale ?? settings.language).intl;
  const preferences = settings.preferences ?? {};
  // `ca` changes only the shown date. Parsing below never reads it, so the stored day stays Gregorian.
  const calendar = preferences.calendar ? { calendar: preferences.calendar } : {};
  const digits = preferences.numberingSystem
    ? { numberingSystem: preferences.numberingSystem }
    : {};
  // With a 12-hour cycle the hour has no leading zero. Example: "2:30 pm", not "02:30 pm".
  const twelveHour = preferences.hourCycle === 'h11' || preferences.hourCycle === 'h12';
  const time: Intl.DateTimeFormatOptions = preferences.hourCycle
    ? { ...TIME, ...(twelveHour ? { hour: 'numeric' } : {}), hourCycle: preferences.hourCycle }
    : TIME;
  const day: Intl.DateTimeFormatOptions = { ...DAY, ...calendar, ...digits };

  // Broken boot data does not crash the screen. An unknown time zone or currency code is ignored.
  const timeZone = validTimeZone(settings.timeZone);
  const currencyCode = validCurrency(settings.currency);
  const { country } = settings;
  const clock = { ...time, ...(!preferences.hourCycle && country?.clock), ...digits };
  const write = (value: number, options?: Intl.NumberFormatOptions) =>
    writeNumber(intl, value, { ...digits, ...options }, country);
  const zone = timeZone ? { timeZone } : {};
  const dates = country?.dateTag(intl) ?? intl;
  const dayFormat = new Intl.DateTimeFormat(dates, { ...day, timeZone: 'UTC' });
  const timeFormat = new Intl.DateTimeFormat(dates, { ...clock, ...zone });
  const dateTimeFormat = new Intl.DateTimeFormat(dates, { ...day, ...clock, ...zone });
  // On a daylight saving night one hour repeats.
  // The time zone abbreviation tells the two instants apart.
  const zonedDateTimeFormat = new Intl.DateTimeFormat(dates, {
    ...day,
    ...clock,
    ...zone,
    timeZoneName: 'short',
  });
  const zonedTimeFormat = new Intl.DateTimeFormat(dates, {
    ...clock,
    ...zone,
    timeZoneName: 'short',
  });
  const activeZone = dateTimeFormat.resolvedOptions().timeZone;
  const isRepeated = (value: Date) => isRepeatedWallTime(value.getTime(), activeZone);
  const formatTime = (value: Date) =>
    isRepeated(value) ? zonedTimeFormat.format(value) : timeFormat.format(value);
  const formatDateTime = (value: Date) =>
    isRepeated(value) ? zonedDateTimeFormat.format(value) : dateTimeFormat.format(value);
  const listFormat = new Intl.ListFormat(intl, { type: 'conjunction' });
  const parse = (value: string) => parseDocumentDatetime(value, timeZone);
  const unit = distanceUnit({
    region: settings.region,
    measurementSystem: settings.measurementSystem,
  });
  const activeCountryCode = resolveCountryCode(settings.countryCode);
  const resolvedNameOrder = resolvePersonNameOrder({
    nameOrder: settings.nameOrder,
    region: activeCountryCode,
    language: settings.locale ?? settings.language,
  });

  return {
    language: settings.language,
    intl,
    timeZone,
    currencyCode,
    country,
    number: write,
    date: (value) => {
      const day = calendarDay(value);
      return day ? dayFormat.format(day) : value;
    },
    time: formatTime,
    dateTime: formatDateTime,
    documentDateTime: (value) => {
      const instant = parse(value);
      if (!instant) return value;
      return hasZoneOffset(value) ? formatDateTime(instant) : dateTimeFormat.format(instant);
    },
    documentTime: (value) => {
      const instant = parse(value);
      if (!instant) return undefined;
      return hasZoneOffset(value) ? formatTime(instant) : timeFormat.format(instant);
    },
    parseDocumentDatetime: parse,
    currency: (value, code) => {
      const currency = code ? validCurrency(code) : currencyCode;
      return write(value, currency ? { style: 'currency', currency } : undefined);
    },
    money: (value, code, locale) => {
      // A market's own format wins over the user's country.
      const market = validLocale(locale);
      return formatMoney(
        value,
        code,
        market ?? new Intl.Locale(intl, digits).toString(),
        market ? null : country,
      );
    },
    list: (items) => listFormat.format(items),
    distanceUnit: unit,
    distance: (kilometres) =>
      write(unit === 'mile' ? kilometres / KM_PER_MILE : kilometres, {
        style: 'unit',
        unit,
        maximumFractionDigits: 1,
      }),
    countryCode: activeCountryCode,
    nameOrder: resolvedNameOrder,
    preferences,
    firstDayOfWeek: preferences.firstDay
      ? weekDayNumber(preferences.firstDay)
      : country?.formats.first_day_of_the_week
        ? { Monday: 1, Saturday: 6, Sunday: 7 }[country.formats.first_day_of_the_week]
        : localeFirstDay(intl, settings.region),
    lower: (text) => text.toLocaleLowerCase(intl),
    upper: (text) => text.toLocaleUpperCase(intl),
  };
}
