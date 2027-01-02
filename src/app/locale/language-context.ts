import { createContext, useContext, useMemo } from 'react';

import { regionCalendar, type CountryRules } from './country-formats';
import type { TextDirection } from './document-language';
import { createFormatter, type Formatter, type SiteFormatting } from './format';
import { FALLBACK_LOCALE, catalogLanguage, type AppLanguage, type LocaleTag } from './language';
import { localeBundle, type LocaleBundle } from './locale-map';
import { contentLangAttribute, type FormatPreferences } from './preferences';
import type { TrendColors } from './market';
import type { CatalogRemoteSource } from './messages/remote-catalog';
import type { TenantTerms } from './messages/tenant-terms';

export interface LanguageState {
  /** Full locale tag. Example: `tr-TR`. Formats and Ant Design use it. */
  locale: LocaleTag;
  /** Requested BCP 47 tag before collapsing to `UI_LOCALES`, used for regional variant inheritance. Same language as `locale`. */
  requestedTag: string;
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
  /** Time zone, currency, region, measurement system and country formats from the boot data (IC-13, AJA-1732). */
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
  /** Active tenant terminology overrides from the boot data (CC-P304). */
  terms: TenantTerms | null;
  /** Updates the active tenant terminology overrides when boot data arrives or changes. */
  setTerms: (terms: TenantTerms | null) => void;
  /** Remote server source for versioned message catalogues (CC-P286). */
  catalogSource: CatalogRemoteSource | null | undefined;
  /** Connects or disconnects the remote versioned message catalogue source. */
  setCatalogSource: (source: CatalogRemoteSource | null | undefined) => void;
  /** True once the first language's text is in memory. It stays true when the language changes. */
  textReady: boolean;
  /** The chosen language whose text did not load. `undefined` while loading and after success. */
  failedLanguage: AppLanguage | undefined;
}

/**
 * Without a provider the fallback language applies. Example: a component is tested on its own.
 * In this case the language cannot be changed.
 */
export const LanguageContext = createContext<LanguageState>({
  locale: FALLBACK_LOCALE,
  requestedTag: FALLBACK_LOCALE,
  language: catalogLanguage(FALLBACK_LOCALE),
  dir: 'ltr',
  setLanguage: () => undefined,
  applyLocale: () => undefined,
  formatting: {},
  setFormatting: () => undefined,
  preferences: {},
  contentLanguage: undefined,
  setContentLanguage: () => undefined,
  terms: null,
  setTerms: () => undefined,
  catalogSource: undefined,
  setCatalogSource: () => undefined,
  textReady: true,
  failedLanguage: undefined,
});

function useLanguageState(): LanguageState {
  return useContext(LanguageContext);
}

/** The current full locale tag. Example: `tr-TR`. */
export function useLocale(): LocaleTag {
  return useLanguageState().locale;
}

/** The requested BCP 47 tag, preserving regional variants for catalogue inheritance. */
export function useRequestedLocaleTag(): string {
  return useLanguageState().requestedTag;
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

/** Active tenant terminology overrides (CC-P304). */
export function useTenantTerms(): TenantTerms | null {
  return useLanguageState().terms;
}

/** Setter for tenant terminology overrides. */
export function useSetTenantTerms(): LanguageState['setTerms'] {
  return useLanguageState().setTerms;
}

/** Active site URL for versioned message catalogue lookups. */
export function useCatalogSiteUrl(): string | undefined {
  return useLanguageState().catalogSource?.siteUrl;
}

/** True once the first language's text is in memory. */
export function useTextReady(): boolean {
  return useLanguageState().textReady;
}

/** The chosen language whose text did not load. The screen keeps the old language. */
export function useFailedLanguage(): AppLanguage | undefined {
  return useLanguageState().failedLanguage;
}

/** Setter for the remote versioned message catalogue source. */
export function useSetCatalogSource(): LanguageState['setCatalogSource'] {
  return useLanguageState().setCatalogSource;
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
    country_code: countryCode,
    measurement_system: measurementSystem,
    name_order: nameOrder,
    country,
  } = formatting;
  return useMemo(
    () =>
      createFormatter({
        language,
        locale,
        timeZone,
        currency,
        region,
        countryCode,
        measurementSystem,
        nameOrder,
        preferences,
        country,
      }),
    [
      language,
      locale,
      timeZone,
      currency,
      region,
      countryCode,
      measurementSystem,
      nameOrder,
      preferences,
      country,
    ],
  );
}

/**
 * Colours of a rise and a fall from the boot data (CC-P275).
 * Undefined if the server does not send them. Then the screen keeps its good and bad colours.
 */
export function useTrendColors(): TrendColors | undefined {
  return useLanguageState().formatting.trend_colors ?? undefined;
}

/** Rules of the user's country from the boot data. Undefined if the server does not send them. */
export function useCountry(): CountryRules | undefined {
  return useLanguageState().formatting.country ?? undefined;
}

/**
 * The rules that set the calendar: the user's country, else the first weekday and paper size of the region
 * or the language tag (CW-P6). Example: `en-US` starts the week on Sunday.
 */
export function calendarCountry(locale: LocaleTag, formatting: SiteFormatting): CountryRules {
  return formatting.country ?? regionCalendar(formatting.region, locale);
}

/** The antd, Ant Design X and Day.js objects of the current language, with the country's date formats. */
export function useLocaleBundle(): LocaleBundle {
  const { locale, formatting } = useLanguageState();
  return localeBundle(locale, calendarCountry(locale, formatting));
}
