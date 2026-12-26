import { useCallback } from 'react';

import {
  CANADIAN_FRENCH_LOCALE,
  FALLBACK_LOCALE,
  SUPPORTED_LANGUAGES,
  SWISS_GERMAN_LOCALE,
  type AppLanguage,
  type LocaleTag,
} from '../language';
import { useLocale } from '../language-context';

import { enGB, type MessageKey } from './en-GB';
import {
  createTranslator,
  swissGermanCatalog,
  type Catalog,
  type MessageValues,
} from './format-message';
import { startPseudoLocale } from './pseudo-runtime';
import { tr } from './tr';

export {
  createTranslator,
  fallbackCatalogChain,
  formatMessage,
  messageArguments,
  MessageFormatError,
  swissGermanCatalog,
} from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';

/**
 * Source catalogue: the fallback locale's catalogue (`en-GB`).
 * Its text is shown when a translation is missing across the fallback chain.
 */
export const SOURCE_CATALOG: string = FALLBACK_LOCALE;

/** Minimal root German demo entries demonstrating `de-CH` variant inheritance (`ß` -> `ss`). */
const de: Catalog<MessageKey> = {
  'localeDemo.closes': 'Schließt',
  'localeDemo.language': 'Sprache',
};

/** `de-CH` variant catalogue: holds only the lines where `ß` is rewritten as `ss`. */
const deCH: Catalog<MessageKey> = swissGermanCatalog(de);

/** Minimal root French demo entries demonstrating `fr-CA` -> `fr` -> `en-GB` fallback. */
const fr: Catalog<MessageKey> = {
  'localeDemo.amount': 'Montant',
  'localeDemo.language': 'Langue',
};

/** `fr-CA` variant catalogue: holds only variant differences; missing keys fall back to `fr`, then `en-GB`. */
const frCA: Catalog<MessageKey> = {
  'localeDemo.due': 'Date d’échéance',
};

const emptyCatalog: Catalog<MessageKey> = {};

/**
 * Product catalogues for the 10 root languages and regional variant overrides.
 * Untranslated keys fall back in order: full tag, root language, `en-GB`.
 */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = {
  [SOURCE_CATALOG]: enGB,
  en: enGB,
  tr,
  ru: emptyCatalog,
  de,
  [SWISS_GERMAN_LOCALE]: deCH,
  fr,
  [CANADIAN_FRENCH_LOCALE]: frCA,
  it: emptyCatalog,
  sv: emptyCatalog,
  nb: emptyCatalog,
  fi: emptyCatalog,
  es: emptyCatalog,
};

/**
 * Catalogue name of an open language. Example: `tr` gives `tr`, `en` or `en-GB` gives `en-GB`.
 * A language the UI does not support has no catalogue. The release gate uses this (`critical.ts`).
 */
export function catalogNameFor(locale: string): string | undefined {
  const cleaned = locale.trim().replace(/_/g, '-');
  if (!cleaned) return undefined;
  if (cleaned.toLowerCase() === 'en' || cleaned.toLowerCase() === FALLBACK_LOCALE.toLowerCase()) {
    return SOURCE_CATALOG;
  }
  if (cleaned in CATALOGS) return cleaned;
  const base = cleaned.toLowerCase().split('-')[0] ?? '';
  const language = SUPPORTED_LANGUAGES.find((supported) => supported === base);
  if (!language) return undefined;
  return language === 'en' ? SOURCE_CATALOG : language;
}

const translator = createTranslator<MessageKey>({ source: SOURCE_CATALOG, catalogs: CATALOGS });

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

/** Translates and formats a message in a language or full locale tag. Components use `useMessage()` instead. */
export function translate(
  locale: AppLanguage | LocaleTag,
  key: MessageKey,
  values?: MessageValues,
): string {
  if (pseudo) return pseudo.translate(key, values);
  return translator(locale, key, values);
}

/**
 * The translator for the current locale.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * Uses the full locale tag so variant catalogues fall back through root language to `en-GB`.
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const locale = useLocale();
  return useCallback((key, values) => translate(locale, key, values), [locale]);
}
