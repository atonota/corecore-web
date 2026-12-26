import dayjs from 'dayjs';
import { useCallback, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

import {
  applyDocumentLanguage,
  documentLanguageFromLocale,
  resolveDocumentLanguage,
  type DocumentLanguage,
} from './document-language';
import type { SiteFormatting } from './format';
import type { LocaleTag } from './language';
import { LanguageContext, type LanguageState } from './language-context';
import { localeBundle } from './locale-map';
import { activePseudoLocale } from './messages';
import { readContentLanguage, readFormatPreferences, samePreferences } from './preferences';

/** The pseudo language is accepted only in the e2e build. The condition is constant at build time. */
const PSEUDO_ALLOWED = import.meta.env.MODE === 'e2e';

/**
 * The app's single language context. The language comes from the user language in the boot data.
 * Before sign-in the language is the fallback language.
 * `<html lang>` and `<html dir>` follow the language (IC-14). A language change only changes the
 * visible words: the tree is not remounted, so form drafts stay.
 */
export function LanguageProvider({
  initialLanguage,
  initialFormatting,
  initialContentLanguage,
  allowPseudo = PSEUDO_ALLOWED,
  children,
}: {
  /** Initial content language (CW-P9). Without it, record text uses the UI language. */
  initialContentLanguage?: string | null | undefined;
  initialLanguage?: string | null | undefined;
  /** Initial time zone and currency. Tests pass them in here. */
  initialFormatting?: SiteFormatting | undefined;
  /** Accepts the right-to-left pseudo language. Defaults to true only in the e2e build. */
  allowPseudo?: boolean | undefined;
  children: ReactNode;
}) {
  const [resolved, setResolved] = useState<DocumentLanguage>(() =>
    resolveDocumentLanguage(initialLanguage, { allowPseudo }),
  );
  const urlPseudo = import.meta.env.MODE === 'e2e' ? activePseudoLocale : null;
  const { locale, language } = resolved;
  const lang = urlPseudo ? urlPseudo.tag : resolved.lang;
  const dir = urlPseudo ? urlPseudo.dir : resolved.dir;
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  // The `-u-` keywords are a separate axis. Example: `en-GB-u-hc-h12` keeps `en-GB` and adds `h12`.
  const [preferences, setPreferences] = useState(() => readFormatPreferences(initialLanguage));
  const [contentLanguage, setContentLanguageState] = useState(() =>
    readContentLanguage(initialContentLanguage),
  );
  // The functions stay stable. Boot data is not re-requested when the language changes.
  const setLanguage = useCallback<LanguageState['setLanguage']>(
    (raw, tenant) => {
      const nextPreferences = readFormatPreferences(raw);
      setPreferences((prev) => (samePreferences(prev, nextPreferences) ? prev : nextPreferences));
      const next = resolveDocumentLanguage(raw, { allowPseudo, tenant });
      setResolved((prev) =>
        prev.locale === next.locale &&
        prev.language === next.language &&
        prev.lang === next.lang &&
        prev.dir === next.dir
          ? prev
          : next,
      );
    },
    [allowPseudo],
  );
  const applyLocale = useCallback<LanguageState['applyLocale']>((nextLocale: LocaleTag) => {
    const next = documentLanguageFromLocale(nextLocale);
    setResolved((prev) =>
      prev.locale === next.locale &&
      prev.language === next.language &&
      prev.lang === next.lang &&
      prev.dir === next.dir
        ? prev
        : next,
    );
  }, []);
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
  const setContentLanguage = useCallback<LanguageState['setContentLanguage']>(
    (raw) => setContentLanguageState(readContentLanguage(raw)),
    [],
  );
  const value = useMemo<LanguageState>(
    () => ({
      locale,
      language,
      dir,
      setLanguage,
      applyLocale,
      formatting,
      setFormatting,
      preferences,
      contentLanguage,
      setContentLanguage,
    }),
    [
      locale,
      language,
      dir,
      setLanguage,
      applyLocale,
      formatting,
      setFormatting,
      preferences,
      contentLanguage,
      setContentLanguage,
    ],
  );
  // Written before paint, so the screen reader never meets the old language.
  useLayoutEffect(() => {
    applyDocumentLanguage({ lang, dir });
  }, [lang, dir]);
  // The Day.js locale is a global setting. It is set before children render,
  // so the date picker gets the right language on first render.
  // Repeating the call with the same language changes nothing.
  dayjs.locale(localeBundle(locale).dayjs);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
