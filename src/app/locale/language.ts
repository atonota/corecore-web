/** Languages of the hand-written UI text tables. Order does not matter. */
export const SUPPORTED_LANGUAGES = ['tr', 'en'] as const;

export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * Root languages of the message catalogue (CW-P6). Their translations come later.
 * A missing text falls back: full tag, root language, `en-GB`. See `variantChainFor`.
 */
export const CATALOG_LANGUAGES = [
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

export type CatalogLanguage = (typeof CATALOG_LANGUAGES)[number];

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

/** The `fi-FI` catalogue of the e2e build leaves out three keys (CW-P20). See `e2e-catalogs.ts`. */
export const FINNISH_TEST_TAG = 'fi-FI';

/**
 * Languages offered in the language button (AJA-1772, CW-P6).
 * The order follows the target markets of 26 December 2026: Turkey first, then Russia, the United Kingdom,
 * the United States, Canada, Switzerland, Sweden, Norway, Finland, France, Germany, Spain and Australia.
 * Each language's name is written in that language.
 * `tag` is the full locale tag used for formats and for the variant catalogue.
 * `language` is the language of the hand-written text tables: Turkish or the fallback English.
 * The message catalogue root is the tag's own language (`CATALOG_LANGUAGES`).
 * `<html lang>` gets the default tag of `language` (`defaultLocaleOf`, IC-14).
 */
export const UI_LOCALES = [
  { tag: 'tr-TR', name: 'Türkçe', language: 'tr' },
  { tag: 'ru-RU', name: 'Русский', language: 'en' },
  { tag: 'en-GB', name: 'English (UK)', language: 'en' },
  { tag: 'en-US', name: 'English (US)', language: 'en' },
  { tag: 'en-CA', name: 'English (Canada)', language: 'en' },
  { tag: 'fr-CA', name: 'Français (Canada)', language: 'en' },
  { tag: 'de-CH', name: 'Deutsch (Schweiz)', language: 'en' },
  { tag: 'fr-CH', name: 'Français (Suisse)', language: 'en' },
  { tag: 'it-CH', name: 'Italiano (Svizzera)', language: 'en' },
  { tag: 'sv-SE', name: 'Svenska', language: 'en' },
  { tag: 'nb-NO', name: 'Norsk bokmål', language: 'en' },
  { tag: 'fi-FI', name: 'Suomi', language: 'en' },
  { tag: 'fr-FR', name: 'Français', language: 'en' },
  { tag: 'de-DE', name: 'Deutsch', language: 'en' },
  { tag: 'es-ES', name: 'Español', language: 'en' },
  { tag: 'en-AU', name: 'English (Australia)', language: 'en' },
] as const satisfies readonly { tag: string; name: string; language: AppLanguage }[];

export type LocaleTag = (typeof UI_LOCALES)[number]['tag'];

/** Variant tags with their own catalogue difference (CW-P6). Other variants use their root catalogue. */
export const SWISS_GERMAN: LocaleTag = 'de-CH';
export const CANADIAN_FRENCH: LocaleTag = 'fr-CA';

/** Default tag of each catalogue language. Example: `de` gives `de-DE`, not `de-CH`. */
const DEFAULT_TAGS: Record<CatalogLanguage, LocaleTag> = {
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

/** The UI's single fallback language. Decision 44: British English. */
export const FALLBACK_LOCALE: LocaleTag = 'en-GB';

/**
 * Maps a raw language value to a supported locale tag. Case does not matter.
 * Example: `de` gives `de-DE`, `en-NZ` gives `en-GB`. An unsupported language returns `undefined`.
 */
export function matchLocale(raw: string | null | undefined): LocaleTag | undefined {
  const code = (raw ?? '').trim().replace(/_/g, '-').toLowerCase();
  if (!code) return undefined;
  const exact = UI_LOCALES.find((entry) => entry.tag.toLowerCase() === code);
  if (exact) return exact.tag;
  const base = code.split('-')[0] ?? '';
  return (CATALOG_LANGUAGES as readonly string[]).includes(base)
    ? DEFAULT_TAGS[base as CatalogLanguage]
    : undefined;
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

/** The text catalogue of a language. Example: `en` for `en-GB`. */
export function catalogLanguage(tag: LocaleTag): AppLanguage {
  return UI_LOCALES.find((entry) => entry.tag === tag)?.language ?? FALLBACK_LANGUAGE;
}

/** The default tag of a catalogue language. Example: `en-GB` for `en`. */
export function defaultLocaleOf(language: AppLanguage): LocaleTag {
  return DEFAULT_TAGS[language] ?? FALLBACK_LOCALE;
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

/** Languages of the public product page. They do not depend on the settings of a signed-in tenant. */
export const PRODUCT_TAGS = { tr: 'tr-TR', en: 'en-GB' } as const satisfies Record<
  AppLanguage,
  LocaleTag
>;
