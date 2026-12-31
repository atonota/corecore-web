import { useCallback, useSyncExternalStore } from 'react';

import {
  FALLBACK_LANGUAGE,
  FINNISH_TEST_TAG,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
} from '../language';
import {
  useCatalogSiteUrl,
  useLanguage,
  useLocale,
  useRequestedLocaleTag,
  useTenantTerms,
} from '../language-context';
import { localeBundle } from '../locale-map';

import { CRITICAL_MESSAGES, criticalKeys } from './critical';
import type { MessageKey } from './en-GB';
import {
  formatMessage,
  messageArguments,
  MessageFormatError,
  type Catalog,
  type MessageValues,
} from './format-message';
import {
  createMissingKeyLog,
  startMissingKeyReporter as listenForPageClose,
  type MissingKeyReporterOptions,
} from './missing-keys';
import { startPseudoLocale } from './pseudo-runtime';
import {
  clearCatalogErrors,
  clearServerBundles,
  fetchVersionedCatalog,
  getCachedServerBundle,
  getCatalogErrors,
  type CatalogErrorRecord,
  type CatalogRemoteSource,
} from './remote-catalog';
import {
  applyTenantTerms,
  applyTermsToRecord,
  deriveBilingualGlossary,
  readBootTerms,
  type TenantTerms,
  type TermOverride,
} from './tenant-terms';
import {
  getTranslationDraft,
  markMessageWithKey,
  useTranslateModeSnapshot,
} from './translate-mode';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
export { MISSING_KEYS_PATH, createMissingKeyLog } from './missing-keys';
export type { MissingKeyEntry, MissingKeyLog, MissingKeyReporterOptions } from './missing-keys';
export {
  applyTenantTerms,
  applyTermsToRecord,
  clearCatalogErrors,
  deriveBilingualGlossary,
  getCatalogErrors,
  readBootTerms,
  type CatalogErrorRecord,
  type CatalogRemoteSource,
  type TenantTerms,
  type TermOverride,
};

/**
 * A catalogue's name is the language's `Intl` tag. The tag is written in `locale-map.ts`.
 * The `en` language is British English, so its catalogue is `en-GB`. The `tr` catalogue is `tr-TR`.
 */
const catalogOf = (language: AppLanguage) => localeBundle(language).intl;

/**
 * Source catalogue: the fallback language's catalogue (`en-GB`).
 * Its text is shown when a translation is missing.
 */
export const SOURCE_CATALOG = catalogOf(FALLBACK_LANGUAGE);
const TR_CATALOG = catalogOf('tr');

/**
 * Per-language dynamic chunk loaders. Each language catalogue is split into its own chunk so only
 * the selected language downloads on initial open.
 */
/**
 * Demo page texts load only outside the production build (CW-P2). The value is fixed at build time,
 * so the production bundle has no demo chunk.
 */
const DEMO_TEXT = import.meta.env.MODE !== 'production';

const BUNDLED_LOADERS: Readonly<Record<string, () => Promise<Catalog<MessageKey>>>> = {
  [SOURCE_CATALOG]: () =>
    Promise.all([import('./en-GB'), DEMO_TEXT ? import('./demo-en-GB') : null]).then(([m, demo]) =>
      demo ? { ...m.enGB, ...demo.demoEnGB } : m.enGB,
    ),
  ...(import.meta.env.MODE === 'e2e'
    ? {
        [FINNISH_TEST_TAG]: async () => {
          const { finnishCatalog } = await import('./e2e-catalogs');
          return finnishCatalog(await loadBundledCatalog(SOURCE_CATALOG));
        },
      }
    : {}),
  [TR_CATALOG]: () =>
    Promise.all([import('./tr'), DEMO_TEXT ? import('./demo-tr') : null]).then(([m, demo]) =>
      demo ? { ...m.tr, ...demo.demoTr } : m.tr,
    ),
};

