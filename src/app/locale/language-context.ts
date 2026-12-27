import { createContext, useContext, useMemo } from 'react';

import type { TextDirection } from './document-language';
import { createFormatter, type Formatter, type SiteFormatting } from './format';
import { FALLBACK_LOCALE, catalogLanguage, type AppLanguage, type LocaleTag } from './language';
import { localeBundle, type LocaleBundle } from './locale-map';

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

/** Current site and country formatting settings from the boot data. */
export function useFormatting(): SiteFormatting {
  return useLanguageState().formatting;
}

/**
 * The formatter for the current language, time zone and currency (IC-13).
 * Example: `useFormat().date('2026-11-27')`.
 */
export function useFormat(): Formatter {
  const { locale, language, formatting } = useLanguageState();
  const {
    time_zone: timeZone,
    currency,
    region,
    measurement_system: measurementSystem,
    name_order: nameOrder,
    phone_format: phoneFormat,
    phone_rule: phoneRule,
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
        nameOrder,
        phoneFormat,
        phoneRule,
      }),
    [
      language,
      locale,
      timeZone,
      currency,
      region,
      measurementSystem,
      nameOrder,
      phoneFormat,
      phoneRule,
    ],
  );
}

/** The antd, Ant Design X and Day.js objects of the current language. */
export function useLocaleBundle(): LocaleBundle {
  return localeBundle(useLocale());
}
