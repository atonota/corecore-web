import dayjs from 'dayjs';
import { useCallback, useMemo, useState, type ReactNode } from 'react';

import { type SiteFormatting } from './format';
import { LanguageContext, type LanguageState } from './language-context';
import { resolveLanguage, type AppLanguage } from './language';
import { localeBundle } from './locale-map';

/**
 * The application's single language context. The language comes from the user language in the boot data.
 * Before sign-in, the language is the fallback language.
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
  const [language, setResolved] = useState<AppLanguage>(() => resolveLanguage(initialLanguage));
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  // The functions stay stable. Boot data is not re-requested when the language changes.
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
  // The Day.js locale is a global setting. It is set before children render, so the date picker gets the right locale on first render.
  // Repeating the call with the same locale does not change the result.
  dayjs.locale(localeBundle(language).dayjs);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
