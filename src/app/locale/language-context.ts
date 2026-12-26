import { createContext, useContext, useMemo } from 'react';

import type { TextDirection } from './document-language';
import { createFormatter, type Formatter, type SiteFormatting } from './format';
import { FALLBACK_LOCALE, catalogLanguage, type AppLanguage, type LocaleTag } from './language';
import { localeBundle, type LocaleBundle } from './locale-map';
import { contentLangAttribute, type FormatPreferences } from './preferences';

export interface LanguageState {
  /** Full locale tag. Example: `de-DE`. Formats and Ant Design use it. */
  locale: LocaleTag;
  /** Text catalogue language of the locale. */
  language: AppLanguage;
  /** Text direction of the language. `<html dir>` and antd use it (IC-14). */
  dir: TextDirection;
  /**
   * Takes the raw profile language from the boot data and, if known, the tenant setting.
   * The order is: profile, tenant, fallback `en-GB`. The browser language is not used.
   */
  setLanguage: (raw: string | null | undefined, tenant?: string | null | undefined) => void;
  /** Applies the language the user chose. The caller saves the choice to the profile first. */
  applyLocale: (locale: LocaleTag) => void;
  /** Time zone, currency, region and measurement system from the boot data (IC-13, AJA-1732). */
  formatting: SiteFormatting;
  /** Stores the time zone and currency when the boot data arrives. */
  setFormatting: (formatting: SiteFormatting) => void;
  /**
   * Display preferences from the `-u-` keywords of the raw language tag (CW-P9).
   * `setLanguage` reads them. Choosing another UI language keeps them.
   */
  preferences: FormatPreferences;
  /** Language of the record text. `undefined` means the UI language (CW-P9). */
  contentLanguage: string | undefined;
  /** Sets the content language. `null` returns to the UI language. The UI language does not change. */
  setContentLanguage: (raw: string | null | undefined) => void;
}

/**
 * Without a provider the fallback language applies. Example: a component is tested on its own.
 * In this case the language cannot be changed.
 */
export const LanguageContext = createContext<LanguageState>({
  locale: FALLBACK_LOCALE,
  language: catalogLanguage(FALLBACK_LOCALE),
  dir: 'ltr',
  setLanguage: () => undefined,
  applyLocale: () => undefined,
  formatting: {},
  setFormatting: () => undefined,
  preferences: {},
  contentLanguage: undefined,
  setContentLanguage: () => undefined,
});

function useLanguageState(): LanguageState {
  return useContext(LanguageContext);
}

/** The current full locale tag. Example: `de-DE`. */
export function useLocale(): LocaleTag {
  return useLanguageState().locale;
}

/** The function that applies the language the user chose. */
export function useApplyLocale(): LanguageState['applyLocale'] {
  return useLanguageState().applyLocale;
}

/** The UI's current language. */
export function useLanguage(): AppLanguage {
  return useLanguageState().language;
}

/** Text direction of the current language: `ltr` or `rtl`. */
export function useTextDirection(): TextDirection {
  return useLanguageState().dir;
}

/** The function that changes the language when the boot data arrives. */
export function useSetLanguage(): LanguageState['setLanguage'] {
  return useLanguageState().setLanguage;
}

/** The function that stores the time zone and currency when the boot data arrives. */
export function useSetFormatting(): LanguageState['setFormatting'] {
  return useLanguageState().setFormatting;
}

/** The function that sets the content language (CW-P9). */
export function useSetContentLanguage(): LanguageState['setContentLanguage'] {
  return useLanguageState().setContentLanguage;
}

/**
 * The `lang` attribute for record text (CW-P9).
 * It is set only when the content language differs from the UI language. Example: UI `en-GB`, content `de` gives `de`.
 */
export function useContentLang(): string | undefined {
  const { locale, contentLanguage } = useLanguageState();
  return contentLangAttribute(contentLanguage, locale);
}

/**
 * The formatter for the current language, time zone and currency (IC-13).
 * Example: `useFormat().date('2026-11-27')`.
 */
export function useFormat(): Formatter {
  const { locale, language, formatting, preferences } = useLanguageState();
  const {
    time_zone: timeZone,
    currency,
    region,
    measurement_system: measurementSystem,
  } = formatting;
  return useMemo(
    () =>
      createFormatter({
        language,
        locale,
        timeZone,
        currency,
        region,
        measurementSystem,
        preferences,
      }),
    [language, locale, timeZone, currency, region, measurementSystem, preferences],
  );
}

/** The antd, Ant Design X and Day.js objects of the current language. */
export function useLocaleBundle(): LocaleBundle {
  return localeBundle(useLocale());
}
