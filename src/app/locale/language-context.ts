import { createContext, useContext, useMemo } from 'react';

import { createFormatter, type Formatter, type SiteFormatting } from './format';
import { FALLBACK_LANGUAGE, type AppLanguage } from './language';
import { localeBundle, type LocaleBundle } from './locale-map';

export interface LanguageState {
  language: AppLanguage;
  /** Açılış verisindeki ham dili alır. Boş dil yedek dile düşer. */
  setLanguage: (raw: string | null | undefined) => void;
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
  language: FALLBACK_LANGUAGE,
  setLanguage: () => undefined,
  formatting: {},
  setFormatting: () => undefined,
});

function useLanguageState(): LanguageState {
  return useContext(LanguageContext);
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
  const { language, formatting } = useLanguageState();
  const {
    time_zone: timeZone,
    currency,
    region,
    measurement_system: measurementSystem,
  } = formatting;
  return useMemo(
    () => createFormatter({ language, timeZone, currency, region, measurementSystem }),
    [language, timeZone, currency, region, measurementSystem],
  );
}

/** Geçerli dilin antd, Ant Design X ve Day.js nesneleri. */
export function useLocaleBundle(): LocaleBundle {
  return localeBundle(useLanguage());
}
