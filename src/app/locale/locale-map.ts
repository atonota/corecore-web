/**
 * The locale map file. Ant Design and Day.js locale objects are imported only here.
 * Components get the language from the `useLanguage` and `useLocaleBundle` hooks (IC-12).
 * When a new language is added, only this file and `language.ts` change.
 * Turkish antd text is a separate chunk; it downloads only for `tr-TR`. Day.js words come from `Intl` (CW-P6).
 */
import type { Locale as AntdLocale } from 'antd/es/locale';
import dayjs from 'dayjs';

import type { CountryRules } from './country-formats';
import { UI_LOCALES, defaultLocaleOf, type AppLanguage, type LocaleTag } from './language';

/**
 * Ant Design X locale object. X 1.6.1 has no locale fields of its own; its components use the antd locale.
 * So the X object is the antd object for the same language. If an X release adds locale fields, add them here.
 */
export type XLocale = AntdLocale;

export interface LocaleBundle {
  /** Ant Design `ConfigProvider` locale object. */
  antd: AntdLocale;
  /** Ant Design X `XProvider` locale object. Merged with the antd fields. */
  x: XLocale;
  /** Day.js locale name. The locale is registered in this module. */
  dayjs: string;
  /** Language tag for `Intl` formats. Dates, numbers, currency and lists are formatted with this tag (IC-13). */
  intl: string;
}

/**
 * antd text file of a tag (CW-P6). Turkish, the main market, has its own file. English uses the
 * British file (AJA-1407), except `en-US`, which uses antd's own American text.
 * The total JS limit (`scripts/size-budget.json`) has no room for antd and Day.js files of the other tags.
 * They use antd's English text: their message catalogues also fall back to `en-GB` until the translations
 * come. Their calendar words and first weekday come from the browser (`dayjsLocale`).
 */
const antdFile = (tag: LocaleTag): Promise<{ default: AntdLocale }> =>
  tag === 'tr-TR'
    ? import('antd/es/locale/tr_TR')
    : /^en-(?:GB|CA|AU)$/.test(tag)
      ? import('antd/es/locale/en_GB')
      : import('antd/es/locale/en_US');

/** Day.js name of a tag. Regional names keep the region. Example: `de-ch`, but `sv` for `sv-SE`. */
const REGIONAL_DAYJS = new Set(['en-gb', 'en-ca', 'en-au', 'fr-ca', 'fr-ch', 'de-ch', 'it-ch']);
const dayjsName = (tag: LocaleTag) =>
  REGIONAL_DAYJS.has(tag.toLowerCase()) ? tag.toLowerCase() : tag.slice(0, 2);

type WeekLocale = Intl.Locale & {
  getWeekInfo?: () => { firstDay: number };
  weekInfo?: { firstDay: number };
};

/** First weekday of a tag: 0 is Sunday. A browser without week data uses Sunday only in the US and Canada. */
export function tagWeekStart(tag: string): number {
  const locale = new Intl.Locale(tag) as WeekLocale;
  const first = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
  return first ? first % 7 : /-(?:US|CA)$/.test(tag) ? 0 : 1;
}

/**
 * Registers the Day.js locale of a tag, built from the browser's `Intl` data (CW-P6).
 * Month and weekday names and the first weekday need no language file. `en` is built into Day.js.
 */
