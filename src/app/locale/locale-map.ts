/**
 * The locale map file. Ant Design and Day.js locale objects are imported only here.
 * Components get the language from the `useLanguage` and `useLocaleBundle` hooks (IC-12).
 * When a new language is added, only this file and `language.ts` change.
 */
// The ES module files. The bundler wraps the CommonJS files under `antd/locale` once more, and every text is lost.
import enGB from 'antd/es/locale/en_GB';
import enUS from 'antd/es/locale/en_US';
import trTR from 'antd/es/locale/tr_TR';
import type { Locale as AntdLocale } from 'antd/es/locale';
import 'dayjs/locale/en-au';
import 'dayjs/locale/en-ca';
import dayjs from 'dayjs';
import 'dayjs/locale/en-gb';
import 'dayjs/locale/tr';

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

/** Ant Design X's own locale fields. Empty in this release. */
const X_FIELDS: Record<LocaleTag, Partial<XLocale>> = {
  'en-GB': {},
  'en-US': {},
  'en-CA': {},
  'en-AU': {},
  'tr-TR': {},
};

/**
 * The UI's English is British English (AJA-1407).
 * So the `en-GB` language uses the `en-GB` packages.
 * Example: the week starts on Monday, the date is written `27/11/2026`, the clock is 24-hour.
 */
/**
 * antd has no Canadian or Australian package. These variants use the British package.
 * Dates and numbers do not come from antd: they come from `Intl` with the locale tag (IC-13).
 */
const ANTD: Record<LocaleTag, AntdLocale> = {
  'en-GB': enGB,
  'en-US': enUS,
  'en-CA': enGB,
  'en-AU': enGB,
  'tr-TR': trTR,
};

/** Day.js locale names. All locales are loaded above. */
const DAYJS: Record<LocaleTag, string> = {
  'en-GB': 'en-gb',
  // `en` is Day.js's built-in locale: American English.
  'en-US': 'en',
  'en-CA': 'en-ca',
  'en-AU': 'en-au',
  'tr-TR': 'tr',
};

const BUNDLES = Object.fromEntries(
  UI_LOCALES.map(({ tag }) => [
    tag,
    {
      antd: ANTD[tag],
      x: { ...ANTD[tag], ...X_FIELDS[tag] },
      dayjs: DAYJS[tag],
      // The `Intl` tag is the locale tag itself.
      intl: tag,
    },
  ]),
) as Record<LocaleTag, LocaleBundle>;

/**
 * The antd, Ant Design X, Day.js and `Intl` objects of a locale tag.
 * A catalogue language uses its own default tag. Example: `en-GB` for `en`.
 * `country` puts the date formats of the user's country into the calendars. Without it the language decides.
 */
export function localeBundle(
  locale: AppLanguage | LocaleTag,
  country?: CountryRules | null,
): LocaleBundle {
  const bundle =
    BUNDLES[locale in BUNDLES ? (locale as LocaleTag) : defaultLocaleOf(locale as AppLanguage)];
  return country?.bundle(bundle, dayjs) ?? bundle;
}