const BASE_LOADERS: typeof BUNDLED_LOADERS = {
  [SOURCE_CATALOG]: () => import('./base-en-GB').then((m) => m.base),
  [TR_CATALOG]: () => import('./base-tr').then((m) => m.base),
};
const fullCatalogs = new Set<string>();
const bundledCatalogs: Record<string, Catalog<MessageKey>> = {};
const bundledPromises = new Map<string, Promise<Catalog<MessageKey>>>();

/** Product catalogues loaded in memory. Keys are the catalogue names (`en-GB`, `tr-TR`). */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = bundledCatalogs;

let revision = 0;
const listeners = new Set<() => void>();

function notifyCatalogListeners(): void {
  revision += 1;
  for (const listener of listeners) listener();
}

/** Tells the listener when a catalogue chunk or a server bundle arrives. */
export function subscribeCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCatalogSnapshot(): number {
  return revision;
}

let activeTenantTerms: TenantTerms | null = null;
let activeSiteUrl: string | undefined;

export function setActiveTenantTerms(terms: TenantTerms | null): void {
  if (
    activeTenantTerms === terms ||
    (activeTenantTerms !== null &&
      terms !== null &&
      activeTenantTerms.version === terms.version &&
      activeTenantTerms.language === terms.language &&
      activeTenantTerms.overrides.length === terms.overrides.length)
  ) {
    return;
  }
  activeTenantTerms = terms;
  notifyCatalogListeners();
}

export function getActiveTenantTerms(): TenantTerms | null {
  return activeTenantTerms;
}

export function setActiveCatalogSiteUrl(siteUrl: string | undefined): void {
  if (activeSiteUrl === siteUrl) return;
  if (activeSiteUrl) {
    missingKeys.clear();
    recent.clear();
  }
  activeSiteUrl = siteUrl;
}

/**
 * Catalogue name of an open language. Example: `tr` gives `tr-TR`, `en-GB` gives `en-GB`.
 * A language the UI does not support has no catalogue. The release gate uses this (`critical.ts`).
 */
export function catalogNameFor(locale: string): string | undefined {
  if (locale in BUNDLED_LOADERS) return locale;
  const base = locale.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  const language = SUPPORTED_LANGUAGES.find((supported) => supported === base);
  return language ? catalogOf(language) : undefined;
}

/** True when the language's own text chunk is in memory. A screen opens only after this. */
export function isCatalogReady(localeOrLanguage: string, includeModules = true): boolean {
  const name = catalogNameFor(localeOrLanguage);
  return (
    name === undefined ||
    (includeModules ? fullCatalogs.has(name) : bundledCatalogs[name] !== undefined)
  );
}

/**
 * Loads the bundled chunk for a single language or locale tag. In-flight loads share one promise.
 */
export async function loadBundledCatalog(
  localeOrLanguage: string,
  includeModules = true,
): Promise<Catalog<MessageKey> | undefined> {
  const name = catalogNameFor(localeOrLanguage);
  if (!name) return undefined;
  const existing = bundledCatalogs[name];
  if (existing && (!includeModules || fullCatalogs.has(name))) return existing;
  const cacheKey = includeModules ? name : 'base:' + name;
  let pending = bundledPromises.get(cacheKey);
  if (!pending) {
    const loader = (includeModules ? BUNDLED_LOADERS : BASE_LOADERS)[name];
    if (!loader) return undefined;
    pending = loader().then(
      (loaded) => {
        // A late login response must never replace the signed-in catalogue.
        if (fullCatalogs.has(name)) return bundledCatalogs[name] ?? loaded;
        if (includeModules) fullCatalogs.add(name);
        bundledCatalogs[name] = loaded;
        notifyCatalogListeners();
        return loaded;
      },
      (error: unknown) => {
        // The next call asks for the chunk again. A failed request must not stick.
        bundledPromises.delete(cacheKey);
        throw error;
      },
    );
    bundledPromises.set(cacheKey, pending);
  }
  return pending;
}

/**
 * Preloads all bundled catalogues. Used by the unit test setup so synchronous tests have
 * bundled messages available immediately without bundling them statically in the browser entry.
 */
export async function preloadBundledCatalogs(): Promise<void> {
  await Promise.all(Object.keys(BUNDLED_LOADERS).map((name) => loadBundledCatalog(name)));
}

