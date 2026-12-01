import { createContext, useContext, useMemo } from 'react';

import { createFormatter, type Formatter, type SiteFormatting } from './format';
import { FALLBACK_LOCALE, catalogLanguage, type AppLanguage, type LocaleTag } from './language';
import { localeBundle, type LocaleBundle } from './locale-map';

export interface LanguageState {
  /** Full locale tag. Example: `de-DE`. Formats, Ant Design and `<html lang>` use it. */
  locale: LocaleTag;
  /** Text catalogue language of the locale. */
  language: AppLanguage;
  /**
   * Açılış verisindeki ham profil dilini ve biliniyorsa kiracı ayarını alır.
   * Sıra şöyledir: profil, kiracı, yedek `en-GB`. Tarayıcı dili kullanılmaz.
   */
  setLanguage: (raw: string | null | undefined, tenant?: string | null | undefined) => void;
  /** Kullanıcının seçtiği dili uygular. Çağıran seçimi önce profile kaydeder. */
  applyLocale: (locale: LocaleTag) => void;
  /** Açılış verisindeki saat dilimi, para birimi, bölge ve ölçü sistemi (IC-13, AJA-1732). */
  formatting: SiteFormatting;
  /** Açılış verisi gelince saat dilimini ve para birimini kaydeder. */
  setFormatting: (formatting: SiteFormatting) => void;
}

/**
 * Sağlayıcı yoksa yedek dil geçerlidir. Örnek: bileşen tek başına sınanır.
 * Bu durumda dil değiştirilemez.
 */
export const LanguageContext = createContext<LanguageState>({
  locale: FALLBACK_LOCALE,
  language: catalogLanguage(FALLBACK_LOCALE),
  setLanguage: () => undefined,
  applyLocale: () => undefined,
  formatting: {},
  setFormatting: () => undefined,
});

function useLanguageState(): LanguageState {
  return useContext(LanguageContext);
}

/** Geçerli tam dil etiketi. Örnek: `de-DE`. */
export function useLocale(): LocaleTag {
  return useLanguageState().locale;
}

/** Kullanıcının seçtiği dili uygulayan işlev. */
export function useApplyLocale(): LanguageState['applyLocale'] {
  return useLanguageState().applyLocale;
}

/** Arayüzün geçerli dili. */
export function useLanguage(): AppLanguage {
  return useLanguageState().language;
}

/** Açılış verisi gelince dili değiştiren işlev. */
export function useSetLanguage(): LanguageState['setLanguage'] {
  return useLanguageState().setLanguage;
}

/** Açılış verisi gelince saat dilimini ve para birimini kaydeden işlev. */
export function useSetFormatting(): LanguageState['setFormatting'] {
  return useLanguageState().setFormatting;
}

/**
 * Geçerli dilin, saat diliminin ve para biriminin biçimleyicisi (IC-13).
 * Örnek: `useFormat().date('2026-11-27')`.
 */
export function useFormat(): Formatter {
  const { locale, language, formatting } = useLanguageState();
  const {
    time_zone: timeZone,
    currency,
    region,
    measurement_system: measurementSystem,
  } = formatting;
  return useMemo(
    () => createFormatter({ language, locale, timeZone, currency, region, measurementSystem }),
    [language, locale, timeZone, currency, region, measurementSystem],
  );
}

/** Geçerli dilin antd, Ant Design X ve Day.js nesneleri. */
export function useLocaleBundle(): LocaleBundle {
  return localeBundle(useLocale());
}
