import { useCallback } from 'react';

import { FALLBACK_LANGUAGE, SUPPORTED_LANGUAGES, type AppLanguage } from '../language';
import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';

import { enGB, type MessageKey } from './en-GB';
import { createTranslator, type Catalog, type MessageValues } from './format-message';
import { startPseudoLocale } from './pseudo-runtime';
import { tr } from './tr';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';

/**
 * Kataloğun adı dilin `Intl` etiketidir. Etiket `locale-map.ts` dosyasında yazılır.
 * `en` dili İngiliz İngilizcesidir: katalog `en-GB` olur. `tr` dilinin kataloğu `tr-TR` olur.
 */
const catalogOf = (language: AppLanguage) => localeBundle(language).intl;

/** Kaynak katalog: yedek dilin kataloğu (`en-GB`). Çeviri eksikse bu katalogdaki metin görünür. */
export const SOURCE_CATALOG = catalogOf(FALLBACK_LANGUAGE);

/** Ürün katalogları. Anahtar katalog adıdır. */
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

export const hasPseudoLocale = pseudo !== null;

/** Bir dilde iletiyi çevirir ve biçimler. Bileşen bunun yerine `useMessage()` kullanır. */
export function translate(language: AppLanguage, key: MessageKey, values?: MessageValues): string {
  if (pseudo) return pseudo(key, values);
  return translator(catalogOf(language), key, values);
}

/**
 * Geçerli dilin çeviricisi. Örnek: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * Dil, dil bağlamından gelir (IC-12).
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const language = useLanguage();
  return useCallback((key, values) => translate(language, key, values), [language]);
}
