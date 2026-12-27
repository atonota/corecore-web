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

function cleanRegion(raw: string | null | undefined): string | undefined {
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
}

export interface PhoneFormatOptions {
  region?: string | null | undefined;
  phoneFormat?: PhoneDisplayStyle | 'local' | null | undefined;
  phoneRule?: Partial<PhoneRegionRule> | null | undefined;
}

const DEFAULT_PHONE_RULES: readonly PhoneRegionRule[] = [
  {
    region: 'TR',
    countryCode: '90',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [3, 3, 2, 2],
    nationalLength: 10,
  },
  {
    region: 'CH',
    countryCode: '41',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 3, 2, 2],
    nationalLength: 9,
  },
  {
    region: 'DE',
    countryCode: '49',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 7],
    nationalLength: [5, 6, 7, 8, 9, 10, 11, 12],
  },
  {
    region: 'GB',
    countryCode: '44',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 4, 4],
    nationalLength: [9, 10],
  },
  {
    region: 'FR',
    countryCode: '33',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [1, 2, 2, 2, 2],
    nationalLength: 9,
  },
  {
    region: 'IT',
    countryCode: '39',
    trunkPrefix: '',
    internationalPrefix: '00',
    displayGroups: [2, 4, 4],
    keepLeadingZero: true,
    nationalLength: [8, 9, 10, 11],
  },
  {
    region: 'US',
    countryCode: '1',
    trunkPrefix: '1',
    internationalPrefix: '011',
    displayGroups: [3, 3, 4],
    nationalLength: 10,
  },
  {
    region: 'NL',
    countryCode: '31',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 3, 4],
    nationalLength: 9,
  },
  {
    region: 'BE',
    countryCode: '32',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 3, 2, 2],
    nationalLength: [8, 9],
  },
  {
    region: 'AT',
    countryCode: '43',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [1, 7],
    nationalLength: [7, 8, 9, 10, 11, 12],
  },
  {
    region: 'ES',
    countryCode: '34',
    trunkPrefix: '',
    internationalPrefix: '00',
    displayGroups: [3, 3, 3],
    nationalLength: 9,
  },
  {
    region: 'PL',
    countryCode: '48',
    trunkPrefix: '',
    internationalPrefix: '00',
    displayGroups: [3, 3, 3],
    nationalLength: 9,
  },
  {
    region: 'SE',
    countryCode: '46',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 3, 2, 2],
    nationalLength: [7, 8, 9],
  },
  {
    region: 'JP',
    countryCode: '81',
    trunkPrefix: '0',
    internationalPrefix: '010',
    displayGroups: [2, 4, 4],
    nationalLength: [9, 10],
  },
  {
    region: 'KR',
    countryCode: '82',
    trunkPrefix: '0',
    internationalPrefix: '001',
    displayGroups: [2, 4, 4],
    nationalLength: [9, 10],
  },
  {
    region: 'CN',
    countryCode: '86',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [3, 4, 4],
    nationalLength: [10, 11],
  },
  {
    region: 'HU',
    countryCode: '36',
    trunkPrefix: '06',
    internationalPrefix: '00',
    displayGroups: [2, 3, 4],
    nationalLength: [8, 9],
  },
  {
    region: 'AE',
    countryCode: '971',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 3, 4],
    nationalLength: [8, 9],
  },
  {
    region: 'SA',
    countryCode: '966',
    trunkPrefix: '0',
    internationalPrefix: '00',
    displayGroups: [2, 3, 4],
    nationalLength: 9,
  },
];

const BIDI_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const ALLOWED_PHONE_TEXT = /^\+?[0-9\s().-]+$/;
const E164_DIGITS = /^[1-9][0-9]{6,14}$/;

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
  length: number,
  expected: number | readonly number[] | undefined,
): boolean {
  if (expected === undefined) return length >= 4 && length <= 14;
  return typeof expected === 'number' ? length === expected : expected.includes(length);
}

