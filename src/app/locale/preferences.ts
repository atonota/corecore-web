/**
 * Format preferences and content language (CW-P9).
 * A language tag can carry Unicode `-u-` keywords. Example: `en-GB-u-hc-h12-ca-islamic`.
 * Each keyword is a separate axis. It does not change the UI language, region, time zone or currency.
 * The keywords only change how values are shown. Stored and sent values stay the same.
 */

export type HourCycle = 'h11' | 'h12' | 'h23' | 'h24';

export type WeekDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** Display preferences from the `-u-` keywords. A missing field means the locale default. */
export interface FormatPreferences {
  /** `hc` keyword. Example: `h12` writes "2:30 pm". */
  hourCycle?: HourCycle;
  /** `fw` keyword. The first day of the week. Example: `mon`. */
  firstDay?: WeekDay;
  /** `ca` keyword. Display calendar. Example: `islamic`. Stored days stay Gregorian. */
  calendar?: string;
  /** `nu` keyword. Digits. Example: `arab`. */
  numberingSystem?: string;
}

const HOUR_CYCLES: readonly HourCycle[] = ['h11', 'h12', 'h23', 'h24'];
const WEEK_DAYS: readonly WeekDay[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * Tells whether the engine knows the calendar or digit system.
 * An unknown value falls back to the default without an error. Example: `mars` resolves to `gregory`.
 * Engines list values differently, so the resolved option is checked, not `Intl.supportedValuesOf`.
 */
function supported(kind: 'calendar' | 'numberingSystem', value: string): boolean {
  try {
    const resolved =
      kind === 'calendar'
        ? new Intl.DateTimeFormat(undefined, { calendar: value }).resolvedOptions().calendar
        : new Intl.NumberFormat(undefined, { numberingSystem: value }).resolvedOptions()
            .numberingSystem;
    return resolved === value || resolved.startsWith(`${value}-`);
  } catch {
    return false;
  }
}

/** Reads one `-u-` keyword from a canonical tag. Example: `fw` in `en-GB-u-fw-mon` gives `mon`. */
function unicodeKeyword(tag: string, key: string): string | undefined {
  const match = /-u((?:-[a-z0-9]{2,8})+)/.exec(tag.split('-x-')[0] ?? '');
  if (!match?.[1]) return undefined;
  const parts = match[1].slice(1).split('-');
  const at = parts.indexOf(key);
  if (at < 0) return undefined;
  const value = parts[at + 1];
  return value && value.length > 2 ? value : undefined;
}

/**
 * Reads the format preferences from a language tag with `Intl.Locale`.
 * An unknown or broken value is dropped. Example: `-u-ca-mars` gives no calendar.
 * A broken tag gives an empty result. The screen does not crash.
 */
export function readFormatPreferences(tag: string | null | undefined): FormatPreferences {
  const raw = (tag ?? '').trim().replace(/_/g, '-');
  if (!raw) return {};
  let locale: Intl.Locale;
  try {
    locale = new Intl.Locale(raw);
  } catch {
    return {};
  }
  const out: FormatPreferences = {};
  const hc = locale.hourCycle;
  if (hc && (HOUR_CYCLES as readonly string[]).includes(hc)) out.hourCycle = hc as HourCycle;
  const ca = locale.calendar;
  if (ca && supported('calendar', ca)) out.calendar = ca;
  const nu = locale.numberingSystem;
  if (nu && supported('numberingSystem', nu)) out.numberingSystem = nu;
  // Older engines have no `firstDayOfWeek` on `Intl.Locale`. The keyword is then read from the tag.
  const fwProperty = (locale as { firstDayOfWeek?: unknown }).firstDayOfWeek;
  const fw = typeof fwProperty === 'string' ? fwProperty : unicodeKeyword(locale.toString(), 'fw');
  if (fw && (WEEK_DAYS as readonly string[]).includes(fw)) out.firstDay = fw as WeekDay;
  return out;
}

/* Apply each valid profile setting independently. A missing key keeps the tag preference. */
export function profilePreferences(tag: string, raw: unknown): FormatPreferences {
  const result = readFormatPreferences(tag);
  if (!raw || typeof raw !== 'object') return result;
  const fields = raw as Record<string, unknown>;
  for (const key of ['hc', 'fw', 'ca', 'nu']) {
    const value = fields[key];
    if (typeof value === 'string' && /^[a-z0-9]{3,8}(-[a-z0-9]{3,8})*$/.test(value)) {
      Object.assign(result, readFormatPreferences(`und-u-${key}-${value}`));
    }
  }
  return result;
}

/** Tells whether two preference sets are the same. */
export function samePreferences(a: FormatPreferences, b: FormatPreferences): boolean {
  return (
    a.hourCycle === b.hourCycle &&
    a.firstDay === b.firstDay &&
    a.calendar === b.calendar &&
    a.numberingSystem === b.numberingSystem
  );
}

/** ISO weekday number of a week day. Monday is 1, Sunday is 7. */
export function weekDayNumber(day: WeekDay): number {
  return WEEK_DAYS.indexOf(day) + 1;
}

/**
 * Normalises a content language. Example: `DE` gives `de`, `de_AT` gives `de-AT`.
 * A broken value gives no result.
 */
export function readContentLanguage(raw: string | null | undefined): string | undefined {
  const value = (raw ?? '').trim().replace(/_/g, '-');
  if (!value) return undefined;
  try {
    return new Intl.Locale(value).baseName;
  } catch {
    return undefined;
  }
}

/**
 * The `lang` attribute of record text. The content language is a separate axis from the UI language.
 * If both have the same language, no attribute is needed: the text inherits `<html lang>`.
 * Example: UI `en-GB` and content `de` gives `de`. UI `en-GB` and content `en` gives no result.
 */
export function contentLangAttribute(
  contentLanguage: string | null | undefined,
  uiLocale: string,
): string | undefined {
  const content = readContentLanguage(contentLanguage);
  if (!content) return undefined;
  const ui = readContentLanguage(uiLocale);
  const base = (tag: string) => new Intl.Locale(tag).language;
  return ui && base(ui) === base(content) ? undefined : content;
}
