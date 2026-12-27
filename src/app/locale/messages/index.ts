import { useCallback } from 'react';

import { FALLBACK_LANGUAGE, SUPPORTED_LANGUAGES, type AppLanguage } from '../language';
import { useLanguage } from '../language-context';
import { localeBundle } from '../locale-map';

import { enGB, type MessageKey } from './en-GB';
import {
  createTranslator,
  formatMessage,
  MessageFormatError,
  type Catalog,
  type MessageValues,
} from './format-message';
import { startPseudoLocale } from './pseudo-runtime';
import { tr } from './tr';
import {
  getTranslationDraft,
  markMessageWithKey,
  useTranslateModeSnapshot,
} from './translate-mode';

export { formatMessage, messageArguments, MessageFormatError } from './format-message';
export type { MessageKey } from './en-GB';
export type { MessageValues } from './format-message';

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

export const activePseudoLocale = pseudo?.locale ?? null;
export const hasPseudoLocale = pseudo !== null;

/** Translates and formats a message in a language. Components use `useMessage()` instead. */
export function translate(language: AppLanguage, key: MessageKey, values?: MessageValues): string {
  if (pseudo) return pseudo.translate(key, values);
  const catalog = catalogOf(language);
  const draft = getTranslationDraft(catalog, key);
  if (draft !== undefined) {
    try {
      return formatMessage(catalog, draft, values);
    } catch (error) {
      if (!(error instanceof MessageFormatError)) throw error;
    }
  }
  return translator(catalog, key, values);
}

/**
 * The translator for the current language.
 * Example: `const m = useMessage(); m('genui.table.rowCount', { count })`.
 * The language comes from the language context (IC-12).
 */
export function useMessage(): (key: MessageKey, values?: MessageValues) => string {
  const language = useLanguage();
  const { active, revision } = useTranslateModeSnapshot();
  return useCallback(
    (key, values) => {
      void revision;
      const formatted = translate(language, key, values);
      return active && typeof document !== 'undefined'
        ? markMessageWithKey(key, formatted)
        : formatted;
    },
    [language, active, revision],
  );
}
