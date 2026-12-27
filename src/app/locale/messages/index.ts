import { useCallback, useSyncExternalStore } from 'react';

import {
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  matchLocale,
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
import { loadLocalePack, localeBundle } from '../locale-map';

import { CRITICAL_MESSAGES, criticalKeys } from './critical';
import { DRAFT_CATALOGS, DRAFT_LOADERS, hasDraftCatalog, recordLoadedDraftCatalog } from './drafts';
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
import type { CatalogReview } from './review';
import {
  applyTenantTerms,
  applyTermsToRecord,
  deriveBilingualGlossary,
  readBootTerms,
  type TenantTerms,
  type TermOverride,
} from './tenant-terms';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
export { DRAFT_CATALOGS, hasDraftCatalog } from './drafts';
export { MACHINE_DRAFT } from './review';
export type { CatalogReview, DraftCatalog, ReviewStatus } from './review';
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
 * The draft catalogues (`de-DE`, `fr-FR`, `it-IT`, `es-ES`) are loaded here too (CW-P50).
 */
const BUNDLED_LOADERS: Readonly<Record<string, () => Promise<Catalog<MessageKey>>>> = {
  [SOURCE_CATALOG]: () => import('./en-GB').then((m) => m.enGB),
  [TR_CATALOG]: () => import('./tr').then((m) => m.tr),
  ...Object.fromEntries(
    Object.entries(DRAFT_LOADERS).map(([tag, load]) => [
      tag,
      () =>
        Promise.all([load(), loadLocalePack(tag)]).then(([draft]) => {
          recordLoadedDraftCatalog(tag, draft);
          return draft.messages;
        }),
    ]),
  ),
};

const bundledCatalogs: Record<string, Catalog<MessageKey>> = {};
const bundledPromises = new Map<string, Promise<Catalog<MessageKey>>>();

/**
 * Product catalogues loaded in memory. Keys are the catalogue names.
 * The draft catalogues (`de-DE`, `fr-FR`, `it-IT`, `es-ES`) are here too once loaded (CW-P50).
 * Their review mark comes from `reviewOf`.
 */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = bundledCatalogs;

/**
 * Review mark of a language's text (CW-P50). Example: `machine-draft` for `fr-FR`.
 * The mark covers every row of a draft catalogue, critical rows too.
 * `undefined` when the text is not a draft. Example: `en-GB` and `tr-TR`.
 */
export function reviewOf(locale: string, key: MessageKey): CatalogReview | undefined {
  const draft = DRAFT_CATALOGS[catalogNameFor(locale) ?? ''];
  return draft && typeof draft.messages[key] === 'string' ? draft.review : undefined;
}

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
  if (Object.hasOwn(BUNDLED_LOADERS, locale)) return locale;
  const tag = matchLocale(locale);
  if (tag && hasDraftCatalog(tag)) return tag;
  const base = locale.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  const language = SUPPORTED_LANGUAGES.find((supported) => supported === base);
  return language ? catalogOf(language) : undefined;
}

/** True when the language's own text chunk is in memory. A screen opens only after this. */
export function isCatalogReady(localeOrLanguage: string): boolean {
  const name = catalogNameFor(localeOrLanguage);
  return name === undefined || bundledCatalogs[name] !== undefined;
}

/**
 * Loads the bundled chunk for a single language or locale tag. In-flight loads share one promise.
 */
export async function loadBundledCatalog(
  localeOrLanguage: string,
): Promise<Catalog<MessageKey> | undefined> {
  const name = catalogNameFor(localeOrLanguage);
  if (!name) return undefined;
  const existing = bundledCatalogs[name];
  if (existing) return existing;
  let pending = bundledPromises.get(name);
  if (!pending) {
    const loader = BUNDLED_LOADERS[name];
    if (!loader) return undefined;
    pending = loader().then(
      (loaded) => {
        bundledCatalogs[name] = loaded;
        notifyCatalogListeners();
        return loaded;
      },
      (error: unknown) => {
        // The next call asks for the chunk again. A failed request must not stick.
        bundledPromises.delete(name);
        throw error;
      },
    );
    bundledPromises.set(name, pending);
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
    const bundled = bundledCatalogs[candidateTag];
    const layerMessages: readonly (string | undefined)[] = [
      serverBundle?.messages[key],
      bundled?.[key],
    ];
    const renderLocale = catalogNameFor(candidateTag) ?? ctx.formatLocale;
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
 * `locale` is a catalogue language (`en`) or a full locale tag (`de-DE`).
 * A tag with its own catalogue reads that catalogue. A missing row shows the `en-GB` text.
 */
export function translate(
  locale: AppLanguage | LocaleTag,
  key: MessageKey,
  values?: MessageValues,
): string {
  if (pseudo) return pseudo.translate(key, values);
  const formatLocale = catalogOf(locale);
  if (!bundledCatalogs[formatLocale]) {
    void loadBundledCatalog(formatLocale);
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
 * The language comes from the language context (IC-12).
 * A locale with its own draft catalogue (`de-DE`) uses it. Other tags use their catalogue language.
 * Subscribes to catalogue chunk loads and OTA updates without remounting the component tree.
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const locale = useLocale();
  const language = useLanguage();
  const requestedTag = useRequestedLocaleTag();
  const terms = useTenantTerms();
  const siteUrl = useCatalogSiteUrl();
  const snapshot = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogSnapshot);
  const target = hasDraftCatalog(locale) ? locale : language;
  const formatLocale = catalogOf(target);

  return useCallback(
    (key: MessageKey, values?: MessageValues) => {
      void snapshot;
      if (pseudo) return pseudo.translate(key, values);
      if (!bundledCatalogs[formatLocale]) {
        void loadBundledCatalog(formatLocale);
      }
      const requestedLocale =
        requestedTag && catalogNameFor(requestedTag) === formatLocale ? requestedTag : formatLocale;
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
    [requestedTag, terms, siteUrl, snapshot, formatLocale],
  );
}
