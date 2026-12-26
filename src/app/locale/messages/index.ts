import { useCallback } from 'react';

import {
  FALLBACK_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
  type LocaleTag,
} from '../language';
import { useLanguage, useLocale } from '../language-context';
import { localeBundle } from '../locale-map';

import { enGB, type MessageKey } from './en-GB';
import { createTranslator, type Catalog, type MessageValues } from './format-message';
import { startPseudoLocale } from './pseudo-runtime';
import { tr } from './tr';
import type { CatalogReview } from './variant';
import { VARIANT_CATALOGS } from './variants';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';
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

/** Product catalogues. The key is the catalogue name. */
export const CATALOGS: Readonly<Record<string, Catalog<MessageKey>>> = {
  [SOURCE_CATALOG]: enGB,
  [catalogOf('tr')]: tr,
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

const translator = createTranslator<MessageKey>({
  source: SOURCE_CATALOG,
  catalogs: {
    ...CATALOGS,
    ...Object.fromEntries(Object.entries(VARIANT_CATALOGS).map(([tag, v]) => [tag, v.messages])),
  },
  roots: Object.fromEntries(Object.entries(VARIANT_CATALOGS).map(([tag, v]) => [tag, v.root])),
});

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
 * `locale` is a catalogue language (`en`) or a full locale tag (`en-US`).
 * A tag with a variant catalogue reads the variant first, then its root.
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
 * The language comes from the language context (IC-12). A variant locale such as `en-US` uses its variant.
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const locale = useLocale();
  const language = useLanguage();
  // A variant locale (`en-US`) uses its own catalogue. Other tags use their catalogue language.
  const target = locale in VARIANT_CATALOGS ? locale : language;
  return useCallback((key, values) => translate(target, key, values), [target]);
}
