/**
 * The locale map file. Ant Design and Day.js locale objects are imported only here.
 * Components get the language from the `useLanguage` and `useLocaleBundle` hooks (IC-12).
 * When a new language is added, only this file and `language.ts` change.
 */
import enGB from 'antd/locale/en_GB';
import trTR from 'antd/locale/tr_TR';
import type { Locale as AntdLocale } from 'antd/es/locale';
import 'dayjs/locale/en-gb';
import 'dayjs/locale/tr';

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
  'tr-TR': {},
  'de-DE': {},
  'fr-FR': {},
  'it-IT': {},
  'es-ES': {},
};

/**
 * The UI's English is British English (AJA-1407).
 * So the `en-GB` language uses the `en-GB` packages.
 * Example: the week starts on Monday, the date is written `27/11/2026`, the clock is 24-hour.
 */
const ANTD: Partial<Record<LocaleTag, AntdLocale>> = { 'en-GB': enGB, 'tr-TR': trTR };

/**
 * Ant Design and Day.js files of the draft languages (CW-P50). Each one loads only when the user
 * selects the language, so the first open does not download them. Day.js registers itself on import.
 */
const LOCALE_PACKS: Partial<Record<LocaleTag, () => Promise<AntdLocale>>> = {
  'de-DE': () =>
    Promise.all([import('antd/es/locale/de_DE'), import('dayjs/locale/de')]).then(
      ([antd]) => antd.default,
    ),
  'fr-FR': () =>
    Promise.all([import('antd/es/locale/fr_FR'), import('dayjs/locale/fr')]).then(
      ([antd]) => antd.default,
    ),
  'it-IT': () =>
    Promise.all([import('antd/es/locale/it_IT'), import('dayjs/locale/it')]).then(
      ([antd]) => antd.default,
    ),
  'es-ES': () =>
    Promise.all([import('antd/es/locale/es_ES'), import('dayjs/locale/es')]).then(
      ([antd]) => antd.default,
    ),
};

/** Day.js locale names. The files of the draft languages load with `loadLocalePack`. */
const DAYJS: Record<LocaleTag, string> = {
  'en-GB': 'en-gb',
  'tr-TR': 'tr',
  'de-DE': 'de',
  'fr-FR': 'fr',
  'it-IT': 'it',
  'es-ES': 'es',
};

const bundleOf = (tag: LocaleTag, antd: AntdLocale): LocaleBundle => ({
  antd,
  x: { ...antd, ...X_FIELDS[tag] },
  dayjs: DAYJS[tag],
  // The `Intl` tag is the locale tag itself.
  intl: tag,
});

// A draft language has the English component text until its own pack is in memory.
const BUNDLES = Object.fromEntries(
  UI_LOCALES.map(({ tag }) => [tag, bundleOf(tag, ANTD[tag] ?? enGB)]),
) as Record<LocaleTag, LocaleBundle>;

/**
 * Loads the Ant Design and Day.js files of a draft language. Other languages have nothing to load.
 * The message catalogue waits for it, so the screen changes text and components together.
 */
export async function loadLocalePack(tag: string): Promise<void> {
  if (!Object.hasOwn(LOCALE_PACKS, tag)) return;
  // A pack that cannot load must not block the message text. The components stay in English then.
  const antd = await LOCALE_PACKS[tag as LocaleTag]?.().catch(() => undefined);
  if (antd) BUNDLES[tag as LocaleTag] = bundleOf(tag as LocaleTag, antd);
}

/**
 * The antd, Ant Design X, Day.js and `Intl` objects of a locale tag.
 * A catalogue language uses its own default tag. Example: `en-GB` for `en`.
 */
export function localeBundle(locale: AppLanguage | LocaleTag): LocaleBundle {
  return BUNDLES[
    locale in BUNDLES ? (locale as LocaleTag) : defaultLocaleOf(locale as AppLanguage)
  ];
}