/**
 * Synchronizes the server's versioned message catalogue for `locale`, comparing `ETag` via
 * `If-None-Match` and notifying subscribed components when the catalogue updates.
 */
export async function syncServerCatalog(
  source: CatalogRemoteSource,
  locale: string,
  options: { signal?: AbortSignal | undefined; expectedVersion?: string | undefined } = {},
): Promise<void> {
  const canonical = catalogNameFor(locale) ?? locale;
  const localesToSync =
    canonical !== locale && locale.includes('-') ? [locale, canonical] : [canonical];
  await Promise.all(
    localesToSync.map((tag) =>
      fetchVersionedCatalog(source, tag, {
        signal: options.signal,
        expectedVersion: options.expectedVersion,
        onUpdate: notifyCatalogListeners,
      }),
    ),
  );
}

/**
 * Clears runtime server bundles, tenant terms and error logs between tests while keeping
 * preloaded bundled chunks intact.
 */
export function resetRuntimeCatalogOverrides(): void {
  activeTenantTerms = null;
  setActiveCatalogSiteUrl(undefined);
  clearServerBundles();
  clearCatalogErrors();
  notifyCatalogListeners();
}

/**
 * Keys that fell back to the source catalogue in this page visit (CW-P20).
 * The log holds only the key, the language tag and the count.
 */
const missingKeys = createMissingKeyLog();

/**
 * Sends the missing key counts in one beacon request when the page closes (CW-P20).
 * `url` is the full endpoint address: the site origin and `MISSING_KEYS_PATH`.
 * Returns the function that stops listening.
 */
export function startMissingKeyReporter(
  url: string,
  options?: MissingKeyReporterOptions,
): () => void {
  return listenForPageClose(missingKeys, url, options);
}

/** A text shown on screen, with its key and language. The wrong translation report uses it. */
export interface ShownMessage {
  key: MessageKey;
  locale: string;
  text: string;
}

let shownPage = '';

/**
 * Sets the page that shows the texts rendered from now on. The shell calls it on every render,
 * before its children render. So a text is tied to the page where the user saw it.
 */
export function setShownPage(path: string) {
  if (shownPage !== path) recent.clear();
  shownPage = path;
}

/** How many recently shown texts are kept. Older texts drop out first. */
const RECENT_LIMIT = 200;
const recent = new Map<string, ShownMessage>();

function remember(shown: ShownMessage) {
  recent.delete(shown.key);
  recent.set(shown.key, shown);
  if (recent.size > RECENT_LIMIT) {
    const oldest = recent.keys().next().value;
    if (oldest !== undefined) recent.delete(oldest);
  }
  return shown.text;
}

/** Only offer messages from this page and language. */
export function recentMessages(locale: string, page = shownPage): ShownMessage[] {
  return page === shownPage
    ? [...recent.values()].reverse().filter((item) => item.locale === locale)
    : [];
}

/** FNV-1a 32-bit hash. It is short and stable, not a security hash. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Use the published version for server translations and a content hash for bundled text. */
export function catalogVersion(locale: string): string {
  const bundle = getCachedServerBundle(activeSiteUrl, locale);
  if (bundle && Object.keys(bundle.messages).length) return bundle.version;
  return fnv1a(JSON.stringify(CATALOGS[locale] ?? CATALOGS[SOURCE_CATALOG] ?? {}));
}

/**
 * Pseudo locale (IC-15, AJA-4042). It opens only in the test build and only when asked for.
 * The condition must be a plain comparison: the compiler folds it to a constant, so the production
 * bundle has no pseudo locale code. Test: `pseudo-build.node.test.ts`.
 */
const pseudo =
  import.meta.env.MODE === 'e2e'
    ? startPseudoLocale<MessageKey>({
        mode: import.meta.env.MODE,
        loadSource: BUNDLED_LOADERS[SOURCE_CATALOG],
        onReady: notifyCatalogListeners,
        sourceLocale: SOURCE_CATALOG,
      })
    : null;

export const activePseudoLocale = pseudo?.locale ?? null;
export const hasPseudoLocale = pseudo !== null;

