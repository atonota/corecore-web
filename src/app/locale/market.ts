/**
 * Language, market and measurement fields of the boot data (AJA-1732).
 * The contract is the `Locale` schema in `platform_core-shell.openapi.yaml` (atonota/corecore, AJA-1766).
 * Money, time zone and measurement system come from these fields, never from the UI language.
 * Old servers do not send the `locale` field. Then the old `user.language` and `formatting` fields apply.
 */

import { isDensityProfile, type DensityProfile } from '@/design/density';

import { resolveCountryCode, type PhoneDisplayStyle, type ServerNameOrder } from './international';

export type MeasurementSystem = 'metric' | 'imperial';

/** Colour of a rising or a falling value (CC-P275). */
export type TrendColor = 'red' | 'green';

/**
 * Colours of a rise and a fall in charts and number changes (CC-P275).
 * Example: in `JP` a rise is red: `{ increase: 'red', decrease: 'green' }`.
 */
export interface TrendColors {
  increase: TrendColor;
  decrease: TrendColor;
}

/** The `locale` field of the boot data. Every value is a separate field. */
export interface BootLocale {
  /** Full language tag. Example: `en` with a region subtag. */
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
  /** User's own country field when supplied by the server. */
  user_country?: string | undefined;
  /** Company's own country field when supplied by the server. */
  company_country?: string | undefined;
  measurement_system: MeasurementSystem;
  /** Colours of a rise and a fall. Old servers do not send this field. */
  trend_colors?: TrendColors;
  /** Selected market. `null` if the market is not open. */
  selected_market: string | null;
  /** Open markets. Today only `TR`. */
  open_markets: string[];
  /** Optional person name order supplied by the server country rule. */
  name_order?: ServerNameOrder | undefined;
  /** Optional phone display style supplied by the server. */
  phone_format?: PhoneDisplayStyle | 'local' | undefined;
  /**
   * Screen density suggestion (CC-P275). The user's server-side choice comes first,
   * then the region. Example: `JP` gives `compact`. Old servers do not send it.
   */
  density_hint?: DensityProfile;
}

export type DistanceUnit = 'kilometer' | 'mile';

/**
 * Regions whose road distances are written in miles.
 * Used only when the boot data carries no measurement system. Example: an old server with a region.
 */
const MILE_REGIONS: ReadonlySet<string> = new Set(['GB', 'US', 'LR', 'MM']);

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
function knownTimeZone(timeZone: string): boolean {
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
  const region = text(value['region'])?.toUpperCase();
  if (region && /^[A-Z]{2}$/.test(region)) out.region = region;
  const billingCountry = resolveCountryCode(value['billing_country']);
  if (billingCountry) out.billing_country = billingCountry;
  const userCountry = resolveCountryCode(value['user_country'] ?? value['country']);
  if (userCountry) out.user_country = userCountry;
  const companyCountry = resolveCountryCode(value['company_country']);
  if (companyCountry) out.company_country = companyCountry;
  const timeZone = text(value['time_zone']);
  if (timeZone && knownTimeZone(timeZone)) out.time_zone = timeZone;
  const currency = text(value['transaction_currency'])?.toUpperCase();
  if (currency && /^[A-Z]{3}$/.test(currency)) out.transaction_currency = currency;
  const system = value['measurement_system'];
  if (system === 'metric' || system === 'imperial') out.measurement_system = system;
  const nameOrder = value['name_order'];
  if (nameOrder === 'auto' || nameOrder === 'given_first' || nameOrder === 'family_first') {
    out.name_order = nameOrder;
  }
  const phoneFormat = value['phone_format'] ?? value['phone_display'];
  if (phoneFormat === 'national' || phoneFormat === 'local' || phoneFormat === 'international') {
    out.phone_format = phoneFormat;
  }
  const trend = readTrendColors(value['trend_colors']);
  if (trend) out.trend_colors = trend;
  const density = value['density_hint'];
  if (isDensityProfile(density)) out.density_hint = density;
  return out;
}

const isTrendColor = (value: unknown): value is TrendColor => value === 'red' || value === 'green';

/**
 * Reads the `trend_colors` field. Both colours must be known and different.
 * Example: `{ increase: 'red' }` or `{ increase: 'red', decrease: 'blue' }` is dropped.
 */
function readTrendColors(raw: unknown): TrendColors | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { increase, decrease } = raw as Record<string, unknown>;
  if (!isTrendColor(increase) || !isTrendColor(decrease) || increase === decrease) return undefined;
  return { increase, decrease };
}
