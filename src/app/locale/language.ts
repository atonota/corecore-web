/** Catalogue languages supported by the UI. Order follows target markets. */
export const SUPPORTED_LANGUAGES = [
  'tr',
  'en',
  'ru',
  'de',
  'fr',
  'it',
  'sv',
  'nb',
  'fi',
  'es',
] as const;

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
 * Maps the user language from the boot data to a UI catalogue language.
 * Example: `en-US` -> `en`, `fr-CA` -> `fr`. An empty or unsupported language falls back to `en`.
 */
export function resolveLanguage(raw: string | null | undefined): AppLanguage {
  const code = (raw ?? '').trim().toLowerCase();
  if (isSupported(code)) return code;
  const base = code.split(/[-_]/)[0] ?? '';
  return isSupported(base) ? base : FALLBACK_LANGUAGE;
}

/**
 * Target market locales offered in the language selector (CW-P6).
 * Ordered by target market priority: Turkey (home market), Russia, United Kingdom, United States,
 * Canada, Switzerland, Sweden, Norway, Finland, France, Germany, Spain and Australia.
 * Each language's name is written in that language (autonym).
 * `tag` is the full locale tag used for formatting and variant lookup.
 * `language` is the root text catalogue language.
 */
const RAW_UI_LOCALES = [
  ['tr-TR', 'Türkçe'],
  ['ru-RU', 'Русский'],
  ['en-GB', 'English (UK)'],
  ['en-US', 'English (US)'],
  ['en-CA', 'English (Canada)'],
  ['fr-CA', 'Français (Canada)'],
  ['de-CH', 'Deutsch (Schweiz)'],
  ['fr-CH', 'Français (Suisse)'],
  ['it-CH', 'Italiano (Svizzera)'],
  ['sv-SE', 'Svenska'],
  ['nb-NO', 'Norsk bokmål'],
  ['fi-FI', 'Suomi'],
  ['fr-FR', 'Français'],
  ['de-DE', 'Deutsch'],
  ['es-ES', 'Español'],
  ['en-AU', 'English (Australia)'],
] as const;

export type LocaleTag = (typeof RAW_UI_LOCALES)[number][0];

export const UI_LOCALES: readonly { tag: LocaleTag; name: string; language: AppLanguage }[] =
  RAW_UI_LOCALES.map(([tag, name]) => ({
    tag,
    name,
    language: tag.slice(0, 2) as AppLanguage,
  }));

/** The UI's single fallback locale. Decision 44: British English. */
export const FALLBACK_LOCALE: LocaleTag = 'en-GB';

/** Named variant tags exported so message catalogues do not repeat format locale literals. */
export const SWISS_GERMAN_LOCALE: LocaleTag = 'de-CH';
export const CANADIAN_FRENCH_LOCALE: LocaleTag = 'fr-CA';

/** Canonical default tag for each root catalogue language when no variant region is given. */
const DEFAULT_LOCALE_BY_LANGUAGE: Record<AppLanguage, LocaleTag> = {
  tr: 'tr-TR',
  en: 'en-GB',
  ru: 'ru-RU',
  de: 'de-DE',
  fr: 'fr-FR',
  it: 'it-CH',
  sv: 'sv-SE',
  nb: 'nb-NO',
  fi: 'fi-FI',
  es: 'es-ES',
};

/**
 * Maps a raw language value to a supported locale tag. Case does not matter.
 * Example: `de` gives `de-DE`, `fr` gives `fr-FR`, `en-US` gives `en-US`, `en-NZ` gives `en-GB`.
 * An unsupported language returns `undefined`.
 */
export function matchLocale(raw: string | null | undefined): LocaleTag | undefined {
  const code = (raw ?? '').trim().replace(/_/g, '-').toLowerCase();
  if (!code) return undefined;
  const exact = UI_LOCALES.find((entry) => entry.tag.toLowerCase() === code);
  if (exact) return exact.tag;
  const base = code.split('-')[0] ?? '';
  return isSupported(base) ? defaultLocaleOf(base) : undefined;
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

/** The root text catalogue language of a locale tag. */
export function catalogLanguage(tag: LocaleTag): AppLanguage {
  return UI_LOCALES.find((entry) => entry.tag === tag)?.language ?? FALLBACK_LANGUAGE;
}

/** The canonical default tag of a catalogue language. Example: `en-GB` for `en`, `de-DE` for `de`. */
export function defaultLocaleOf(language: AppLanguage): LocaleTag {
  return DEFAULT_LOCALE_BY_LANGUAGE[language] ?? FALLBACK_LOCALE;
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
