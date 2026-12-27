/** Languages supported by the UI. Order does not matter. */
export const SUPPORTED_LANGUAGES = ['tr', 'en'] as const;

export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * The UI's single fallback language. Used when the user language is empty or unsupported (IC-12).
 * The fallback language is British English. The customer made this decision on Friday 27 November 2026 (AJA-1407).
 * The format locale of `en` is `en-GB`. Example: the date 27 November 2026 is shown as `27/11/2026`.
 * The format locale is set in `locale-map.ts`. The Frappe server's fallback language is also English.
 */
export const FALLBACK_LANGUAGE: AppLanguage = 'en';

function isSupported(value: string): value is AppLanguage {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Maps the user language from the boot data to a UI language.
 * Example: `en-US` -> `en`. An empty or unsupported language falls back to the fallback language.
 */
export function resolveLanguage(raw: string | null | undefined): AppLanguage {
  const code = (raw ?? '').trim().toLowerCase();
  if (isSupported(code)) return code;
  const base = code.split(/[-_]/)[0] ?? '';
  return isSupported(base) ? base : FALLBACK_LANGUAGE;
}

/**
 * Languages offered in the language button (AJA-1772).
 * Each language's name is written in that language.
 * `tag` is the full locale tag used for formats.
 * `language` is the text catalogue language; its default tag (`defaultLocaleOf`) is written to `<html lang>` (IC-14).
 * There is no German catalogue yet.
 * Until the translation work adds one, choosing German makes dates, numbers
 * and Ant Design text German.
 * The app's own text comes from the English catalogue (IC-16).
 */
export const UI_LOCALES = [
  { tag: 'en-GB', name: 'English (UK)', language: 'en' },
  // English variants (CW-P49). Their catalogues hold only the rows that differ from `en-GB`.
  { tag: 'en-US', name: 'English (US)', language: 'en' },
  { tag: 'en-CA', name: 'English (Canada)', language: 'en' },
  { tag: 'en-AU', name: 'English (Australia)', language: 'en' },
  { tag: 'tr-TR', name: 'Türkçe', language: 'tr' },
  { tag: 'de-DE', name: 'Deutsch', language: 'en' },
] as const satisfies readonly { tag: string; name: string; language: AppLanguage }[];

export type LocaleTag = (typeof UI_LOCALES)[number]['tag'];

/** The UI's single fallback language. Decision 44: British English. */
export const FALLBACK_LOCALE: LocaleTag = 'en-GB';

/**
 * Maps a raw language value to a supported locale tag. Case does not matter.
 * Example: `de` gives `de-DE`, `en-US` gives `en-US`, `en-NZ` gives `en-GB`.
 * An unsupported language returns `undefined`.
 */
export function matchLocale(raw: string | null | undefined): LocaleTag | undefined {
  const code = (raw ?? '').trim().replace('_', '-').toLowerCase();
  if (!code) return undefined;
  const exact = UI_LOCALES.find((entry) => entry.tag.toLowerCase() === code);
  if (exact) return exact.tag;
  const base = code.split('-')[0];
  return UI_LOCALES.find((entry) => entry.tag.toLowerCase().split('-')[0] === base)?.tag;
}

/**
 * Chooses the UI language (AJA-1772).
 * The order is: user profile, tenant setting, fallback language.
 * The browser language is never read. So the browser does not override a saved choice.
 */
export function resolveLocale(
  profile: string | null | undefined,
  tenant?: string | null | undefined,
): LocaleTag {
  return matchLocale(profile) ?? matchLocale(tenant) ?? FALLBACK_LOCALE;
}

/** The text catalogue of a language. Example: `en` for `de-DE` until a German catalogue exists. */
export function catalogLanguage(tag: LocaleTag): AppLanguage {
  return UI_LOCALES.find((entry) => entry.tag === tag)?.language ?? FALLBACK_LANGUAGE;
}

/** The default tag of a catalogue language. Example: `en-GB` for `en`. */
export function defaultLocaleOf(language: AppLanguage): LocaleTag {
  return UI_LOCALES.find((entry) => entry.language === language)?.tag ?? FALLBACK_LOCALE;
}

/**
 * The codes of the enabled languages in the bootstrap data (AJA-4772). The source is the `languages[].code` field.
 * The list holds the active language records of the site. Example: `en` and `tr`.
 * A malformed record is skipped. The result is empty when there is no list.
 */
export function openLanguageCodes(bootstrap: unknown): string[] {
  const languages =
    bootstrap && typeof bootstrap === 'object'
      ? (bootstrap as { languages?: unknown }).languages
      : undefined;
  if (!Array.isArray(languages)) return [];
  return languages.flatMap((entry: unknown) => {
    const code =
      entry && typeof entry === 'object' ? (entry as { code?: unknown }).code : undefined;
    return typeof code === 'string' ? [code] : [];
  });
}

/** Public product routes are independent of authenticated tenant settings. */
export const PRODUCT_TAGS = {
  tr: 'tr-TR',
  en: 'en-GB',
  de: 'de-DE',
  ru: 'ru-RU',
  fr: 'fr-FR',
  es: 'es-ES',
  it: 'it-IT',
  pt: 'pt-BR',
  nl: 'nl-NL',
  pl: 'pl-PL',
  uk: 'uk-UA',
  ar: 'ar-SA',
  ja: 'ja-JP',
  ko: 'ko-KR',
  zh: 'zh-CN',
  hi: 'hi-IN',
} as const;