function isCriticalMessageKey(key: string): boolean {
  return criticalKeys([key], CRITICAL_MESSAGES).length > 0;
}

/**
 * Builds the variant inheritance chain for a requested locale tag (GILT cluster 5).
 * Example: `tr-CY` resolves through `tr-CY`, `tr`, `tr-TR` and finally `en-GB`.
 */
export function variantChainFor(requestedLocale: string): string[] {
  const normalized = requestedLocale.trim().replace('_', '-');
  const chain: string[] = [];
  const push = (tag: string | undefined) => {
    if (tag && !chain.includes(tag)) chain.push(tag);
  };
  push(normalized);
  const parts = normalized.split('-').filter(Boolean);
  for (let len = parts.length - 1; len >= 1; len -= 1) {
    push(parts.slice(0, len).join('-'));
  }
  push(catalogNameFor(normalized));
  push(SOURCE_CATALOG);
  return chain;
}

interface ResolveContext {
  readonly requestedLocale: string;
  readonly formatLocale: string;
  readonly fallbackLocale: string;
  readonly siteUrl?: string | undefined;
  readonly terms?: TenantTerms | null | undefined;
}

/** Resolve the editable template without substituting values or collapsing ICU branches. */
export function useMessageTemplate(key: MessageKey): string {
  const formatLocale = catalogOf(useLanguage());
  const requestedLocale = useRequestedLocaleTag() || formatLocale;
  const terms = useTenantTerms() ?? activeTenantTerms;
  const siteUrl = useCatalogSiteUrl() ?? activeSiteUrl;
  return resolveLayeredMessage(
    { requestedLocale, formatLocale, fallbackLocale: SOURCE_CATALOG, terms, siteUrl },
    key,
    null,
  );
}

function resolveLayeredMessage(
  ctx: ResolveContext,
  key: MessageKey,
  values?: MessageValues | null,
): string {
  function render(locale: string, text: string, transform?: (part: string) => string) {
    if (values === null && messageArguments(text).length) return text;
    return formatMessage(locale, text, values ?? undefined, transform);
  }

  const draft =
    getTranslationDraft(ctx.requestedLocale, key) ?? getTranslationDraft(ctx.formatLocale, key);
  if (draft !== undefined) {
    try {
      const formatted = render(ctx.formatLocale, draft);
      if (formatted.trim() !== '') return formatted;
    } catch (error) {
      if (!(error instanceof MessageFormatError)) throw error;
    }
  }
  const chain = variantChainFor(ctx.requestedLocale);
  const { fallbackLocale } = ctx;
  const allowTerms = !isCriticalMessageKey(key) && Boolean(ctx.terms?.overrides.length);
  const areaContext = key.split('.')[0] ?? null;

  const sourceBundled = bundledCatalogs[SOURCE_CATALOG];
  const targetCatalogName = catalogNameFor(ctx.requestedLocale);
  const targetBundled = targetCatalogName ? bundledCatalogs[targetCatalogName] : undefined;
  const targetCatalogReady =
    targetCatalogName !== undefined ? targetBundled !== undefined : sourceBundled !== undefined;
  const englishSourceText = sourceBundled?.[key];
  const glossary =
    allowTerms && sourceBundled && targetBundled
      ? deriveBilingualGlossary(
          sourceBundled as Readonly<Record<string, string>>,
          targetBundled as Readonly<Record<string, string>>,
          ctx.formatLocale,
        )
      : undefined;

  const transformPart = allowTerms
    ? (partText: string) =>
        applyTenantTerms(partText, {
          terms: ctx.terms,
          intl: ctx.formatLocale,
          context: areaContext,
          glossary,
        })
    : undefined;

  // Check if tenant terms override the whole key or exact English source sentence first.
  if (allowTerms && ctx.terms) {
    for (const override of ctx.terms.overrides) {
      if (override.context && override.context !== areaContext) continue;
      if (
        override.source_text === key ||
        (englishSourceText && override.source_text === englishSourceText)
      ) {
        try {
          const formatted = render(ctx.formatLocale, override.translated_text);
          if (formatted.trim() !== '') return formatted;
        } catch (error) {
          if (!(error instanceof MessageFormatError)) throw error;
        }
      }
    }
  }

  for (const candidateTag of chain) {
    const serverBundle = getCachedServerBundle(ctx.siteUrl, candidateTag);
    const bundled = bundledCatalogs[candidateTag];
    const layerMessages: readonly (string | undefined)[] = [
      serverBundle?.messages[key],
      bundled?.[key],
    ];
    const renderLocale = catalogNameFor(candidateTag) ?? ctx.formatLocale;
    for (const rawMessage of layerMessages) {
      if (typeof rawMessage !== 'string' || rawMessage.trim() === '') continue;
      try {
        const formatted = render(renderLocale, rawMessage, transformPart);
        if (formatted.trim() !== '') {
          if (
            candidateTag === SOURCE_CATALOG &&
            fallbackLocale !== SOURCE_CATALOG &&
            targetCatalogReady
          ) {
            missingKeys.record(fallbackLocale, key, shownPage);
          }
          return formatted;
        }
      } catch (error) {
        if (!(error instanceof MessageFormatError)) throw error;
      }
    }
  }

  // If the primary language had a missing key and the fallback chunk was not fetched yet, fetch it lazily.
  if (!bundledCatalogs[SOURCE_CATALOG]) {
    void loadBundledCatalog(SOURCE_CATALOG);
  }

  return key;
}

