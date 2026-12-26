import { useCallback } from 'react';

import { FALLBACK_LANGUAGE, SUPPORTED_LANGUAGES, type AppLanguage } from '../language';
import { useLocale } from '../language-context';
import { localeBundle } from '../locale-map';

import { enGB, type MessageKey } from './en-GB';
import { createTranslator, type Catalog, type MessageValues } from './format-message';
import { e2eCatalogs } from './e2e-catalogs';
import { createMissingKeyLog, startMissingKeyReporter as listenForPageClose } from './missing-keys';
import { startPseudoLocale } from './pseudo-runtime';
import { tr } from './tr';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
export { MISSING_KEYS_PATH, createMissingKeyLog } from './missing-keys';
export type { MissingKeyEntry, MissingKeyLog } from './missing-keys';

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

/** Product catalogues. The key is the catalogue name. */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = {
  [SOURCE_CATALOG]: enGB,
  [catalogOf('tr')]: tr,
  // Test catalogues exist only in the e2e build. The condition is constant at build time (CW-P20).
  ...(import.meta.env.MODE === 'e2e' ? e2eCatalogs(enGB) : {}),
};

/**
 * Catalogue name of an open language. Example: `tr` gives `tr-TR`, `en-GB` gives `en-GB`.
 * A language the UI does not support has no catalogue. The release gate uses this (`critical.ts`).
 */
export function catalogNameFor(locale: string): string | undefined {
  if (locale in CATALOGS) return locale;
  const base = locale.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  const language = SUPPORTED_LANGUAGES.find((supported) => supported === base);
  return language ? catalogOf(language) : undefined;
}

/**
 * Keys that fell back to the source catalogue in this page visit (CW-P20).
 * The log holds only the key, the language tag and the count.
 */
const missingKeys = createMissingKeyLog();

const translator = createTranslator<MessageKey>({
  source: SOURCE_CATALOG,
  catalogs: CATALOGS,
  onFallback: missingKeys.record,
});

/**
 * Sends the missing key counts in one beacon request when the page closes (CW-P20).
 * `url` is the full endpoint address: the site origin and `MISSING_KEYS_PATH`.
 * Returns the function that stops listening.
 */
export function startMissingKeyReporter(url: string, target?: Window): () => void {
  return listenForPageClose(missingKeys, url, target);
}

/** A text shown on screen, with its key and language. The wrong translation report uses it. */
export interface ShownMessage {
  key: MessageKey;
  locale: string;
  text: string;
  /** In-app path of the page that last showed the text. Empty outside the shell. */
  page: string;
}

let shownPage = '';

/**
 * Sets the page that shows the texts rendered from now on. The shell calls it on every render,
 * before its children render. So a text is tied to the page where the user saw it.
 */
export function setShownPage(path: string) {
  shownPage = path;
}

/** How many recently shown texts are kept. Older texts drop out first. */
const RECENT_LIMIT = 200;
const recent = new Map<string, ShownMessage>();

function remember(shown: Omit<ShownMessage, 'page'>) {
  const id = `${shown.locale}\u0000${shown.key}`;
  recent.delete(id);
  recent.set(id, { ...shown, page: shownPage });
  if (recent.size > RECENT_LIMIT) {
    const oldest = recent.keys().next().value;
    if (oldest !== undefined) recent.delete(oldest);
  }
}

/**
 * Texts recently shown on screen, newest first. With `locale`, only texts of that language.
 * With `page`, only texts shown on that page, so a report never carries another page's path.
 * The report form lists them, so the user picks the wrong text and the report knows its key.
 */
export function recentMessages(locale?: string, page?: string): ShownMessage[] {
  return [...recent.values()]
    .reverse()
    .filter(
      (shown) =>
        (!locale || shown.locale === locale) && (page === undefined || shown.page === page),
    );
}

const versions = new Map<string, string>();

/** FNV-1a 32-bit hash. It is short and stable, not a security hash. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Version of the catalogue a language uses (CW-P20). The version is a hash of the catalogue content.
 * So the same text always has the same version, and any text change gives a new version.
 * A language without its own catalogue shows the source catalogue and gets its version.
 */
export function catalogVersion(locale: string): string {
  const name = locale in CATALOGS ? locale : SOURCE_CATALOG;
  let version = versions.get(name);
  if (!version) {
    const catalog = CATALOGS[name] ?? {};
    const entries = Object.entries(catalog).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    version = fnv1a(JSON.stringify(entries));
    versions.set(name, version);
  }
  return version;
}

/**
 * Pseudo locale (IC-15, AJA-4042). It opens only in the test build and only when asked for.
 * The condition must be a plain comparison: the compiler folds it to a constant, so the production
 * bundle has no pseudo locale code. Test: `pseudo-build.node.test.ts`.
 */
const pseudo =
  import.meta.env.MODE === 'e2e'
    ? startPseudoLocale({
        mode: import.meta.env.MODE,
        source: enGB,
        sourceLocale: SOURCE_CATALOG,
      })
    : null;

export const activePseudoLocale = pseudo?.locale ?? null;
export const hasPseudoLocale = pseudo !== null;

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
  const text = translator(locale, key, values);
  remember({ key, locale, text });
  return text;
}

/**
 * The translator for the current language.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * The language comes from the language context (IC-12).
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const locale = useLocale();
  return useCallback((key, values) => translateIn(locale, key, values), [locale]);
}
