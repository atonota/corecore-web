import { useCallback, useSyncExternalStore } from 'react';

import {
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
  type LocaleTag,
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
  MessageFormatError,
  type Catalog,
  type MessageValues,
} from './format-message';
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
import type { CatalogReview } from './variant';
import { VARIANT_CATALOGS } from './variants';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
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
export { MACHINE_DRAFT, variantProblems } from './variant';
export type { CatalogReview, ReviewStatus, VariantCatalog, VariantProblem } from './variant';

/**
 * A catalogue's name is the language's `Intl` tag. The tag is written in `locale-map.ts`.
 * The `en` language is British English, so its catalogue is `en-GB`. The `tr` catalogue is `tr-TR`.
 */
const catalogOf = (language: AppLanguage | LocaleTag) => localeBundle(language).intl;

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

/**
 * Regional variant catalogues (CW-P49): `variants.ts`.
 * The critical message gate reads the root catalogue, so a variant never misses a critical key.
 */
export { VARIANT_CATALOGS };

/**
 * Review mark of the text shown for a key in a language. Example: `machine-draft`.
 * The mark comes from the variant that holds the row. Critical rows are marked too.
 * `undefined` when the text comes from the root catalogue.
 */
export function reviewOf(locale: string, key: MessageKey): CatalogReview | undefined {
  const variant = VARIANT_CATALOGS[locale];
  return variant && typeof variant.messages[key] === 'string' ? variant.review : undefined;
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
  activeSiteUrl = undefined;
  clearServerBundles();
  clearCatalogErrors();
  notifyCatalogListeners();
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
  push(VARIANT_CATALOGS[normalized]?.root);
  push(catalogNameFor(normalized));
  push(SOURCE_CATALOG);
  return chain;
}

interface ResolveContext {
  readonly requestedLocale: string;
  readonly formatLocale: string;
  readonly siteUrl?: string | undefined;
  readonly terms?: TenantTerms | null | undefined;
}

function resolveLayeredMessage(
  ctx: ResolveContext,
  key: MessageKey,
  values?: MessageValues,
): string {
  const chain = variantChainFor(ctx.requestedLocale);
  const allowTerms = !isCriticalMessageKey(key) && Boolean(ctx.terms?.overrides.length);
  const areaContext = key.split('.')[0] ?? null;

  const sourceBundled = bundledCatalogs[SOURCE_CATALOG];
  const targetCatalogName = catalogNameFor(ctx.requestedLocale);
  const targetBundled = targetCatalogName ? bundledCatalogs[targetCatalogName] : undefined;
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
          const formatted = formatMessage(ctx.formatLocale, override.translated_text, values);
          if (formatted.trim() !== '') return formatted;
        } catch (error) {
          if (!(error instanceof MessageFormatError)) throw error;
        }
      }
    }
  }

  for (const candidateTag of chain) {
    const serverBundle = getCachedServerBundle(ctx.siteUrl, candidateTag);
    const variant = VARIANT_CATALOGS[candidateTag];
    const bundled = bundledCatalogs[candidateTag];
    const layerMessages: readonly (string | undefined)[] = [
      serverBundle?.messages[key],
      variant?.messages[key],
      bundled?.[key],
    ];
    const candidateCatalog = catalogNameFor(candidateTag);
    const renderLocale =
      candidateTag in VARIANT_CATALOGS
        ? candidateTag
        : candidateCatalog && candidateCatalog === catalogNameFor(ctx.formatLocale)
          ? ctx.formatLocale
          : (candidateCatalog ?? ctx.formatLocale);
    for (const rawMessage of layerMessages) {
      if (typeof rawMessage !== 'string' || rawMessage.trim() === '') continue;
      try {
        const formatted = formatMessage(renderLocale, rawMessage, values, transformPart);
        if (formatted.trim() !== '') return formatted;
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

/**
 * Translates and formats a message. Components use `useMessage()` instead.
 * `locale` is a catalogue language (`en`) or a full locale tag (`en-US`).
 * A tag with a variant catalogue reads the variant first, then its root.
 */
export function translate(
  locale: AppLanguage | LocaleTag,
  key: MessageKey,
  values?: MessageValues,
): string {
  if (pseudo) return pseudo.translate(key, values);
  const formatLocale = catalogOf(locale);
  const rootCatalog = catalogNameFor(formatLocale) ?? SOURCE_CATALOG;
  if (!bundledCatalogs[rootCatalog]) {
    void loadBundledCatalog(rootCatalog);
  }
  return resolveLayeredMessage(
    {
      requestedLocale: formatLocale,
      formatLocale,
      siteUrl: activeSiteUrl,
      terms: activeTenantTerms,
    },
    key,
    values,
  );
}

/**
 * The translator for the current language, server versioned catalogue and tenant terms.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * The language comes from the language context (IC-12). A variant locale such as `en-US` uses its variant.
 * Subscribes to catalogue chunk loads and OTA updates without remounting the component tree.
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const locale = useLocale();
  const language = useLanguage();
  const requestedTag = useRequestedLocaleTag();
  const terms = useTenantTerms();
  const siteUrl = useCatalogSiteUrl();
  const snapshot = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogSnapshot);
  // A variant locale (`en-US`) uses its own catalogue. Other tags use their catalogue language.
  const target = locale in VARIANT_CATALOGS ? locale : language;
  const formatLocale = catalogOf(target);
  const rootCatalog = catalogOf(language);
  const localeBase = locale.split('-')[0]?.toLowerCase() ?? '';
  const requestedMatchesLocale =
    Boolean(requestedTag) && requestedTag.split('-')[0]?.toLowerCase() === localeBase;
  const requestedLocale =
    requestedMatchesLocale && requestedTag !== rootCatalog ? requestedTag : formatLocale;

  return useCallback(
    (key: MessageKey, values?: MessageValues) => {
      void snapshot;
      if (pseudo) return pseudo.translate(key, values);
      if (!bundledCatalogs[rootCatalog]) {
        void loadBundledCatalog(rootCatalog);
      }
      return resolveLayeredMessage(
        {
          requestedLocale,
          formatLocale,
          siteUrl: siteUrl ?? activeSiteUrl,
          terms: terms ?? activeTenantTerms,
        },
        key,
        values,
      );
    },
    [requestedLocale, terms, siteUrl, snapshot, formatLocale, rootCatalog],
  );
}
