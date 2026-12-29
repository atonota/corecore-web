/**
 * International person name, phone number (E.164 and server display format) and Unicode e-mail
 * (IDNA2008 + EAI / RFC 6531) rules (CW-P18, CC-P264, CC-P266, CC-P278).
 *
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
const FAMILY_FIRST_REGIONS: ReadonlySet<string> = new Set([
  'CN',
  'HK',
  'HU',
  'JP',
  'KP',
  'KR',
  'MN',
  'MO',
  'TW',
  'VN',
]);

/** Language subtags that default to family-first when no country rule or explicit order is set (CC-P264). */
const FAMILY_FIRST_LANGUAGES: ReadonlySet<string> = new Set(['hu', 'ja', 'ko', 'vi', 'zh']);

let cachedRegionNamesEn: Intl.DisplayNames | null | undefined;
let cachedCountryNameMap: Map<string, string> | undefined;

function getRegionNamesEn(): Intl.DisplayNames | null {
  if (cachedRegionNamesEn !== undefined) return cachedRegionNamesEn;
  try {
    cachedRegionNamesEn = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  } catch {
    cachedRegionNamesEn = null;
  }
  return cachedRegionNamesEn;
}

function foldCountryLabel(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isRealIsoCountry(code: string): boolean {
  if (!/^[A-Z]{2}$/.test(code) || code === 'ZZ') return false;
  if (code === 'XK') return true;
  const names = getRegionNamesEn();
  if (!names) return true;
  try {
    return Boolean(names.of(code));
  } catch {
    return false;
  }
}

function getCountryNameMap(): Map<string, string> {
  if (cachedCountryNameMap) return cachedCountryNameMap;
  const map = new Map<string, string>([
    ['turkiye', 'TR'],
    ['turkey', 'TR'],
    ['deutschland', 'DE'],
    ['schweiz', 'CH'],
    ['suisse', 'CH'],
    ['svizzera', 'CH'],
    ['uk', 'GB'],
    ['great britain', 'GB'],
    ['usa', 'US'],
    ['united states of america', 'US'],
    ['korea republic of', 'KR'],
    ['republic of korea', 'KR'],
    ['russian federation', 'RU'],
    ['czech republic', 'CZ'],
    ['viet nam', 'VN'],
    ['taiwan province of china', 'TW'],
  ]);
  const locales = ['en', 'tr'];
  for (const tag of locales) {
    let display: Intl.DisplayNames | undefined;
    try {
      display = new Intl.DisplayNames([tag], { type: 'region', fallback: 'none' });
    } catch {
      display = undefined;
    }
    if (!display) continue;
    for (let first = 65; first <= 90; first += 1) {
      for (let second = 65; second <= 90; second += 1) {
        const code = String.fromCharCode(first, second);
        if (code === 'ZZ') continue;
        let label: string | undefined;
        try {
          label = display.of(code);
        } catch {
          label = undefined;
        }
        if (label) {
          const folded = foldCountryLabel(label);
          if (folded && !map.has(folded)) map.set(folded, code);
        }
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

function cleanRuleRegion(raw: string | null | undefined): string | undefined {
  const code = (raw ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : undefined;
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

export type PhoneDisplayStyle = 'national' | 'international';

export interface PhoneRegionRule {
  readonly region: string;
  readonly countryCode: string;
  readonly trunkPrefix: string;
  readonly internationalPrefix?: string | undefined;
  readonly displayGroups: readonly number[];
  readonly keepLeadingZero?: boolean | undefined;
  readonly nationalLength?: number | readonly number[] | undefined;
  /** Corporate or special national numbers valid without trunk prefix (such as TR `444 12 34`). */
  readonly specialNationalPattern?: RegExp | undefined;
}

export interface PhoneFormatOptions {
  region?: string | null | undefined;
  phoneFormat?: PhoneDisplayStyle | 'local' | null | undefined;
  phoneRule?: Partial<PhoneRegionRule> | null | undefined;
  language?: string | null | undefined;
}

const SPECIAL_NATIONAL_PATTERNS: Readonly<Record<string, RegExp>> = {
  TR: /^444[0-9]{4}$/,
  KR: /^1[568][0-9]{6}$/,
  AU: /^(?:13[0-9]{4}|1[38]00[0-9]{6})$/,
  CN: /^(?:[48]00[0-9]{7}|95[0-9]{3,10})$/,
};

// Compact country phone rules: `REGION:CC:TRUNK:IDD:GROUPS:LENGTHS[:keep0]`.
const COMPACT_PHONE_RULES = [
  'TR:90:0:00:3,3,2,2:10',
  'CH:41:0:00:2,3,2,2:9',
  'DE:49:0:00:2,7:5-13',
  'GB:44:0:00:2,4,4:7-10',
  'FR:33:0:00:1,2,2,2,2:9',
  'IT:39::00:2,4,4:6-11:keep0',
  'US:1:1:011:3,3,4:10',
  'CA:1:1:011:3,3,4:10',
  'RU:7:8:810:3,3,2,2:10',
  'KZ:7:8:810:3,3,2,2:10',
  'NL:31:0:00:2,3,4:7-11',
  'BE:32:0:00:2,3,2,2:8-9',
  'AT:43:0:00:1,7:4-13',
  'ES:34::00:3,3,3:9',
  'PL:48::00:3,3,3:9',
  'SE:46:0:00:2,3,2,2:6-10',
  'NO:47::00:2,2,2,2:5,8',
  'FI:358:0:00:2,3,4:5-12',
  'DK:45::00:2,2,2,2:8',
  'IE:353:0:00:2,3,4:7-10',
  'PT:351::00:3,3,3:9',
  'GR:30::00:3,3,4:10',
  'JP:81:0:010:2,4,4:8-11',
  'KR:82:0:001:2,4,4:8-11',
  'CN:86:0:00:3,4,4:8-12',
  'HU:36:06:00:2,3,4:8-9',
  'AE:971:0:00:2,3,4:7-9',
  'SA:966:0:00:2,3,4:8-10',
  'AU:61:0:0011:1,4,4:9',
  'NZ:64:0:00:2,3,4:7-10',
  'IN:91:0:00:5,5:10-11',
  'BR:55:0:00:2,5,4:10-11',
  'MX:52::00:2,4,4:10',
  'AR:54:0:00:2,4,4:10-11',
  'CL:56::00:1,4,4:9',
  'CO:57::00:3,3,4:10',
  'PE:51:0:00:3,3,3:8-9',
  'CZ:420::00:3,3,3:9',
  'SK:421:0:00:3,3,3:9',
  'RO:40:0:00:3,3,3:9',
  'BG:359:0:00:2,3,4:7-9',
  'HR:385:0:00:2,3,4:8-9',
  'RS:381:0:00:2,3,4:8-9',
  'SI:386:0:00:2,3,3:8',
  'UA:380:0:00:2,3,2,2:9',
  'BY:375:8:810:2,3,2,2:9',
  'AZ:994:0:00:2,3,2,2:9',
  'GE:995:0:00:3,2,2,2:9',
  'IL:972:0:00:2,3,4:8-9',
  'EG:20:0:00:2,4,4:8-10',
  'ZA:27:0:00:2,3,4:9',
  'NG:234:0:00:3,3,4:8-10',
  'KE:254:0:00:3,3,3:9',
  'SG:65::001:4,4:8',
  'MY:60:0:00:2,4,4:8-10',
  'TH:66:0:001:2,3,4:8-9',
  'VN:84:0:00:2,3,4:9-10',
  'ID:62:0:001:3,4,4:9-12',
  'PH:63:0:00:3,3,4:10',
  'HK:852::001:4,4:8',
  'TW:886:0:002:2,4,4:8-9',
  'PK:92:0:00:3,3,4:10',
  'QA:974::00:4,4:8',
  'KW:965::00:4,4:8',
  'BH:973::00:4,4:8',
  'OM:968::00:4,4:8',
  'JO:962:0:00:1,4,4:8-9',
  'CY:357::00:2,6:8',
  'LU:352::00:3,3,3:6-11',
];

function decodeLengthSpec(spec: string): number | readonly number[] {
  const parts: number[] = [];
  for (const token of spec.split(',')) {
    const [startRaw = '', endRaw] = token.split('-');
    const start = Number(startRaw);
    if (endRaw !== undefined) {
      const end = Number(endRaw);
      for (let len = start; len <= end; len += 1) parts.push(len);
    } else if (Number.isFinite(start)) {
      parts.push(start);
    }
  }
  return parts.length === 1 ? (parts[0] ?? 10) : parts;
}

const DEFAULT_PHONE_RULES: readonly PhoneRegionRule[] = COMPACT_PHONE_RULES.map((entry) => {
  const [
    region = '',
    countryCode = '',
    trunkPrefix = '',
    idd = '00',
    groups = '3,3,4',
    len = '10',
    flag,
  ] = entry.split(':');
  return {
    region,
    countryCode,
    trunkPrefix,
    internationalPrefix: idd,
    displayGroups: groups.split(',').map(Number),
    ...(flag === 'keep0' ? { keepLeadingZero: true } : {}),
    nationalLength: decodeLengthSpec(len),
    ...(SPECIAL_NATIONAL_PATTERNS[region]
      ? { specialNationalPattern: SPECIAL_NATIONAL_PATTERNS[region] }
      : {}),
  };
});

// Assigned ITU-T E.164 country calling codes so unassigned prefixes (such as `+999...`) are rejected.
const ASSIGNED_E164_CALLING_CODES: ReadonlySet<string> = (() => {
  const codes = new Set<string>([
    '1',
    '7',
    '20',
    '27',
    '30',
    '31',
    '32',
    '33',
    '34',
    '36',
    '39',
    '40',
    '41',
    '43',
    '44',
    '45',
    '46',
    '47',
    '48',
    '49',
    '51',
    '52',
    '53',
    '54',
    '55',
    '56',
    '57',
    '58',
    '60',
    '61',
    '62',
    '63',
    '64',
    '65',
    '66',
    '81',
    '82',
    '84',
    '86',
    '90',
    '91',
    '92',
    '93',
    '94',
    '95',
    '98',
    '211',
    '212',
    '213',
    '216',
    '218',
    '290',
    '291',
    '297',
    '298',
    '299',
    '389',
    '420',
    '421',
    '423',
    '670',
    '672',
    '800',
    '808',
    '850',
    '852',
    '853',
    '855',
    '856',
    '880',
    '881',
    '882',
    '883',
    '886',
    '998',
  ]);
  const ranges: readonly [number, number][] = [
    [220, 258],
    [260, 269],
    [350, 359],
    [370, 383],
    [385, 387],
    [500, 509],
    [590, 599],
    [673, 683],
    [685, 692],
    [960, 968],
    [970, 977],
    [992, 996],
  ];
  for (const [from, to] of ranges) {
    for (let code = from; code <= to; code += 1) codes.add(String(code));
  }
  return codes;
})();

const SHORT_ISLAND_CALLING_CODES: ReadonlySet<string> = new Set([
  '290',
  '297',
  '298',
  '299',
  '350',
  '376',
  '377',
  '378',
  '379',
  '423',
  '500',
  '501',
  '508',
  '672',
  '674',
  '676',
  '677',
  '678',
  '680',
  '681',
  '682',
  '683',
  '685',
  '686',
  '687',
  '688',
  '689',
  '690',
  '691',
  '692',
  '960',
]);

const BIDI_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const LEADING_PAREN_PLUS = /^\(\s*\+([0-9]+)\s*\)/;
const ALLOWED_PHONE_TEXT = /^\+?[0-9\s()./-]+$/;
const E164_DIGITS = /^[1-9][0-9]{6,14}$/;
const RFC3966_EXT_SUFFIX = /;ext=([0-9]{1,6})$/i;
const PAREN_EXT_SUFFIX =
  /\(\s*(?:(?:dah[iİıI]l[iİıI]|dah\.?)(?:\s+no\.?)?|d\.|d:|extension|ext\.?|[iİıI]nt(?:erno|\.?)|x|#)\s*[:=.-]?\s*([0-9]{1,6})\s*\)$/i;
const WORD_EXT_SUFFIX =
  /(?:[\s,;/-]+|(?<=[0-9)]))(?:(?:(?:dah[iİıI]l[iİıI]|dah\.?)(?:\s+no\.?)?|extension|ext\.?|[iİıI]nt(?:erno|\.?))\s*[:=.-]?\s*|d[:.]\s*|[xX#]\s*)([0-9]{1,6})$/i;
const SLASH_EXT_SUFFIX = /^(.+?)\s*\/\s*([0-9]{1,5})$/;

function matchAssignedCallingCode(intlDigits: string): string | undefined {
  for (const width of [3, 2, 1] as const) {
    if (intlDigits.length > width) {
      const candidate = intlDigits.slice(0, width);
      if (ASSIGNED_E164_CALLING_CODES.has(candidate)) return candidate;
    }
  }
  return undefined;
}

function hasBalancedParentheses(value: string): boolean {
  let open = false;
  let digitsInside = 0;
  for (const ch of value) {
    if (ch === '(') {
      if (open) return false;
      open = true;
      digitsInside = 0;
    } else if (ch === ')') {
      if (!open || digitsInside === 0) return false;
      open = false;
    } else if (open && ch >= '0' && ch <= '9') {
      digitsInside += 1;
    }
  }
  return !open;
}

function matchesNationalLength(
  national: string,
  expected: number | readonly number[] | undefined,
  specialPattern?: RegExp,
): boolean {
  if (specialPattern?.test(national)) return true;
  const length = national.length;
  if (length < 4 || length > 14) return false;
  if (expected === undefined) return length >= 6 && length <= 12;
  return typeof expected === 'number' ? length === expected : expected.includes(length);
}

function buildEffectiveRules(options?: PhoneFormatOptions): readonly PhoneRegionRule[] {
  const custom = options?.phoneRule;
  const activeRegion = cleanRuleRegion(custom?.region) ?? cleanRegion(options?.region);
  if (!custom || !activeRegion) return DEFAULT_PHONE_RULES;
  const base = DEFAULT_PHONE_RULES.find((rule) => rule.region === activeRegion);
  const countryCode = (custom.countryCode ?? base?.countryCode ?? '').replace(/\D/g, '');
  if (!countryCode) return DEFAULT_PHONE_RULES;
  const merged: PhoneRegionRule = {
    region: activeRegion,
    countryCode,
    trunkPrefix: custom.trunkPrefix ?? base?.trunkPrefix ?? '',
    internationalPrefix: custom.internationalPrefix ?? base?.internationalPrefix ?? '00',
    displayGroups:
      custom.displayGroups && custom.displayGroups.length > 0
        ? custom.displayGroups
        : (base?.displayGroups ?? [3, 3, 4]),
    keepLeadingZero: custom.keepLeadingZero ?? base?.keepLeadingZero,
    nationalLength: custom.nationalLength ?? base?.nationalLength,
    specialNationalPattern: custom.specialNationalPattern ?? base?.specialNationalPattern,
  };
  return [merged, ...DEFAULT_PHONE_RULES.filter((rule) => rule.region !== activeRegion)];
}

function matchRuleByCountryCode(
  intlDigits: string,
  rules: readonly PhoneRegionRule[],
  preferredRegion?: string,
): PhoneRegionRule | undefined {
  const candidates = rules
    .filter((rule) => intlDigits.startsWith(rule.countryCode))
    .sort((left, right) => right.countryCode.length - left.countryCode.length);
  if (candidates.length === 0) return undefined;
  const longest = candidates[0]?.countryCode.length ?? 0;
  const top = candidates.filter((rule) => rule.countryCode.length === longest);
  return preferredRegion ? (top.find((rule) => rule.region === preferredRegion) ?? top[0]) : top[0];
}

/**
 * Strips an optional parenthesized national trunk prefix right after an international calling code,
 * such as `+49 (0)30 1234567`, `+49 (030) 1234567` or `0049 (0)30 1234567`, while preserving
 * countries whose leading zero is part of the dialable E.164 number (such as Italy `+39 (06) ...`).
 */
function stripParenthesizedInternationalTrunk(
  rawBody: string,
  prefixDigits: string,
  rule: PhoneRegionRule | undefined,
  callingCode: string | undefined,
): string {
  if (rule?.keepLeadingZero || callingCode === '379') return rawBody;
  const trunk = rule ? rule.trunkPrefix : '0';
  if (!trunk) return rawBody;

  let idx = 0;
  let matched = 0;
  while (idx < rawBody.length && matched < prefixDigits.length) {
    const ch = rawBody[idx] ?? '';
    if (ch >= '0' && ch <= '9') {
      if (ch !== prefixDigits[matched]) return rawBody;
      matched += 1;
      idx += 1;
    } else if (/[\s./-]/.test(ch)) {
      idx += 1;
    } else {
      return rawBody;
    }
  }
  if (matched < prefixDigits.length) return rawBody;
  while (idx < rawBody.length && /[\s./-]/.test(rawBody[idx] ?? '')) {
    idx += 1;
  }
  if (rawBody[idx] !== '(') return rawBody;
  const closeIdx = rawBody.indexOf(')', idx + 1);
  if (closeIdx === -1) return rawBody;
  const inside = rawBody.slice(idx + 1, closeIdx).trim();
  if (inside === trunk) {
    return `${rawBody.slice(0, idx)} ${rawBody.slice(closeIdx + 1)}`;
  }
  if (rule && trunk === '0' && /^0[1-9][0-9]*$/.test(inside)) {
    return `${rawBody.slice(0, idx)}(${inside.slice(1)})${rawBody.slice(closeIdx + 1)}`;
  }
  return rawBody;
}

function parseInternationalDigits(
  intlDigits: string,
  rules: readonly PhoneRegionRule[],
  preferredRegion?: string,
): string | null {
  if (!E164_DIGITS.test(intlDigits)) return null;
  const rule = matchRuleByCountryCode(intlDigits, rules, preferredRegion);
  if (rule) {
    const national = intlDigits.slice(rule.countryCode.length);
    if (!rule.keepLeadingZero && rule.trunkPrefix === '0' && national.startsWith('0')) {
      return null;
    }
    if (!matchesNationalLength(national, rule.nationalLength, rule.specialNationalPattern)) {
      return null;
    }
    return `+${intlDigits}`;
  }

  const callingCode = matchAssignedCallingCode(intlDigits);
  if (!callingCode) return null;
  const national = intlDigits.slice(callingCode.length);
  if (callingCode !== '379' && national.startsWith('0')) return null;
  const minLength = SHORT_ISLAND_CALLING_CODES.has(callingCode) ? 4 : 6;
  if (national.length < minLength || national.length > 12) return null;
  return `+${intlDigits}`;
}

function parseBaseE164Phone(rawCleanedBase: string, options?: PhoneFormatOptions): string | null {
  if (rawCleanedBase === '') return null;
  const cleanedBase = rawCleanedBase.replace(LEADING_PAREN_PLUS, '+$1');
  if (!ALLOWED_PHONE_TEXT.test(cleanedBase) || !hasBalancedParentheses(cleanedBase)) {
    return null;
  }
  const hasPlus = cleanedBase.startsWith('+');
  const rawDigits = cleanedBase.replace(/\D/g, '');
  if (rawDigits.length === 0) return null;

  const activeRegion = cleanRegion(options?.region) ?? cleanRuleRegion(options?.phoneRule?.region);
  const rules = buildEffectiveRules(options);

  if (hasPlus) {
    const afterPlus = cleanedBase.slice(1).trimStart();
    const prelimRule = matchRuleByCountryCode(rawDigits, rules, activeRegion);
    const prelimCc = prelimRule?.countryCode ?? matchAssignedCallingCode(rawDigits);
    const normalizedBody = prelimCc
      ? stripParenthesizedInternationalTrunk(afterPlus, prelimCc, prelimRule, prelimCc)
      : afterPlus;
    return parseInternationalDigits(normalizedBody.replace(/\D/g, ''), rules, activeRegion);
  }

  const activeRule = activeRegion ? rules.find((rule) => rule.region === activeRegion) : undefined;
  const iddPrefix = activeRule?.internationalPrefix ?? '00';
  if (iddPrefix && rawDigits.startsWith(iddPrefix)) {
    const restRaw = rawDigits.slice(iddPrefix.length);
    const prelimRule = matchRuleByCountryCode(restRaw, rules, activeRegion);
    const prelimCc = prelimRule?.countryCode ?? matchAssignedCallingCode(restRaw);
    const normalizedBody = prelimCc
      ? stripParenthesizedInternationalTrunk(
          cleanedBase,
          `${iddPrefix}${prelimCc}`,
          prelimRule,
          prelimCc,
        )
      : cleanedBase;
    const allDigits = normalizedBody.replace(/\D/g, '');
    return parseInternationalDigits(allDigits.slice(iddPrefix.length), rules, activeRegion);
  }

  if (!activeRule) return null;

  let national = rawDigits;
  if (activeRule.countryCode === '1' && activeRule.trunkPrefix === '1') {
    if (rawDigits.length === 11 && rawDigits.startsWith('1')) {
      national = rawDigits.slice(1);
    }
  } else if (
    !activeRule.keepLeadingZero &&
    activeRule.trunkPrefix &&
    rawDigits.startsWith(activeRule.trunkPrefix) &&
    !activeRule.specialNationalPattern?.test(rawDigits)
  ) {
    national = rawDigits.slice(activeRule.trunkPrefix.length);
  }

  if (national.length === 0 || (!activeRule.keepLeadingZero && national.startsWith('0'))) {
    return null;
  }
  if (
    !matchesNationalLength(national, activeRule.nationalLength, activeRule.specialNationalPattern)
  ) {
    return null;
  }

  const combined = `${activeRule.countryCode}${national}`;
  return E164_DIGITS.test(combined) ? `+${combined}` : null;
}

function extractExplicitExtension(cleaned: string): { base: string; ext?: string } {
  const rfcMatch = RFC3966_EXT_SUFFIX.exec(cleaned);
  if (rfcMatch?.[1]) {
    return { base: cleaned.slice(0, rfcMatch.index).trim(), ext: rfcMatch[1] };
  }
  const parenMatch = PAREN_EXT_SUFFIX.exec(cleaned);
  if (parenMatch?.[1]) {
    return { base: cleaned.slice(0, parenMatch.index).trim(), ext: parenMatch[1] };
  }
  const wordMatch = WORD_EXT_SUFFIX.exec(cleaned);
  if (wordMatch?.[1]) {
    return { base: cleaned.slice(0, wordMatch.index).trim(), ext: wordMatch[1] };
  }
  return { base: cleaned };
}

/**
 * Normalizes a phone number to canonical E.164 format (`+41446681800`, or `+902125550123;ext=104`
 * when an extension is supplied) without inventing digits.
 * Returns `''` for empty input and `null` when the input is incomplete or malformed.
 */
export function toE164Phone(raw: string, options?: PhoneFormatOptions): string | null {
  const cleaned = raw.replace(BIDI_MARKS, '').trim();
  if (cleaned === '') return '';

  const { base, ext } = extractExplicitExtension(cleaned);
  if (ext !== undefined) {
    const parsedBase = parseBaseE164Phone(base, options);
    return parsedBase ? `${parsedBase};ext=${ext}` : null;
  }

  const slashMatch = SLASH_EXT_SUFFIX.exec(cleaned);
  if (slashMatch?.[1] && slashMatch[2]) {
    const beforeSlash = parseBaseE164Phone(slashMatch[1].trim(), options);
    if (beforeSlash) {
      return `${beforeSlash};ext=${slashMatch[2]}`;
    }
  }

  return parseBaseE164Phone(cleaned, options);
}

function groupNationalDigits(national: string, rule: PhoneRegionRule): string[] {
  let groups = rule.displayGroups;
  if (rule.region === 'TR' && rule.specialNationalPattern?.test(national)) {
    groups = [3, 2, 2];
  } else if (rule.region === 'DE' && /^1[567]/.test(national)) {
    groups = [4, national.length - 4];
  } else if (rule.region === 'JP' && national.length === 9 && /^[36]/.test(national)) {
    groups = [1, 4, 4];
  } else if (rule.region === 'KR') {
    if (rule.specialNationalPattern?.test(national)) {
      groups = [4, 4];
    } else if (national.startsWith('2')) {
      groups = [1, Math.max(3, national.length - 5), 4];
    } else if (national.length === 9) {
      groups = [2, 3, 4];
    }
  } else if (rule.region === 'AU' && rule.specialNationalPattern?.test(national)) {
    groups = national.length === 6 ? [2, 2, 2] : [4, 3, 3];
  } else if (rule.region === 'CN' && /^[48]00/.test(national)) {
    groups = [3, 3, 4];
  }
  const parts: string[] = [];
  let cursor = 0;
  for (const width of groups) {
    if (cursor >= national.length || width <= 0) break;
    parts.push(national.slice(cursor, cursor + width));
    cursor += width;
  }
  if (cursor < national.length) {
    parts.push(national.slice(cursor));
  }
  return parts;
}

function formatExtensionLabel(ext: string, language?: string | null): string {
  const isTurkish = (language ?? '').trim().toLowerCase().startsWith('tr');
  return isTurkish ? ` dahili ${ext}` : ` ext. ${ext}`;
}

/**
 * Formats a phone number for display in the style chosen by the server (`national` or `international`).
 * Returns unparseable values unchanged so broken data never crashes the screen.
 */
export function formatPhone(raw: string, options?: PhoneFormatOptions): string {
  const e164WithExt = toE164Phone(raw, options);
  if (!e164WithExt) return raw;

  const { base: e164, ext } = extractExplicitExtension(e164WithExt);
  const extSuffix = ext ? formatExtensionLabel(ext, options?.language) : '';

  const activeRegion = cleanRegion(options?.region) ?? cleanRuleRegion(options?.phoneRule?.region);
  const rules = buildEffectiveRules(options);
  const intlDigits = e164.slice(1);
  const rule = matchRuleByCountryCode(intlDigits, rules, activeRegion);
  if (!rule) return `${e164}${extSuffix}`;

  const national = intlDigits.slice(rule.countryCode.length);
  const parts = groupNationalDigits(national, rule);
  if (parts.length === 0) return `${e164}${extSuffix}`;

  const style: PhoneDisplayStyle =
    options?.phoneFormat === 'national' || options?.phoneFormat === 'local'
      ? 'national'
      : 'international';
  const showNational = style === 'national' && (!activeRegion || activeRegion === rule.region);

  if (showNational) {
    if (rule.countryCode === '1' && parts.length === 3) {
      return `(${parts[0]}) ${parts[1]}-${parts[2]}${extSuffix}`;
    }
    const omitTrunk = Boolean(rule.specialNationalPattern?.test(national));
    const first = omitTrunk ? (parts[0] ?? '') : `${rule.trunkPrefix}${parts[0] ?? ''}`;
    return `${[first, ...parts.slice(1)].join(' ')}${extSuffix}`;
  }

  if (rule.countryCode === '1' && parts.length === 3) {
    return `+1 ${parts[0]}-${parts[1]}-${parts[2]}${extSuffix}`;
  }
  return `+${rule.countryCode} ${parts.join(' ')}${extSuffix}`;
}

// RFC 3492 Bootstring / Punycode parameters for IDNA2008 domain labels.
const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 0x80;
const MAX_INT = 0x7fffffff;

function adaptBias(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : Math.floor(delta / 2);
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > Math.floor(((BASE - TMIN) * TMAX) / 2)) {
    d = Math.floor(d / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW));
}

function encodeDigit(digit: number): string {
  return String.fromCharCode(digit < 26 ? 97 + digit : 22 + digit);
}

function decodeDigit(code: number): number {
  if (code >= 48 && code <= 57) return code - 22;
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 97;
  return BASE;
}

function punycodeEncode(input: string): string | null {
  const codePoints = Array.from(input, (ch) => ch.codePointAt(0) ?? 0);
  const basic = codePoints.filter((cp) => cp < 0x80);
  let output = String.fromCharCode(...basic);
  const b = basic.length;
  let h = b;
  if (b > 0) output += '-';

  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;

  while (h < codePoints.length) {
    let m = MAX_INT;
    for (const cp of codePoints) {
      if (cp >= n && cp < m) m = cp;
    }
    if (m - n > Math.floor((MAX_INT - delta) / (h + 1))) return null;
    delta += (m - n) * (h + 1);
    n = m;

    for (const cp of codePoints) {
      if (cp < n) {
        delta += 1;
        if (delta > MAX_INT) return null;
      } else if (cp === n) {
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
          if (q < t) {
            output += encodeDigit(q);
            break;
          }
          output += encodeDigit(t + ((q - t) % (BASE - t)));
          q = Math.floor((q - t) / (BASE - t));
        }
        bias = adaptBias(delta, h + 1, h === b);
        delta = 0;
        h += 1;
      }
    }
    delta += 1;
    n += 1;
  }
  return output;
}

function punycodeDecode(input: string): string | null {
  const output: number[] = [];
  const delim = input.lastIndexOf('-');
  if (delim > 0) {
    for (let j = 0; j < delim; j += 1) {
      const code = input.charCodeAt(j);
      if (code >= 0x80) return null;
      output.push(code);
    }
  } else if (delim === 0) {
    return null;
  }

  let n = INITIAL_N;
  let i = 0;
  let bias = INITIAL_BIAS;
  let idx = delim > 0 ? delim + 1 : 0;

  while (idx < input.length) {
    const oldi = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (idx >= input.length) return null;
      const digit = decodeDigit(input.charCodeAt(idx));
      idx += 1;
      if (digit >= BASE) return null;
      if (digit > Math.floor((MAX_INT - i) / w)) return null;
      i += digit * w;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (digit < t) break;
      if (w > Math.floor(MAX_INT / (BASE - t))) return null;
      w *= BASE - t;
    }
    const outLen = output.length + 1;
    bias = adaptBias(i - oldi, outLen, oldi === 0);
    if (Math.floor(i / outLen) > MAX_INT - n) return null;
    n += Math.floor(i / outLen);
    i %= outLen;
    if (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return null;
    output.splice(i, 0, n);
    i += 1;
  }
  return String.fromCodePoint(...output);
}

const ASCII_DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IDNA2008_CHAR = /^(?:[\p{Ll}\p{Lo}\p{Lm}\p{Nd}\p{Mn}\p{Mc}-]|\u200C|\u200D)$/u;
const LEADING_MARK = /^\p{M}/u;
const ASCII_ATEXT_CHAR = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]$/;
const UNICODE_LOCAL_CHAR = /^[\p{L}\p{N}\p{M}]$/u;

const MAX_DOMAIN_LENGTH = 253;
const MAX_LOCAL_OCTETS = 64;
const MAX_ADDRESS_OCTETS = 254;

function foldAscii(text: string): string {
  return text.replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32));
}

function isAsciiOnly(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) >= 0x80) return false;
  }
  return true;
}

function isValidUnicodeDomainLabel(label: string): boolean {
  if (!label || label !== label.normalize('NFC')) return false;
  if (label.startsWith('-') || label.endsWith('-') || LEADING_MARK.test(label)) return false;
  const points = Array.from(label);
  if (points[2] === '-' && points[3] === '-') return false;
  return points.every((ch) => IDNA2008_CHAR.test(ch));
}

function encodeDomainLabel(rawLabel: string): { ascii: string; unicode: string } | null {
  if (!rawLabel) return null;
  const lowered = rawLabel.normalize('NFC').toLowerCase().normalize('NFC');
  if (isAsciiOnly(lowered)) {
    if (!ASCII_DOMAIN_LABEL.test(lowered)) return null;
    if (lowered.startsWith('xn--')) {
      const decoded = punycodeDecode(lowered.slice(4));
      if (!decoded || isAsciiOnly(decoded) || !isValidUnicodeDomainLabel(decoded)) return null;
      const reencoded = punycodeEncode(decoded);
      if (!reencoded || `xn--${reencoded}` !== lowered) return null;
      return { ascii: lowered, unicode: decoded };
    }
    if (lowered.slice(2, 4) === '--') return null;
    return { ascii: lowered, unicode: lowered };
  }
  if (!isValidUnicodeDomainLabel(lowered)) return null;
  const encoded = punycodeEncode(lowered);
  if (!encoded) return null;
  const ascii = `xn--${encoded}`;
  if (!ASCII_DOMAIN_LABEL.test(ascii)) return null;
  return { ascii, unicode: lowered };
}

function parseDomainLabels(
  rawDomain: string,
  allowTrailingDot: boolean,
): { ascii: string; unicode: string; labelCount: number } | null {
  const trimmed = rawDomain.trim();
  const domain = allowTrailingDot && trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;
  if (!domain || /\s/.test(domain)) return null;
  const rawLabels = domain.split('.');
  if (rawLabels.some((part) => part.length === 0)) return null;

  const asciiLabels: string[] = [];
  const unicodeLabels: string[] = [];
  for (const rawLabel of rawLabels) {
    const pair = encodeDomainLabel(rawLabel);
    if (!pair) return null;
    asciiLabels.push(pair.ascii);
    unicodeLabels.push(pair.unicode);
  }
  const tld = asciiLabels[asciiLabels.length - 1] ?? '';
  if (/^\d+$/.test(tld)) return null;
  const ascii = asciiLabels.join('.');
  if (ascii.length > MAX_DOMAIN_LENGTH) return null;
  return { ascii, unicode: unicodeLabels.join('.'), labelCount: asciiLabels.length };
}

/** Converts a domain name to its lower-case IDNA2008 Punycode form (`xn--fa-hia.de`). */
export function toAsciiDomain(
  rawDomain: string,
  options?: { allowTrailingDot?: boolean | undefined },
): string | null {
  return parseDomainLabels(rawDomain, options?.allowTrailingDot ?? true)?.ascii ?? null;
}

/** Converts a domain name to its validated IDNA2008 Unicode display form (`faß.de`). */
export function toUnicodeDomain(
  rawDomain: string,
  options?: { allowTrailingDot?: boolean | undefined },
): string | null {
  return parseDomainLabels(rawDomain, options?.allowTrailingDot ?? true)?.unicode ?? null;
}

const textEncoder = new TextEncoder();

function utf8Bytes(text: string): number {
  return textEncoder.encode(text).length;
}

function isValidEmailLocalPart(local: string): boolean {
  if (!local || utf8Bytes(local) > MAX_LOCAL_OCTETS) return false;
  const atoms = local.split('.');
  for (const atom of atoms) {
    if (!atom) return false;
    for (const ch of Array.from(atom)) {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp < 0x80) {
        if (!ASCII_ATEXT_CHAR.test(ch)) return false;
      } else if (!UNICODE_LOCAL_CHAR.test(ch)) {
        return false;
      }
    }
  }
  return true;
}

export interface ParsedEmailAddress {
  readonly local: string;
  readonly asciiDomain: string;
  readonly unicodeDomain: string;
  /** Stored wire form with Punycode domain (CC-P278 `EmailAddress.address`). */
  readonly address: string;
  /** Human-readable form with Unicode domain (CC-P278 `EmailAddress.display`). */
  readonly display: string;
  /** True when the local part contains characters outside ASCII (RFC 6531 SMTPUTF8). */
  readonly smtputf8: boolean;
}

/**
 * Validates and splits an e-mail address using RFC 5322/6531 (EAI) for the local part and
 * IDNA2008 for the domain (CC-P278). Requires at least two domain labels and rejects quoted strings.
 */
export function parseEmailAddress(rawEmail: string): ParsedEmailAddress | null {
  const normalized = rawEmail.trim().normalize('NFC');
  if (!normalized || /\s/.test(normalized)) return null;
  const parts = normalized.split('@');
  if (parts.length !== 2) return null;
  const [rawLocal = '', rawDomain = ''] = parts;
  if (!isValidEmailLocalPart(rawLocal)) return null;
  const domain = parseDomainLabels(rawDomain, false);
  if (!domain || domain.labelCount < 2) return null;
  const address = `${rawLocal}@${domain.ascii}`;
  if (utf8Bytes(address) > MAX_ADDRESS_OCTETS) return null;
  return {
    local: rawLocal,
    asciiDomain: domain.ascii,
    unicodeDomain: domain.unicode,
    address,
    display: `${rawLocal}@${domain.unicode}`,
    smtputf8: !isAsciiOnly(rawLocal),
  };
}

/** Returns true when `rawEmail` is a valid ASCII or Unicode (EAI + IDNA2008) e-mail address. */
export function isValidEmail(rawEmail: string): boolean {
  return parseEmailAddress(rawEmail) !== null;
}

/**
 * Trims, NFC-normalizes and folds ASCII letters in the local part while normalizing the domain
 * to its canonical IDNA2008 Unicode form.
 */
export function normalizeEmailInput(rawEmail: string): string {
  const trimmed = rawEmail.trim().normalize('NFC');
  const parsed = parseEmailAddress(trimmed);
  if (!parsed) return foldAscii(trimmed);
  return `${foldAscii(parsed.local)}@${parsed.unicodeDomain}`;
}
