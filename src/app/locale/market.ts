/**
 * Language, market and measurement fields of the boot data (AJA-1732, CW-P6).
 * The contract is the `Locale` schema in `platform_core-shell.openapi.yaml` (atonota/corecore, AJA-1766).
 * Money, time zone, measurement system, first day of the week and print page size come from market/region rules.
 * Old servers do not send the `locale` field. Then the old `user.language` and `formatting` fields apply.
 */
import { readCspNonce } from '@/design/csp-nonce';

import { FALLBACK_LOCALE, matchLocale } from './language';

export type MeasurementSystem = 'metric' | 'imperial';

/** The `locale` field of the boot data. Every value is a separate field. */
export interface BootLocale {
  /** Full language tag. Example: `en-GB`. */
  language_tag: string;
  /** Language. Example: `en`. */
  language: string;
  /** Region. Example: `GB`. */
  region: string;
  /** The user's IANA time zone. Example: `Europe/London`. */
  time_zone: string;
  /** ISO 4217 currency code of the transaction. `null` if none is set. */
  transaction_currency: string | null;
  /** Billing country. `null` if there is no billing address. */
  billing_country: string | null;
  measurement_system: MeasurementSystem;
  /** Selected market. `null` if the market is not open. */
  selected_market: string | null;
  /** Open markets. Today only `TR`. */
  open_markets: string[];
}

export type DistanceUnit = 'kilometer' | 'mile';

/** Print page paper size (CW-P6). `US` and `CA` use `Letter`; all other regions use `A4`. */
export type PrintPageSize = 'Letter' | 'A4';

/** First day of the week in Day.js and rc-picker numbering: `0` Sunday, `1` Monday, `6` Saturday. */
export type WeekStartDay = 0 | 1 | 6;

export const PRINT_PAGE_STYLE_ID = 'corecore-print-page';

/**
 * Regions whose road distances are written in miles.
 * Used only when the boot data carries no measurement system. Example: an old server with a region.
 */
const MILE_REGIONS: ReadonlySet<string> = new Set(['GB', 'US', 'LR', 'MM']);

/** Regions whose print page paper size is `Letter` (CW-P6). */
const LETTER_REGIONS: ReadonlySet<string> = new Set(['US', 'CA']);

/** CLDR regions where the calendar week starts on Sunday (`0`). */
const SUNDAY_REGIONS: ReadonlySet<string> = new Set(
  'AG AS BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(
    ' ',
  ),
);

/** CLDR regions where the calendar week starts on Saturday (`6`). */
const SATURDAY_REGIONS: ReadonlySet<string> = new Set(
  'AE AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' '),
);

const REGION_CODE = /^(?:[A-Z]{2}|\d{3})$/;

/** Extracts a region subtag from a BCP 47 tag, or resolves a bare language code to its canonical tag first. */
function regionFromLocaleTag(rawLocale: string | null | undefined): string {
  const cleaned = (rawLocale ?? '').trim().replace(/_/g, '-');
  if (!cleaned) return regionFromLocaleTag(FALLBACK_LOCALE);
  const parts = cleaned.split('-').filter(Boolean);
  for (let index = 1; index < parts.length; index += 1) {
    const candidate = (parts[index] ?? '').toUpperCase();
    if (REGION_CODE.test(candidate)) return candidate;
  }
  const matched = matchLocale(cleaned);
  return matched && matched !== cleaned ? regionFromLocaleTag(matched) : 'GB';
}

/**
 * First day of the week (CW-P6).
 * 1. The explicit `region` wins when present.
 * 2. Without a region, the region subtag of `locale` decides.
 * Returns `0` for Sunday, `1` for Monday, or `6` for Saturday.
 */
export function firstDayOfWeek(
  input: {
    region?: string | null | undefined;
    locale?: string | null | undefined;
  } = {},
): WeekStartDay {
  const explicitRegion = (input.region ?? '').trim().toUpperCase();
  const region = REGION_CODE.test(explicitRegion)
    ? explicitRegion
    : regionFromLocaleTag(input.locale);
  if (SUNDAY_REGIONS.has(region)) return 0;
  if (SATURDAY_REGIONS.has(region)) return 6;
  return 1;
}

/**
 * Print page paper size (CW-P6).
 * `US` and `CA` use `Letter`; all other regions use `A4`.
 */
export function printPageSize(input: { region?: string | null | undefined } = {}): PrintPageSize {
  const region = (input.region ?? '').trim().toUpperCase();
  return LETTER_REGIONS.has(region) ? 'Letter' : 'A4';
}

/** Writes the `@page { size: ...; }` print rule and `data-print-page` attribute to the document. */
export function applyPrintPageSize(size: PrintPageSize, doc: Document = document): void {
  let style = doc.getElementById(PRINT_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = PRINT_PAGE_STYLE_ID;
    const nonce = readCspNonce(doc);
    if (nonce) style.nonce = nonce;
    doc.head.appendChild(style);
  }
  const rule = `@page { size: ${size}; }`;
  if (style.textContent !== rule) style.textContent = rule;
  if (doc.documentElement.getAttribute('data-print-page') !== size) {
    doc.documentElement.setAttribute('data-print-page', size);
  }
}

/**
 * Unit of a road distance.
 * 1. The user's measurement system wins. Example: region `GB` and `metric` gives the kilometre.
 * 2. Without a measurement system the region decides. Example: region `GB` gives the mile.
 * 3. Without either the unit is the kilometre.
 */
export function distanceUnit(input: {
  region?: string | null | undefined;
  measurementSystem?: MeasurementSystem | null | undefined;
}): DistanceUnit {
  if (input.measurementSystem === 'metric') return 'kilometer';
  if (input.measurementSystem === 'imperial') return 'mile';
  const region = (input.region ?? '').trim().toUpperCase();
  return MILE_REGIONS.has(region) ? 'mile' : 'kilometer';
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** `true` if `Intl` recognises the time zone. Example: `Mars/Base` is not recognised. */
export function knownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the `locale` field of the boot data. Wrong or unknown values are dropped one by one.
 * A dropped value falls back to its old field. Example: `transaction_currency: 'XX'` keeps `formatting.currency`.
 * A missing or broken field yields an empty result; the screen does not crash.
 */
export function readBootLocale(raw: unknown): Partial<BootLocale> {
  if (!raw || typeof raw !== 'object') return {};
  const value = raw as Record<string, unknown>;
  const out: Partial<BootLocale> = {};
  const languageTag = text(value['language_tag']);
  if (languageTag) out.language_tag = languageTag;
  const language = text(value['language']);
  if (language) out.language = language;
  const region = text(value['region']);
  if (region) out.region = region.toUpperCase();
  const timeZone = text(value['time_zone']);
  if (timeZone && knownTimeZone(timeZone)) out.time_zone = timeZone;
  const currency = text(value['transaction_currency'])?.toUpperCase();
  if (currency && /^[A-Z]{3}$/.test(currency)) out.transaction_currency = currency;
  const system = value['measurement_system'];
  if (system === 'metric' || system === 'imperial') out.measurement_system = system;
  return out;
}
