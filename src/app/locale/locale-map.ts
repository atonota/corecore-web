/**
 * The locale map file. Ant Design and Day.js locale objects are imported only here.
 * Components get the language from the `useLanguage` and `useLocaleBundle` hooks (IC-12).
 * When a new language is added, only this file and `language.ts` change.
 * Each tag's antd and Day.js files are a separate chunk (CW-P6). Only the chosen tag's chunk downloads.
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
  /** Day.js locale name. The locale file is loaded in this module. */
  dayjs: string;
  /** Language tag for `Intl` formats. Dates, numbers, currency and lists are formatted with this tag (IC-13). */
  intl: string;
}

type Module<T> = Promise<{ default: T }>;
type Files = Promise<[{ default: AntdLocale }, { default: ILocale } | null]>;
const files = (antd: Module<AntdLocale>, day: Module<ILocale> | null = null): Files =>
  Promise.all([antd, day]);

/**
 * The files of each tag. antd has no `de_CH`, `en_CA`, `en_AU`, `fr_CH` or `it_CH` file:
 * these tags use the file of their root language. Day.js has `en` built in, so `en-US` loads none.
 */
const LOADERS: Record<LocaleTag, () => Files> = {
  'tr-TR': () => files(import('antd/es/locale/tr_TR'), import('dayjs/locale/tr')),
  'ru-RU': () => files(import('antd/es/locale/ru_RU'), import('dayjs/locale/ru')),
  'en-GB': () => files(import('antd/es/locale/en_GB'), import('dayjs/locale/en-gb')),
  'en-US': () => files(import('antd/es/locale/en_US')),
  'en-CA': () => files(import('antd/es/locale/en_GB'), import('dayjs/locale/en-ca')),
  'fr-CA': () => files(import('antd/es/locale/fr_CA'), import('dayjs/locale/fr-ca')),
  'de-CH': () => files(import('antd/es/locale/de_DE'), import('dayjs/locale/de-ch')),
  'fr-CH': () => files(import('antd/es/locale/fr_FR'), import('dayjs/locale/fr-ch')),
  'it-CH': () => files(import('antd/es/locale/it_IT'), import('dayjs/locale/it-ch')),
  'sv-SE': () => files(import('antd/es/locale/sv_SE'), import('dayjs/locale/sv')),
  'nb-NO': () => files(import('antd/es/locale/nb_NO'), import('dayjs/locale/nb')),
  'fi-FI': () => files(import('antd/es/locale/fi_FI'), import('dayjs/locale/fi')),
  'fr-FR': () => files(import('antd/es/locale/fr_FR'), import('dayjs/locale/fr')),
  'de-DE': () => files(import('antd/es/locale/de_DE'), import('dayjs/locale/de')),
  'es-ES': () => files(import('antd/es/locale/es_ES'), import('dayjs/locale/es')),
  'en-AU': () => files(import('antd/es/locale/en_GB'), import('dayjs/locale/en-au')),
};

/** Day.js name of a tag. Regional files keep the region. Example: `de-ch`, but `sv` for `sv-SE`. */
const REGIONAL_DAYJS = new Set(['en-gb', 'en-ca', 'en-au', 'fr-ca', 'fr-ch', 'de-ch', 'it-ch']);
const dayjsName = (tag: LocaleTag) =>
  REGIONAL_DAYJS.has(tag.toLowerCase()) ? tag.toLowerCase() : tag.slice(0, 2);

/** A CommonJS file can arrive wrapped twice: `{ default: { default: value } }`. */
const unwrap = <T>(value: T): T => (value as { default?: T }).default ?? value;

const tagOf = (locale: AppLanguage | LocaleTag): LocaleTag =>
  UI_LOCALES.some(({ tag }) => tag === locale)
    ? (locale as LocaleTag)
    : defaultLocaleOf(locale as AppLanguage);

/** The calendar reads its first weekday from the Day.js locale of the tag. Example: Sunday in `en-ca`. */
function build(tag: LocaleTag, antd: AntdLocale): LocaleBundle {
  const name = dayjsName(tag);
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

/** True when the antd and Day.js files of the tag are in memory. */
export function isLocaleBundleReady(locale: AppLanguage | LocaleTag): boolean {
  return loaded.has(tagOf(locale));
}

/** Loads the antd and Day.js files of one tag. A failed load can be asked for again. */
export function loadLocaleBundle(locale: AppLanguage | LocaleTag): Promise<LocaleBundle> {
  const tag = tagOf(locale);
  const done = loaded.get(tag);
  if (done) return Promise.resolve(done);
  let load = pending.get(tag);
  if (!load) {
    load = LOADERS[tag]().then(
      ([antd, day]) => {
        // The file registers itself too. This call also reaches a test runner's separate Day.js copy.
        if (day) dayjs.locale(unwrap(day.default), undefined, true);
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
