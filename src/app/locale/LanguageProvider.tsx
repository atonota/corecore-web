import dayjs from 'dayjs';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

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
import {
  activePseudoLocale,
  isCatalogReady,
  loadBundledCatalog,
  setActiveCatalogSiteUrl,
  setActiveTenantTerms,
  subscribeCatalog,
  syncServerCatalog,
  type CatalogRemoteSource,
  type TenantTerms,
} from './messages';
import { CATALOG_BROADCAST_CHANNEL, CATALOG_REVALIDATE_EVENT } from './messages/remote-catalog';

/** The pseudo language is accepted only in the e2e build. The condition is constant at build time. */
const PSEUDO_ALLOWED = import.meta.env.MODE === 'e2e';
const BCP47_TAG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})+$/;

function normalizeRequestedTag(raw: string | null | undefined, fallback: LocaleTag): string {
  const cleaned = (raw ?? '').trim().replace(/_/g, '-');
  if (BCP47_TAG.test(cleaned)) {
    const [lang = '', ...rest] = cleaned.split('-');
    const formattedRest = rest.map((part) => (part.length === 2 ? part.toUpperCase() : part));
    return [lang.toLowerCase(), ...formattedRest].join('-');
  }
  return fallback;
}

/**
 * The app's single language context. The language comes from the user language in the boot data.
 * Before sign-in the language is the fallback language.
 * `<html lang>` and `<html dir>` follow the language (IC-14). A language change only changes the
 * visible words: the tree is not remounted, so form drafts stay.
 */
