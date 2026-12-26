/**
 * `<html lang>` and `<html dir>` values for the UI language (IC-14, AJA-1364).
 * Screen readers read the text in this language. The browser breaks and hyphenates lines by its rules.
 */
import {
  FALLBACK_LANGUAGE,
  FALLBACK_LOCALE,
  catalogLanguage,
  defaultLocaleOf,
  resolveLocale,
  type AppLanguage,
  type LocaleTag,
} from './language';
import { matchPseudoLocale } from './messages/pseudo-runtime';
import { VARIANT_CATALOGS } from './messages/variants';

export type TextDirection = 'ltr' | 'rtl';

export interface DocumentLanguage {
  /** Full locale tag for formatting and Ant Design. Example: `de-DE`. */
  locale: LocaleTag;
  /** Text catalogue language of the locale. Example: `en`. */
  language: AppLanguage;
  /** Value of `<html lang>`. Never empty. Example: `en-GB`. */
  lang: string;
  /** Value of `<html dir>`. */
  dir: TextDirection;
}

/** Text direction of each UI language. Turkish and English run left to right. */
const DIRECTION: Record<AppLanguage, TextDirection> = { tr: 'ltr', en: 'ltr' };

export interface ResolveOptions {
  /** Accepts the pseudo language. True only in the e2e build or explicit unit tests. */
  allowPseudo?: boolean | undefined;
}

/**
 * Maps a chosen `LocaleTag` to its `DocumentLanguage`.
 * A variant locale has its own text catalogue (CW-P49). So its `lang` is the variant tag.
 * Example: `en-US` gives `en-US`, `de-DE` gives `en-GB` until a German catalogue exists.
 */
export function documentLanguageFromLocale(locale: LocaleTag): DocumentLanguage {
  const language = catalogLanguage(locale);
  return {
    locale,
    language,
    lang: locale in VARIANT_CATALOGS ? locale : defaultLocaleOf(language),
    dir: DIRECTION[language],
  };
}

/**
 * Maps the raw profile or tenant language from the boot data to the `<html>` values.
 * `lang` follows the text catalogue's default tag (`en` -> `en-GB`, `tr` -> `tr-TR`, `de-DE` -> `en-GB`).
 * An empty or unsupported language gives `en-GB` and `ltr` (Decision 44).
 */
export function resolveDocumentLanguage(
  raw: string | null | undefined,
  { allowPseudo = false, tenant }: ResolveOptions & { tenant?: string | null | undefined } = {},
): DocumentLanguage {
  if ((import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'test') && allowPseudo) {
    const pseudo = matchPseudoLocale(raw);
    if (pseudo) {
      return {
        locale: FALLBACK_LOCALE,
        language: FALLBACK_LANGUAGE,
        lang: pseudo.tag,
        dir: pseudo.dir,
      };
    }
  }
  return documentLanguageFromLocale(resolveLocale(raw, tenant));
}

/** Writes the values to `<html>`. Only changed attributes are written. */
export function applyDocumentLanguage(
  { lang, dir }: Pick<DocumentLanguage, 'lang' | 'dir'>,
  root: HTMLElement = document.documentElement,
): void {
  if (root.getAttribute('lang') !== lang) root.setAttribute('lang', lang);
  if (root.getAttribute('dir') !== dir) root.setAttribute('dir', dir);
}
