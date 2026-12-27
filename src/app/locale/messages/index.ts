import { useCallback } from 'react';

import {
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
  type LocaleTag,
} from '../language';
import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';

import { enGB, type MessageKey } from './en-GB';
import { fi } from './fi';
import { createTranslator, type Catalog, type MessageValues } from './format-message';
import { nb } from './nb';
import { startPseudoLocale } from './pseudo-runtime';
import type { CatalogReview, DraftCatalog } from './review';
import { sv } from './sv';
import { tr } from './tr';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
export { MACHINE_DRAFT } from './review';
export type { CatalogReview, DraftCatalog, ReviewStatus } from './review';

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

/** Machine-draft catalogues awaiting human review (CW-P51). */
export const DRAFT_CATALOGS: Readonly<Record<string, DraftCatalog<MessageKey>>> = {
  [catalogOf('sv')]: sv,
  [catalogOf('nb')]: nb,
  [catalogOf('fi')]: fi,
};

/** Product catalogues. The key is the catalogue name. */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = {
  [SOURCE_CATALOG]: enGB,
  [catalogOf('tr')]: tr,
  [catalogOf('sv')]: sv.messages,
  [catalogOf('nb')]: nb.messages,
  [catalogOf('fi')]: fi.messages,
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
 * Review mark of a draft catalogue. Returns `undefined` for human-reviewed or unknown catalogues.
 */
export function catalogReviewOf(locale: string): CatalogReview | undefined {
  const name = catalogNameFor(locale);
  return name === undefined ? undefined : DRAFT_CATALOGS[name]?.review;
}

/**
 * Review mark of the message resolved for `key` in `locale`.
 * Covers every key in a draft catalogue, critical messages included.
 */
export function reviewOf(locale: string, key: MessageKey): CatalogReview | undefined {
  const name = catalogNameFor(locale);
  const draft = name === undefined ? undefined : DRAFT_CATALOGS[name];
  return draft && typeof draft.messages[key] === 'string' ? draft.review : undefined;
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

/** Translates and formats a message in a language or locale tag. Components use `useMessage()` instead. */
export function translate(
  language: AppLanguage | LocaleTag,
  key: MessageKey,
  values?: MessageValues,
): string {
  if (pseudo) return pseudo.translate(key, values);
  return translator(catalogOf(language), key, values);
}

/**
 * The translator for the current language.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * The language comes from the language context (IC-12).
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const language = useLanguage();
  return useCallback((key, values) => translate(language, key, values), [language]);
}
