import { useCallback } from 'react';

import {
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  matchLocale,
  type AppLanguage,
  type LocaleTag,
} from '../language';
import { useLanguage, useLocale } from '../language-context';
import { localeBundle } from '../locale-map';

import { enGB, type MessageKey } from './en-GB';
import { createTranslator, type Catalog, type MessageValues } from './format-message';
import { startPseudoLocale } from './pseudo-runtime';
import { DRAFT_CATALOGS, hasDraftCatalog } from './drafts';
import type { CatalogReview } from './review';
import { tr } from './tr';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
export { DRAFT_CATALOGS, hasDraftCatalog } from './drafts';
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

/**
 * Product catalogues. The key is the catalogue name.
 * The draft catalogues (`de-DE`, `fr-FR`, `it-IT`, `es-ES`) are here too (CW-P50).
 * Their review mark comes from `reviewOf`.
 */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = {
  [SOURCE_CATALOG]: enGB,
  [catalogOf('tr')]: tr,
  ...Object.fromEntries(
    Object.entries(DRAFT_CATALOGS).map(([tag, draft]) => [tag, draft.messages]),
  ),
};

/**
 * Review mark of a language's text (CW-P50). Example: `machine-draft` for `fr-FR`.
 * The mark covers every row of a draft catalogue, critical rows too.
 * `undefined` when the text is not a draft. Example: `en-GB` and `tr-TR`.
 */
export function reviewOf(locale: string, key: MessageKey): CatalogReview | undefined {
  const draft = DRAFT_CATALOGS[catalogNameFor(locale) ?? ''];
  return draft && typeof draft.messages[key] === 'string' ? draft.review : undefined;
}

/**
 * Catalogue name of an open language. Example: `tr` gives `tr-TR`, `en-GB` gives `en-GB`.
 * A language the UI does not support has no catalogue. The release gate uses this (`critical.ts`).
 */
export function catalogNameFor(locale: string): string | undefined {
  if (Object.hasOwn(CATALOGS, locale)) return locale;
  const tag = matchLocale(locale);
  if (tag && hasDraftCatalog(tag)) return tag;
  const base = locale.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  const language = SUPPORTED_LANGUAGES.find((supported) => supported === base);
  return language ? catalogOf(language) : undefined;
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
  return translator(catalogOf(locale), key, values);
}

/**
 * The translator for the current language.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * The language comes from the language context (IC-12).
 * A locale with its own draft catalogue (`de-DE`) uses it. Other tags use their catalogue language.
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const locale = useLocale();
  const language = useLanguage();
  const target = hasDraftCatalog(locale) ? locale : language;
  return useCallback((key, values) => translate(target, key, values), [target]);
}
