import { createContext, useContext, useMemo } from 'react';

import type { TextDirection } from './document-language';
import { createFormatter, type Formatter, type SiteFormatting } from './format';
import { FALLBACK_LOCALE, catalogLanguage, type AppLanguage, type LocaleTag } from './language';
import { localeBundle, type LocaleBundle } from './locale-map';
import type { TrendColors } from './market';
import type { CatalogRemoteSource } from './messages/remote-catalog';
import type { TenantTerms } from './messages/tenant-terms';

export interface LanguageState {
  /** Full locale tag. Example: `de-DE`. Formats and Ant Design use it. */
  locale: LocaleTag;
  /** Requested BCP 47 tag before collapsing to `UI_LOCALES`, used for regional variant inheritance. */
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
  /** Time zone, currency, region and measurement system from the boot data (IC-13, AJA-1732). */
  formatting: SiteFormatting;
  /** Stores the time zone and currency when the boot data arrives. */
  setFormatting: (formatting: SiteFormatting) => void;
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
  terms: null,
  setTerms: () => undefined,
  catalogSource: undefined,
  setCatalogSource: () => undefined,
  textReady: true,
});

function useLanguageState(): LanguageState {
  return useContext(LanguageContext);
}

/** The current full locale tag. Example: `de-DE`. */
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

/** Setter for the remote versioned message catalogue source. */
export function useSetCatalogSource(): LanguageState['setCatalogSource'] {
  return useLanguageState().setCatalogSource;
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

/**
 * Colours of a rise and a fall from the boot data (CC-P275).
 * Undefined if the server does not send them. Then the screen keeps its good and bad colours.
 */
export function useTrendColors(): TrendColors | undefined {
  return useLanguageState().formatting.trend_colors ?? undefined;
}

/** The antd, Ant Design X and Day.js objects of the current language. */
export function useLocaleBundle(): LocaleBundle {
  return localeBundle(useLocale());
}
