import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { SiteFormatting } from './format';
import { LanguageContext, type LanguageState } from './language-context';
import { catalogLanguage, resolveLocale, type LocaleTag } from './language';
import { localeBundle } from './locale-map';
import { hasPseudoLocale } from './messages';

/**
 * Uygulamanın tek dil bağlamı. Dil, açılış verisindeki kullanıcı dilinden gelir.
 * Oturum açılmadan önce dil yedek dildir.
 */
export function LanguageProvider({
  initialLanguage,
  initialFormatting,
  children,
}: {
  initialLanguage?: string | null | undefined;
  /** Initial time zone and currency. Tests pass them in here. */
  initialFormatting?: SiteFormatting | undefined;
  children: ReactNode;
}) {
  const [locale, setLocale] = useState<LocaleTag>(() => resolveLocale(initialLanguage));
  const language = catalogLanguage(locale);
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  // The functions stay stable. Boot data is not re-requested when the language changes.
  const setLanguage = useCallback<LanguageState['setLanguage']>(
    (raw, tenant) => setLocale(resolveLocale(raw, tenant)),
    [],
  );
  const applyLocale = useCallback<LanguageState['applyLocale']>((next) => setLocale(next), []);
  const setFormatting = useCallback<LanguageState['setFormatting']>(
    (next) =>
      setFormattingState((prev) =>
        prev.time_zone === next.time_zone &&
        prev.currency === next.currency &&
        prev.region === next.region &&
        prev.measurement_system === next.measurement_system
          ? prev
          : next,
      ),
    [],
  );
  const value = useMemo<LanguageState>(
    () => ({ locale, language, setLanguage, applyLocale, formatting, setFormatting }),
    [locale, language, setLanguage, applyLocale, formatting, setFormatting],
  );
  // IC-14: sayfa dili metin kataloğunu izler. Sunulan bütün diller soldan sağa yazılır.
  // Durum değişimi sayfayı yeniden yüklemez ve ağacı yeniden kurmaz. Formlar ve taslaklar kalır.
  useEffect(() => {
    if (import.meta.env.MODE === 'e2e' && hasPseudoLocale) return;
    document.documentElement.lang = language;
    document.documentElement.dir = 'ltr';
  }, [language]);
  // Day.js dili genel bir ayardır. Çocuklar çizilmeden önce kurulur; tarih seçici ilk çizimde doğru dili alır.
  // Çağrı aynı dille tekrarlansa da sonuç değişmez.
  dayjs.locale(localeBundle(locale).dayjs);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