export function LanguageProvider({
  initialLanguage,
  initialFormatting,
  initialTerms = null,
  catalogSource: propCatalogSource,
  deferCatalogLoad = false,
  allowPseudo = PSEUDO_ALLOWED,
  children,
}: {
  initialLanguage?: string | null | undefined;
  /** Initial time zone and currency. Tests pass them in here. */
  initialFormatting?: SiteFormatting | undefined;
  /** Initial tenant terminology overrides. */
  initialTerms?: TenantTerms | null | undefined;
  /** Remote source for versioned message catalogues. Inherits from parent context when omitted. */
  catalogSource?: CatalogRemoteSource | null | undefined;
  /** Defers loading the bundled language chunk until session language discovery completes. */
  deferCatalogLoad?: boolean | undefined;
  /** Accepts the right-to-left pseudo language. Defaults to true only in the e2e build. */
  allowPseudo?: boolean | undefined;
  children: ReactNode;
}) {
  const parentContext = useContext(LanguageContext);
  const [resolved, setResolved] = useState<DocumentLanguage>(() =>
    resolveDocumentLanguage(initialLanguage, { allowPseudo }),
  );
  const [requestedTag, setRequestedTag] = useState<string>(() =>
    normalizeRequestedTag(
      initialLanguage,
      resolveDocumentLanguage(initialLanguage, { allowPseudo }).locale,
    ),
  );
  const urlPseudo = import.meta.env.MODE === 'e2e' ? activePseudoLocale : null;
  // Each language's text is its own chunk (CW-P19). The screen keeps the old language until the new
  // text is in memory. So no screen ever shows a message key, and text read outside a hook is right.
  const targetCatalog = localeBundle(resolved.language).intl;
  const targetReady = useSyncExternalStore(subscribeCatalog, () => isCatalogReady(targetCatalog));
  const [shown, setShown] = useState(resolved);
  if (targetReady && shown !== resolved) setShown(resolved);
  const textReady = isCatalogReady(shown.language) && !deferCatalogLoad;
  const [opened, setOpened] = useState(textReady);
  if (textReady && !opened) setOpened(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  if (loadError && !opened) throw loadError;
  const { locale, language } = shown;
  const lang = urlPseudo ? urlPseudo.tag : shown.lang;
  const dir = urlPseudo ? urlPseudo.dir : shown.dir;
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  const [terms, setTermsState] = useState<TenantTerms | null>(() => initialTerms ?? null);
  const [dynamicCatalogSource, setDynamicCatalogSource] = useState<
    CatalogRemoteSource | null | undefined
  >(undefined);

  const effectiveCatalogSource =
    propCatalogSource !== undefined
      ? propCatalogSource
      : dynamicCatalogSource !== undefined
        ? dynamicCatalogSource
        : parentContext.catalogSource;

  const effectiveTerms = terms ?? parentContext.terms;

  // The functions stay stable. Boot data is not re-requested when the language changes.
  const setLanguage = useCallback<LanguageState['setLanguage']>(
    (raw, tenant) => {
      const next = resolveDocumentLanguage(raw, { allowPseudo, tenant });
      setResolved((prev) =>
        prev.locale === next.locale &&
        prev.language === next.language &&
        prev.lang === next.lang &&
        prev.dir === next.dir
          ? prev
          : next,
      );
      setRequestedTag(normalizeRequestedTag(raw ?? tenant, next.locale));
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
    setRequestedTag(next.locale);
  }, []);
  const setFormatting = useCallback<LanguageState['setFormatting']>(
    (next) =>
      setFormattingState((prev) =>
        prev.time_zone === next.time_zone &&
        prev.currency === next.currency &&
        prev.region === next.region &&
        prev.measurement_system === next.measurement_system &&
        prev.trend_colors?.increase === next.trend_colors?.increase &&
        prev.trend_colors?.decrease === next.trend_colors?.decrease
          ? prev
          : next,
      ),
    [],
  );
  const setTerms = useCallback<LanguageState['setTerms']>((next) => {
    setTermsState((prev) => {
      if (prev === next) return prev;
      if (
        prev !== null &&
        next !== null &&
        prev.version === next.version &&
        prev.language === next.language &&
        prev.overrides.length === next.overrides.length
      ) {
        return prev;
      }
      return next;
    });
  }, []);
  const setCatalogSource = useCallback<LanguageState['setCatalogSource']>((next) => {
    setDynamicCatalogSource((prev) =>
      prev?.siteUrl === next?.siteUrl && prev?.credentials === next?.credentials ? prev : next,
    );
  }, []);

  // Sync active tenant terms and site URL to the module-level store for non-hook callers.
  useEffect(() => {
    setActiveTenantTerms(effectiveTerms);
  }, [effectiveTerms]);

  useEffect(() => {
    setActiveCatalogSiteUrl(effectiveCatalogSource?.siteUrl);
  }, [effectiveCatalogSource]);

  // Load only the selected language's bundled chunk once session language discovery settles.
  useEffect(() => {
    if (deferCatalogLoad) return;
    loadBundledCatalog(targetCatalog).catch(setLoadError);
  }, [targetCatalog, deferCatalogLoad]);

  // Fetch and revalidate the server's versioned catalogue bundle (with ETag / If-None-Match).
  const syncTargetLocale = requestedTag || targetCatalog;
  useEffect(() => {
    if (deferCatalogLoad || !effectiveCatalogSource) return undefined;
    const ctrl = new AbortController();
    const revalidate = () => {
      if (ctrl.signal.aborted) return;
      void syncServerCatalog(effectiveCatalogSource, syncTargetLocale, { signal: ctrl.signal });
    };
    revalidate();

    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') revalidate();
    };
    const onFocusOrEvent = () => revalidate();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocusOrEvent);
    window.addEventListener('online', onFocusOrEvent);
    window.addEventListener(CATALOG_REVALIDATE_EVENT, onFocusOrEvent);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel === 'function') {
      try {
        channel = new BroadcastChannel(CATALOG_BROADCAST_CHANNEL);
        channel.onmessage = () => revalidate();
      } catch {
        channel = null;
      }
    }

    return () => {
      ctrl.abort();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocusOrEvent);
      window.removeEventListener('online', onFocusOrEvent);
      window.removeEventListener(CATALOG_REVALIDATE_EVENT, onFocusOrEvent);
      channel?.close();
    };
  }, [deferCatalogLoad, effectiveCatalogSource, syncTargetLocale]);

  const value = useMemo<LanguageState>(
    () => ({
      locale,
      requestedTag,
      language,
      dir,
      setLanguage,
      applyLocale,
      formatting,
      setFormatting,
      terms: effectiveTerms,
      setTerms,
      catalogSource: effectiveCatalogSource,
      setCatalogSource,
      textReady: opened,
    }),
    [
      locale,
      requestedTag,
      language,
      dir,
      setLanguage,
      applyLocale,
      formatting,
      setFormatting,
      effectiveTerms,
      setTerms,
      effectiveCatalogSource,
      setCatalogSource,
      opened,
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
  return (
    <LanguageContext.Provider value={value}>
      {opened || deferCatalogLoad ? children : null}
    </LanguageContext.Provider>
  );
}
