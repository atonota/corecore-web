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
 * Dil düğmesinde sunulan diller (AJA-1772). Her dilin adı kendi dilinde yazılır.
 * `tag` biçimler için kullanılan tam dil etiketidir.
 * `language` metin kataloğunun dilidir. `<html lang>` değerine yazılır (IC-14).
 * Almanca kataloğu henüz yoktur.
 * Çeviri işi katalog ekleyene kadar Almanca seçimde tarih, sayı ve Ant Design metinleri Almanca olur.
 * Uygulamanın kendi metinleri İngilizce katalogdan gelir (IC-16).
 */
export const UI_LOCALES = [
  { tag: 'en-GB', name: 'English (UK)', language: 'en' },
  { tag: 'tr-TR', name: 'Türkçe', language: 'tr' },
  { tag: 'de-DE', name: 'Deutsch', language: 'en' },
] as const satisfies readonly { tag: string; name: string; language: AppLanguage }[];

export type LocaleTag = (typeof UI_LOCALES)[number]['tag'];

/** Arayüzün tek yedek dili. Karar 44: İngiliz İngilizcesi. */
export const FALLBACK_LOCALE: LocaleTag = 'en-GB';

/**
 * Ham dil değerini sunulan bir dil etiketine eşler. Büyük ve küçük harf fark etmez.
 * Örnek: `de` için `de-DE`, `en-US` için `en-GB`. Sunulmayan dil `undefined` döner.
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
 * Arayüz dilini seçer (AJA-1772). Sıra şöyledir: kullanıcı profili, kiracı ayarı, yedek dil.
 * Tarayıcı dili hiç okunmaz. Bu yüzden tarayıcı kayıtlı seçimi ezmez.
 */
export function resolveLocale(
  profile: string | null | undefined,
  tenant?: string | null | undefined,
): LocaleTag {
  return matchLocale(profile) ?? matchLocale(tenant) ?? FALLBACK_LOCALE;
}

/** Bir dilin metin kataloğu. Örnek: Almanca katalog gelene kadar `de-DE` için `en`. */
export function catalogLanguage(tag: LocaleTag): AppLanguage {
  return UI_LOCALES.find((entry) => entry.tag === tag)?.language ?? FALLBACK_LANGUAGE;
}

/** Bir katalog dilinin varsayılan etiketi. Örnek: `en` için `en-GB`. */
export function defaultLocaleOf(language: AppLanguage): LocaleTag {
  return UI_LOCALES.find((entry) => entry.language === language)?.tag ?? FALLBACK_LOCALE;
}

/**
 * Açılış verisindeki açık dillerin kodları (AJA-4772). Kaynak `languages[].code` alanıdır.
 * Liste sitenin etkin dil kayıtlarıdır. Örnek: `en` ve `tr`.
 * Bozuk kayıt atlanır. Liste yoksa sonuç boştur.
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
