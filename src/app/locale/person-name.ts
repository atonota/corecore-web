/**
 * International person name order and country code rules (CW-P18, CC-P264).
 */
export type PersonNameOrder = 'given_first' | 'family_first';
export type ServerNameOrder = PersonNameOrder | 'auto';

export interface PersonNameParts {
  firstName?: string | null | undefined;
  lastName?: string | null | undefined;
  secondLastName?: string | null | undefined;
  title?: string | null | undefined;
  pronunciation?: string | null | undefined;
}

/** Countries and languages whose convention puts the family name first. */
const FAMILY_FIRST_REGIONS = 'CN HK HU JP KP KR MN MO TW VN';
const FAMILY_FIRST_LANGUAGES = ['hu', 'ja', 'ko', 'vi', 'zh'];

let countryNames: Map<string, string> | undefined;
const displayNames: Record<string, Intl.DisplayNames> = {};

const fold = (raw: string): string =>
  raw
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toLowerCase();

function regionName(tag: string, code: string): string | undefined {
  try {
    displayNames[tag] ??= new Intl.DisplayNames([tag], { type: 'region', fallback: 'none' });
    return displayNames[tag].of(code);
  } catch {
    // Without `Intl.DisplayNames` every two-letter code is accepted.
    return code;
  }
}

/** English and Turkish country names (`Turkey`, `Türkiye`, `Almanya`) mapped to ISO codes. */
function nameMap(): Map<string, string> {
  if (countryNames) return countryNames;
  countryNames = new Map([
    ['turkey', 'TR'],
    ['usa', 'US'],
    ['uk', 'GB'],
  ]);
  for (const tag of ['en', 'tr']) {
    for (let index = 0; index < 676; index += 1) {
      const code = String.fromCharCode(65 + index / 26, 65 + (index % 26));
      const label = code === 'ZZ' ? undefined : regionName(tag, code);
      if (label && !countryNames.has(fold(label))) countryNames.set(fold(label), code);
    }
  }
  return countryNames;
}

/**
 * Resolves an ISO 3166-1 alpha-2 code or a country name (`Turkey`, `Germany`, `Türkiye`) to the
 * upper-case ISO code. Unknown and private codes give `undefined`.
 */
export function resolveCountryCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const code = raw.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code)) return code === 'XK' || regionName('en', code) ? code : undefined;
  return nameMap().get(fold(raw));
}

/**
 * Resolves the person name field order: an explicit server `nameOrder` wins, then the country
 * (`region`), then the base language (CC-P264 `auto` rule).
 */
export function resolvePersonNameOrder(input?: {
  nameOrder?: ServerNameOrder | string | null | undefined;
  region?: string | null | undefined;
  language?: string | null | undefined;
}): PersonNameOrder {
  const explicit = input?.nameOrder;
  if (explicit === 'family_first' || explicit === 'given_first') return explicit;
  const region = resolveCountryCode(input?.region);
  const language = (input?.language ?? '').toLowerCase().split(/[-_]/)[0] ?? '';
  const familyFirst = region
    ? FAMILY_FIRST_REGIONS.includes(region)
    : FAMILY_FIRST_LANGUAGES.includes(language);
  return familyFirst ? 'family_first' : 'given_first';
}

/** Joins the non-empty name parts in the resolved order (CC-P264 `PersonName.display_name`). */
export function formatPersonName(
  parts: PersonNameParts,
  options?: Parameters<typeof resolvePersonNameOrder>[0],
): string {
  const family = [parts.lastName, parts.secondLastName];
  const ordered =
    resolvePersonNameOrder(options) === 'family_first'
      ? [...family, parts.firstName]
      : [parts.firstName, ...family];
  return [parts.title, ...ordered]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' ');
}
