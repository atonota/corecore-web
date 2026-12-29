/**
 * International person name order and country code rules (CW-P18, CC-P264).
 * This module has zero external dependencies so it fits safely within the initial load budget.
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

/** Countries whose person name convention places the family name before the given name. */
const FAMILY_FIRST_REGIONS: ReadonlySet<string> = new Set(
  'CN HK HU JP KP KR MN MO TW VN'.split(' '),
);

/** Language subtags that default to family-first when no country rule or explicit order is set (CC-P264). */
const FAMILY_FIRST_LANGUAGES: ReadonlySet<string> = new Set('hu ja ko vi zh'.split(' '));

/** Country names the platform does not list, as `folded name:ISO code`. */
const COUNTRY_NAME_ALIASES =
  'turkiye:TR,turkey:TR,deutschland:DE,schweiz:CH,suisse:CH,svizzera:CH,uk:GB,great britain:GB,' +
  'usa:US,united states of america:US,korea republic of:KR,republic of korea:KR,' +
  'russian federation:RU,czech republic:CZ,viet nam:VN,taiwan province of china:TW';

let cachedRegionNamesEn: Intl.DisplayNames | null | undefined;
let cachedCountryNameMap: Map<string, string> | undefined;

function regionNames(tag: string): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([tag], { type: 'region', fallback: 'none' });
  } catch {
    return null;
  }
}

function regionLabel(names: Intl.DisplayNames, code: string): string | undefined {
  try {
    return names.of(code);
  } catch {
    return undefined;
  }
}

function foldCountryLabel(raw: string): string {
  return raw
    .replace(/[İIı]/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isRealIsoCountry(code: string): boolean {
  if (code === 'ZZ') return false;
  if (code === 'XK') return true;
  if (cachedRegionNamesEn === undefined) cachedRegionNamesEn = regionNames('en');
  return !cachedRegionNamesEn || Boolean(regionLabel(cachedRegionNamesEn, code));
}

function getCountryNameMap(): Map<string, string> {
  if (cachedCountryNameMap) return cachedCountryNameMap;
  const map = new Map(
    COUNTRY_NAME_ALIASES.split(',').map((entry) => entry.split(':') as [string, string]),
  );
  for (const tag of ['en', 'tr']) {
    const display = regionNames(tag);
    if (!display) continue;
    for (let first = 65; first <= 90; first += 1) {
      for (let second = 65; second <= 90; second += 1) {
        const code = String.fromCharCode(first, second);
        const label = code === 'ZZ' ? undefined : regionLabel(display, code);
        const folded = label ? foldCountryLabel(label) : '';
        if (folded && !map.has(folded)) map.set(folded, code);
      }
    }
  }
  cachedCountryNameMap = map;
  return map;
}

/**
 * Resolves a two-letter ISO 3166-1 alpha-2 country code or a country name (such as
 * `Turkey` or `Germany`, including localized names) to its uppercase two-letter ISO code. Unknown or private codes yield `undefined`.
 */
export function resolveCountryCode(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^[A-Za-z]{2}$/.test(trimmed)) {
    const upper = trimmed.toUpperCase();
    return isRealIsoCountry(upper) ? upper : undefined;
  }
  return getCountryNameMap().get(foldCountryLabel(trimmed));
}

function cleanRegion(raw: string | null | undefined): string | undefined {
  return resolveCountryCode(raw);
}

/**
 * Resolves the person name field order from the server rule.
 * 1. An explicit server `nameOrder` (`given_first` or `family_first`) wins.
 * 2. Otherwise the server country (`region`) decides.
 * 3. Without a country, the base language subtag decides (CC-P264 `auto` rule).
 */
export function resolvePersonNameOrder(input?: {
  nameOrder?: ServerNameOrder | string | null | undefined;
  region?: string | null | undefined;
  language?: string | null | undefined;
}): PersonNameOrder {
  const explicit = (input?.nameOrder ?? '').trim().toLowerCase();
  if (explicit === 'family_first') return 'family_first';
  if (explicit === 'given_first') return 'given_first';
  const region = cleanRegion(input?.region);
  if (region) {
    return FAMILY_FIRST_REGIONS.has(region) ? 'family_first' : 'given_first';
  }
  const baseLang = (input?.language ?? '').trim().replace(/_/g, '-').split('-')[0]?.toLowerCase();
  if (baseLang && FAMILY_FIRST_LANGUAGES.has(baseLang)) {
    return 'family_first';
  }
  return 'given_first';
}

/** Formats non-empty person name parts in the resolved order (CC-P264 `PersonName.display_name`). */
export function formatPersonName(
  parts: PersonNameParts,
  options?: {
    nameOrder?: ServerNameOrder | string | null | undefined;
    region?: string | null | undefined;
    language?: string | null | undefined;
  },
): string {
  const order = resolvePersonNameOrder(options);
  const family = [parts.lastName, parts.secondLastName];
  const ordered =
    order === 'family_first' ? [...family, parts.firstName] : [parts.firstName, ...family];
  return [parts.title, ...ordered]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' ');
}