/** Translates and formats a message in a language. Components use `useMessage()` instead. */
export function translate(language: AppLanguage, key: MessageKey, values?: MessageValues): string {
  return translateIn(catalogOf(language), key, values);
}

/**
 * Translates a message for a full locale tag. Example: `fi-FI`, `tr-TR`.
 * If the tag has no catalogue or the catalogue misses the key, the `en-GB` text is shown
 * and the key is counted with the tag (CW-P20).
 */
export function translateIn(locale: string, key: MessageKey, values?: MessageValues): string {
  if (pseudo) return pseudo.translate(key, values);
  const formatLocale = catalogNameFor(locale) ?? locale;
  const loaderName = catalogNameFor(locale) ?? SOURCE_CATALOG;
  if (!bundledCatalogs[loaderName]) {
    void loadBundledCatalog(loaderName);
  }
  const text = resolveLayeredMessage(
    {
      requestedLocale: locale,
      formatLocale,
      fallbackLocale: locale,
      siteUrl: activeSiteUrl,
      terms: activeTenantTerms,
    },
    key,
    values,
  );
  return remember({ key, locale, text });
}

/**
 * The translator for the current language, server versioned catalogue and tenant terms.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * Subscribes to catalogue chunk loads and OTA updates without remounting the component tree.
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const language = useLanguage();
  const uiLocale = useLocale();
  const requestedTag = useRequestedLocaleTag();
  const terms = useTenantTerms();
  const siteUrl = useCatalogSiteUrl();
  const snapshot = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogSnapshot);
  const { active: translateModeActive, revision: translateRevision } = useTranslateModeSnapshot();
  const formatLocale = catalogOf(language);

  return useCallback(
    (key: MessageKey, values?: MessageValues) => {
      void snapshot;
      void translateRevision;
      if (pseudo) return pseudo.translate(key, values);
      if (!bundledCatalogs[formatLocale]) {
        void loadBundledCatalog(formatLocale);
      }
      const text = resolveLayeredMessage(
        {
          requestedLocale: requestedTag || uiLocale || formatLocale,
          formatLocale,
          fallbackLocale: uiLocale,
          siteUrl: siteUrl ?? activeSiteUrl,
          terms: terms ?? activeTenantTerms,
        },
        key,
        values,
      );
      remember({ key, locale: uiLocale, text });
      return translateModeActive && typeof document !== 'undefined'
        ? markMessageWithKey(key, text)
        : text;
    },
    [
      uiLocale,
      requestedTag,
      terms,
      siteUrl,
      snapshot,
      formatLocale,
      translateModeActive,
      translateRevision,
    ],
  );
}
