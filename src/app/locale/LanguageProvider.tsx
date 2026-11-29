import dayjs from 'dayjs';
import { useCallback, useMemo, useState, type ReactNode } from 'react';

import { type SiteFormatting } from './format';
import { LanguageContext, type LanguageState } from './language-context';
import { resolveLanguage, type AppLanguage } from './language';
import { localeBundle } from './locale-map';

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
  /** Başlangıç saat dilimi ve para birimi. Testler buradan verir. */
  initialFormatting?: SiteFormatting | undefined;
  children: ReactNode;
}) {
  const [language, setResolved] = useState<AppLanguage>(() => resolveLanguage(initialLanguage));
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  // İşlevler sabit kalır. Dil değişince açılış verisi yeniden istenmez.
  const setLanguage = useCallback<LanguageState['setLanguage']>(
    (raw) => setResolved(resolveLanguage(raw)),
    [],
  );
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
    () => ({ language, setLanguage, formatting, setFormatting }),
    [language, setLanguage, formatting, setFormatting],
  );
  // Day.js dili genel bir ayardır. Çocuklar çizilmeden önce kurulur; tarih seçici ilk çizimde doğru dili alır.
  // Çağrı aynı dille tekrarlansa da sonuç değişmez.
  dayjs.locale(localeBundle(language).dayjs);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