function buildEffectiveRules(options?: PhoneFormatOptions): readonly PhoneRegionRule[] {
  const custom = options?.phoneRule;
  const activeRegion = cleanRegion(custom?.region ?? options?.region);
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
    if (!matchesNationalLength(national.length, rule.nationalLength)) {
      return null;
    }
  }
  return `+${intlDigits}`;
}

/**
 * Normalizes a phone number to canonical E.164 format (`+41446681800`) without inventing digits.
 * Returns `''` for empty input and `null` when the input is incomplete or malformed.
 */
export function toE164Phone(raw: string, options?: PhoneFormatOptions): string | null {
  const cleaned = raw.replace(BIDI_MARKS, '').trim();
  if (cleaned === '') return '';
  if (!ALLOWED_PHONE_TEXT.test(cleaned) || !hasBalancedParentheses(cleaned)) {
    return null;
  }
  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 0) return null;

  const activeRegion = cleanRegion(options?.region);
  const rules = buildEffectiveRules(options);

  if (hasPlus) {
    return parseInternationalDigits(digits, rules, activeRegion);
  }

  const activeRule = activeRegion ? rules.find((rule) => rule.region === activeRegion) : undefined;
  const iddPrefix = activeRule?.internationalPrefix ?? '00';
  if (iddPrefix && digits.startsWith(iddPrefix)) {
    const rest = digits.slice(iddPrefix.length);
    return parseInternationalDigits(rest, rules, activeRegion);
  }

  if (!activeRule) return null;

  let national = digits;
  if (activeRule.countryCode === '1' && activeRule.trunkPrefix === '1') {
    if (digits.length === 11 && digits.startsWith('1')) {
      national = digits.slice(1);
    }
  } else if (
    !activeRule.keepLeadingZero &&
    activeRule.trunkPrefix &&
    digits.startsWith(activeRule.trunkPrefix)
  ) {
    national = digits.slice(activeRule.trunkPrefix.length);
  }

  if (national.length === 0 || (!activeRule.keepLeadingZero && national.startsWith('0'))) {
    return null;
  }
  if (!matchesNationalLength(national.length, activeRule.nationalLength)) {
    return null;
  }

  const combined = `${activeRule.countryCode}${national}`;
  return E164_DIGITS.test(combined) ? `+${combined}` : null;
}

function groupNationalDigits(national: string, rule: PhoneRegionRule): string[] {
  const groups =
    rule.region === 'DE' && /^1[567]/.test(national)
      ? [4, national.length - 4]
      : rule.displayGroups;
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

/**
 * Formats a phone number for display in the style chosen by the server (`national` or `international`).
 * Returns unparseable values unchanged so broken data never crashes the screen.
 */
export function formatPhone(raw: string, options?: PhoneFormatOptions): string {
  const e164 = toE164Phone(raw, options);
  if (!e164) return raw;

  const activeRegion = cleanRegion(options?.region);
  const rules = buildEffectiveRules(options);
  const intlDigits = e164.slice(1);
  const rule = matchRuleByCountryCode(intlDigits, rules, activeRegion);
  if (!rule) return e164;

  const national = intlDigits.slice(rule.countryCode.length);
  const parts = groupNationalDigits(national, rule);
  if (parts.length === 0) return e164;

  const style: PhoneDisplayStyle =
    options?.phoneFormat === 'national' || options?.phoneFormat === 'local'
      ? 'national'
      : 'international';
  const showNational = style === 'national' && (!activeRegion || activeRegion === rule.region);

  if (showNational) {
    if (rule.countryCode === '1' && parts.length === 3) {
      return `(${parts[0]}) ${parts[1]}-${parts[2]}`;
    }
    const first = `${rule.trunkPrefix}${parts[0]}`;
    return [first, ...parts.slice(1)].join(' ');
  }

  if (rule.countryCode === '1' && parts.length === 3) {
    return `+1 ${parts[0]}-${parts[1]}-${parts[2]}`;
  }
  return `+${rule.countryCode} ${parts.join(' ')}`;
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
