import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  applyDocumentLanguage,
  documentLanguageFromLocale,
  resolveDocumentLanguage,
  type DocumentLanguage,
  type TextDirection,
} from './document-language';
import type { SiteFormatting } from './format';
import type { LocaleTag } from './language';
import { LanguageContext, type LanguageState } from './language-context';
import {
  applyDayjsLocale,
  isLocaleBundleLoaded,
  loadLocaleBundle,
  localeBundle,
} from './locale-map';
import {
  applyPrintPageSize,
  firstDayOfWeek,
  printPageSize,
  type PrintPageSize,
  type WeekStartDay,
} from './market';
import { activePseudoLocale } from './messages';

/** The pseudo language is accepted only in the e2e build. The condition is constant at build time. */
const PSEUDO_ALLOWED = import.meta.env.MODE === 'e2e';

interface ActiveProviderEntry {
  depth: number;
  lang: string;
  dir: TextDirection;
  pageSize: PrintPageSize;
  locale: LocaleTag;
  weekStart: WeekStartDay;
}

/**
 * Tracks mounted `LanguageProvider` instances by depth so an isolated inner demo provider
 * (such as `/_demo/locale`) is never overwritten by an outer shell provider.
 */
const mountedProviders = new Map<symbol, ActiveProviderEntry>();

function deepestEntry(): ActiveProviderEntry | undefined {
  let best: ActiveProviderEntry | undefined;
  for (const entry of mountedProviders.values()) {
    if (!best || entry.depth >= best.depth) best = entry;
  }
  return best;
}

function syncGlobalDocumentAndDayjs(): void {
  const active = deepestEntry();
  if (!active) return;
  applyDocumentLanguage({ lang: active.lang, dir: active.dir });
  applyPrintPageSize(active.pageSize);
  applyDayjsLocale(active.locale, active.weekStart);
}

/**
 * The app's single language context. The language comes from the user language in the boot data.
 * Before sign-in the language is the fallback language.
 * `<html lang>`, `<html dir>` and `@page { size: ...; }` follow the language and region (IC-14, CW-P6).
 * Only the active locale's antd and Day.js chunk downloads. A language change only changes the
 * visible words: the tree is not remounted, so form drafts stay.
 */
export function LanguageProvider({
  initialLanguage,
  initialFormatting,
  allowPseudo = PSEUDO_ALLOWED,
  children,
}: {
  initialLanguage?: string | null | undefined;
  /** Initial time zone, currency and region. Tests pass them in here. */
  initialFormatting?: SiteFormatting | undefined;
  /** Accepts the right-to-left pseudo language. Defaults to true only in the e2e build. */
  allowPseudo?: boolean | undefined;
  children: ReactNode;
}) {
  const parent = useContext(LanguageContext);
  const depth = (parent.depth ?? 0) + 1;
  const [instanceId] = useState(() => Symbol('LanguageProvider'));

  const [resolved, setResolved] = useState<DocumentLanguage>(() =>
    resolveDocumentLanguage(initialLanguage, { allowPseudo }),
  );
  const urlPseudo = import.meta.env.MODE === 'e2e' ? activePseudoLocale : null;
  const { locale, language } = resolved;
  const lang = urlPseudo ? urlPseudo.tag : resolved.lang;
  const dir = urlPseudo ? urlPseudo.dir : resolved.dir;
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  const [bundleRevision, setBundleRevision] = useState(0);
  const weekStart = firstDayOfWeek({ region: formatting.region, locale });
  const pageSize = printPageSize({ region: formatting.region });

  const updateResolved = (next: DocumentLanguage) =>
    setResolved((prev) =>
      prev.locale === next.locale && prev.lang === next.lang && prev.dir === next.dir ? prev : next,
    );

  // The functions stay stable. Boot data is not re-requested when the language changes.
  const setLanguage = useCallback<LanguageState['setLanguage']>(
    (raw, tenant) => updateResolved(resolveDocumentLanguage(raw, { allowPseudo, tenant })),
    [allowPseudo],
  );
  const applyLocale = useCallback<LanguageState['applyLocale']>(
    (nextLocale: LocaleTag) => updateResolved(documentLanguageFromLocale(nextLocale)),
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

  // Set Day.js locale synchronously before children render when no deeper provider is mounted.
  const currentDeepest = deepestEntry();
  if (!currentDeepest || depth >= currentDeepest.depth) {
    applyDayjsLocale(locale, weekStart);
  }

  useEffect(() => {
    const activeEntry = deepestEntry();
    if (activeEntry && activeEntry.depth > depth) return;
    if (isLocaleBundleLoaded(locale)) {
      syncGlobalDocumentAndDayjs();
      return;
    }
    let active = true;
    void loadLocaleBundle(locale, { region: formatting.region }).then(
      () => {
        if (!active) return;
        syncGlobalDocumentAndDayjs();
        setBundleRevision((n) => n + 1);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [depth, locale, formatting.region, weekStart]);

  const bundle = useMemo(() => {
    void bundleRevision;
    return localeBundle(locale, { region: formatting.region });
  }, [locale, formatting.region, bundleRevision]);

  const value = useMemo<LanguageState>(
    () => ({
      locale,
      language,
      dir,
      setLanguage,
      applyLocale,
      formatting,
      setFormatting,
      bundle,
      depth,
    }),
    [locale, language, dir, setLanguage, applyLocale, formatting, setFormatting, bundle, depth],
  );

  // Written before paint, so the screen reader never meets the old language.
  useLayoutEffect(() => {
    mountedProviders.set(instanceId, { depth, lang, dir, pageSize, locale, weekStart });
    syncGlobalDocumentAndDayjs();
  }, [depth, instanceId, lang, dir, pageSize, locale, weekStart]);

  useLayoutEffect(() => {
    return () => {
      mountedProviders.delete(instanceId);
      syncGlobalDocumentAndDayjs();
    };
  }, [instanceId]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
