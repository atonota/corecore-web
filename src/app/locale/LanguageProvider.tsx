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
import { matchLocale, type LocaleTag } from './language';
import { LanguageContext, calendarCountry, type LanguageState } from './language-context';
import {
  isLocaleBundleReady,
  loadLocaleBundle,
  localeBundle,
  subscribeLocaleBundles,
} from './locale-map';
import { readContentLanguage, readFormatPreferences, samePreferences } from './preferences';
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
import { onCatalogRevalidate } from './messages/remote-catalog';
import { setActiveCountry } from './number-format';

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

/** The chosen language with the BCP 47 tag it was asked for. Text and `<html lang>` change together. */
type ChosenLanguage = DocumentLanguage & { tag: string };

/**
 * Keeps the regional tag only from the choice that gave the shown language. Example: `tr-CY` for `tr-TR`.
 * A skipped choice, such as `de-DE`, must not ask the server for its text catalogue.
 */
const chosen = (
  next: DocumentLanguage,
  ...choices: readonly (string | null | undefined)[]
): ChosenLanguage => ({
  ...next,
  tag: normalizeRequestedTag(
    choices.find((raw) => matchLocale(raw) === next.locale),
    next.locale,
  ),
});

/** Keeps the old object when nothing changes, so the screen does not render again. */
const keepSame = (next: ChosenLanguage) => (prev: ChosenLanguage) =>
  prev.tag === next.tag &&
  prev.locale === next.locale &&
  prev.language === next.language &&
  prev.lang === next.lang &&
  prev.dir === next.dir
    ? prev
    : next;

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
  initialTerms = null,
  catalogSource: propCatalogSource,
  includeModules = true,
  deferCatalogLoad = false,
  renderBeforeText = false,
  allowPseudo = PSEUDO_ALLOWED,
  children,
}: {
  /** Initial content language (CW-P9). Without it, record text uses the UI language. */
  initialContentLanguage?: string | null | undefined;
  initialLanguage?: string | null | undefined;
  /** Initial time zone and currency. Tests pass them in here. */
  initialFormatting?: SiteFormatting | undefined;
  /** Initial tenant terminology overrides. */
  initialTerms?: TenantTerms | null | undefined;
  /** Remote source for versioned message catalogues. Inherits from parent context when omitted. */
  catalogSource?: CatalogRemoteSource | null | undefined;
  /** Signed-out screens only need shared control and language labels. */
  includeModules?: boolean;
  /** Defers loading the bundled language chunk until session language discovery completes. */
  deferCatalogLoad?: boolean | undefined;
  /** Renders the children before the first text arrives. Then `TextGate` must guard each screen. */
  renderBeforeText?: boolean | undefined;
  /** Accepts the right-to-left pseudo language. Defaults to true only in the e2e build. */
  allowPseudo?: boolean | undefined;
  children: ReactNode;
}) {
  const parentContext = useContext(LanguageContext);
  const [resolved, setResolved] = useState<ChosenLanguage>(() =>
    chosen(resolveDocumentLanguage(initialLanguage, { allowPseudo }), initialLanguage),
  );
  const urlPseudo = import.meta.env.MODE === 'e2e' ? activePseudoLocale : null;
  // Each language's text is its own chunk (CW-P19). The screen keeps the old language until the new
  // text is in memory. So no screen ever shows a message key, and text read outside a hook is right.
  const targetCatalog = includeModules ? resolved.locale : localeBundle(resolved.language).intl;
  const catalogReady = useSyncExternalStore(subscribeCatalog, () =>
    isCatalogReady(targetCatalog, includeModules),
  );
  // The antd and Day.js chunk of the tag (CW-P6). Controls must not show the old language's words.
  const bundleReady = useSyncExternalStore(subscribeLocaleBundles, () =>
    isLocaleBundleReady(resolved.locale),
  );
  const targetReady = catalogReady && bundleReady;
  const [shown, setShown] = useState(resolved);
  if (targetReady && shown !== resolved) setShown(resolved);
  const textReady =
    isCatalogReady(includeModules ? shown.locale : shown.language, includeModules) &&
    isLocaleBundleReady(shown.locale);
  const [opened, setOpened] = useState(textReady);
  if (textReady && !opened) setOpened(true);
  // The catalogue whose chunk did not arrive. Choosing a language clears it, so the load starts again.
  const [failedCatalog, setFailedCatalog] = useState<string>();
  const catalogKey = includeModules ? targetCatalog : `base:${targetCatalog}`;
  const failedLanguage =
    failedCatalog === catalogKey && !targetReady ? resolved.language : undefined;
  const { locale, language, tag: requestedTag } = shown;
  const lang = urlPseudo ? urlPseudo.tag : shown.lang;
  const dir = urlPseudo ? urlPseudo.dir : shown.dir;
  const [formatting, setFormattingState] = useState<SiteFormatting>(() => initialFormatting ?? {});
  // The `-u-` keywords are a separate axis. Example: `en-GB-u-hc-h12` keeps `en-GB` and adds `h12`.
  const [tagPreferences, setPreferences] = useState(() => readFormatPreferences(initialLanguage));
  const preferences = formatting.preferences ?? tagPreferences;
  const [contentLanguage, setContentLanguageState] = useState(() =>
    readContentLanguage(initialContentLanguage),
  );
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

  // Tenant terms are written for one language. German terms must not enter an English screen.
  const knownTerms = terms ?? parentContext.terms;
  const effectiveTerms =
    knownTerms && matchLocale(knownTerms.language) === locale ? knownTerms : null;

  // The functions stay stable. Boot data is not re-requested when the language changes.
  const setLanguage = useCallback<LanguageState['setLanguage']>(
    (raw, tenant) => {
      const nextPreferences = readFormatPreferences(raw);
      setPreferences((prev) => (samePreferences(prev, nextPreferences) ? prev : nextPreferences));
      const next = resolveDocumentLanguage(raw, { allowPseudo, tenant });
      setResolved(keepSame(chosen(next, raw, tenant)));
      setFailedCatalog(undefined);
    },
    [allowPseudo],
  );
  const applyLocale = useCallback<LanguageState['applyLocale']>((nextLocale: LocaleTag) => {
    setResolved(keepSame(chosen(documentLanguageFromLocale(nextLocale), nextLocale)));
    setFailedCatalog(undefined);
  }, []);
  const setFormatting = useCallback<LanguageState['setFormatting']>(
    (next) =>
      setFormattingState((prev) =>
        prev.time_zone === next.time_zone &&
        prev.currency === next.currency &&
        prev.region === next.region &&
        prev.country_code === next.country_code &&
        prev.measurement_system === next.measurement_system &&
        prev.name_order === next.name_order &&
        prev.phone_format === next.phone_format &&
        prev.trend_colors?.increase === next.trend_colors?.increase &&
        prev.trend_colors?.decrease === next.trend_colors?.decrease &&
        samePreferences(prev.preferences ?? {}, next.preferences ?? {}) &&
        prev.country === next.country
          ? prev
          : next,
      ),
    [],
  );
  const setContentLanguage = useCallback<LanguageState['setContentLanguage']>(
    (raw) => setContentLanguageState(readContentLanguage(raw)),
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

  const { country } = formatting;
  const calendar = calendarCountry(locale, formatting);
  useEffect(() => calendar.applyPaperSize(), [calendar]);

  // Sync active tenant terms and site URL to the module-level store for non-hook callers.
  useEffect(() => {
    setActiveTenantTerms(effectiveTerms);
  }, [effectiveTerms]);

  useEffect(() => {
    setActiveCatalogSiteUrl(effectiveCatalogSource?.siteUrl);
  }, [effectiveCatalogSource]);

  // Load only the selected language's bundled chunk once session language discovery settles.
  useEffect(() => {
    if (deferCatalogLoad || failedCatalog === catalogKey) return;
    loadBundledCatalog(targetCatalog, includeModules).catch(() => setFailedCatalog(catalogKey));
  }, [targetCatalog, deferCatalogLoad, includeModules, failedCatalog, catalogKey]);

  useEffect(() => {
    if (failedCatalog === catalogKey) return;
    loadLocaleBundle(resolved.locale).catch(() => setFailedCatalog(catalogKey));
  }, [resolved.locale, failedCatalog, catalogKey]);

  // Fetch and revalidate the server's versioned catalogue bundle (with ETag / If-None-Match).
  const syncTargetLocale = resolved.tag;
  useEffect(() => {
    if (deferCatalogLoad || !effectiveCatalogSource) return undefined;
    const ctrl = new AbortController();
    const revalidate = () => {
      if (ctrl.signal.aborted) return;
      void syncServerCatalog(effectiveCatalogSource, syncTargetLocale, { signal: ctrl.signal });
    };
    revalidate();

    const stopListening = onCatalogRevalidate(revalidate);
    window.addEventListener('focus', revalidate);
    window.addEventListener('online', revalidate);
    return () => {
      ctrl.abort();
      stopListening();
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('online', revalidate);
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
      preferences,
      contentLanguage,
      setContentLanguage,
      terms: effectiveTerms,
      setTerms,
      catalogSource: effectiveCatalogSource,
      setCatalogSource,
      textReady: opened && textReady,
      failedLanguage,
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
      preferences,
      contentLanguage,
      setContentLanguage,
      effectiveTerms,
      setTerms,
      effectiveCatalogSource,
      setCatalogSource,
      opened,
      textReady,
      failedLanguage,
    ],
  );
  // Written before paint, so the screen reader never meets the old language.
  useLayoutEffect(() => {
    applyDocumentLanguage({ lang, dir });
  }, [lang, dir]);
  // The format locale (CW-P22). `lang` follows the text catalogue, so Russian still writes English.
  // This attribute tells the format locale apart, for browser tests and support.
  useLayoutEffect(() => {
    document.documentElement.dataset['locale'] = locale;
  }, [locale]);
  // The Day.js locale is a global setting. It is set before children render,
  // so the date picker gets the right language on first render.
  // Repeating the call with the same language changes nothing.
  dayjs.locale(localeBundle(locale, calendar).dayjs);
  setActiveCountry(country);
  return (
    <LanguageContext.Provider value={value}>
      {opened || renderBeforeText ? children : null}
    </LanguageContext.Provider>
  );
}