function dayjsLocale(tag: LocaleTag, name: string): void {
  if (name === 'en' || dayjs.Ls[name]) return;
  const names = (
    options: Intl.DateTimeFormatOptions,
    count: number,
    day: (i: number) => number,
  ) => {
    const format = new Intl.DateTimeFormat(tag, { ...options, timeZone: 'UTC' });
    return Array.from({ length: count }, (_, i) => format.format(day(i)));
  };
  // 4 January 2026 is a Sunday: Day.js lists the weekdays from Sunday.
  const days = (weekday: 'long' | 'short') =>
    names({ weekday }, 7, (i) => Date.UTC(2026, 0, 4 + i));
  const months = (month: 'long' | 'short') => names({ month }, 12, (i) => Date.UTC(2026, i, 15));
  const weekdaysShort = days('short');
  const locale: ILocale = {
    name,
    weekdays: days('long'),
    weekdaysShort,
    weekdaysMin: weekdaysShort.map((day) => day.replace('.', '').slice(0, 2)),
    months: months('long'),
    monthsShort: months('short'),
    weekStart: tagWeekStart(tag),
    formats: {},
    relativeTime: {},
  };
  dayjs.locale(locale, undefined, true);
}

/** A CommonJS file can arrive wrapped twice: `{ default: { default: value } }`. */
const unwrap = <T>(value: T): T => (value as { default?: T }).default ?? value;

const tagOf = (locale: AppLanguage | LocaleTag): LocaleTag =>
  UI_LOCALES.some(({ tag }) => tag === locale)
    ? (locale as LocaleTag)
    : defaultLocaleOf(locale as AppLanguage);

/** The calendar reads its first weekday from the Day.js locale of the tag. Example: Sunday in `en-ca`. */
function build(tag: LocaleTag, antd: AntdLocale): LocaleBundle {
  const name = dayjsName(tag);
  dayjsLocale(tag, name);
  const picker = antd.DatePicker && {
    ...antd.DatePicker,
    lang: { ...antd.DatePicker.lang, locale: name },
  };
  const own: AntdLocale = picker ? { ...antd, DatePicker: picker, Calendar: picker } : antd;
  return { antd: own, x: own, dayjs: name, intl: tag };
}

const loaded = new Map<LocaleTag, LocaleBundle>();
const pending = new Map<LocaleTag, Promise<LocaleBundle>>();
const waiting = new Map<LocaleTag, LocaleBundle>();
const listeners = new Set<() => void>();

/** Tells the listener when a locale chunk arrives. */
export function subscribeLocaleBundles(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when the antd text of the tag is in memory. */
export function isLocaleBundleReady(locale: AppLanguage | LocaleTag): boolean {
  return loaded.has(tagOf(locale));
}

/** Loads the antd text of one tag. A failed load can be asked for again. */
export function loadLocaleBundle(locale: AppLanguage | LocaleTag): Promise<LocaleBundle> {
  const tag = tagOf(locale);
  const done = loaded.get(tag);
  if (done) return Promise.resolve(done);
  let load = pending.get(tag);
  if (!load) {
    load = antdFile(tag).then(
      (antd) => {
        const bundle = build(tag, unwrap(antd.default));
        loaded.set(tag, bundle);
        for (const listener of listeners) listener();
        return bundle;
      },
      (error: unknown) => {
        pending.delete(tag);
        throw error;
      },
    );
    pending.set(tag, load);
  }
  return load;
}

/** Loads every tag. Only the unit test setup calls it, so synchronous tests keep working. */
export function preloadLocaleBundles(): Promise<unknown> {
  return Promise.all(UI_LOCALES.map(({ tag }) => loadLocaleBundle(tag)));
}

/**
 * The antd, Ant Design X, Day.js and `Intl` objects of a locale tag.
 * A catalogue language uses its own default tag. Example: `en-GB` for `en`.
 * `country` puts the date formats of the user's country into the calendars. Without it the language decides.
 * Before the chunk arrives the antd object has no text. `LanguageProvider` waits for the chunk.
 */
export function localeBundle(
  locale: AppLanguage | LocaleTag,
  country?: CountryRules | null,
): LocaleBundle {
  const tag = tagOf(locale);
  let bundle = loaded.get(tag) ?? waiting.get(tag);
  if (!bundle) {
    bundle = build(tag, { locale: dayjsName(tag) });
    waiting.set(tag, bundle);
  }
  return country?.bundle(bundle, dayjs) ?? bundle;
}
