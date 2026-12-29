/**
 * Phone numbers in E.164 and the server display format (CW-P18, CC-P266).
 * This module has zero external dependencies so it fits safely within the initial load budget.
 */
import { resolveCountryCode as cleanRegion } from './person-name';

function cleanRuleRegion(raw: string | null | undefined): string | undefined {
  const code = (raw ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : undefined;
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
};

// Fallback rules when the server sends no `phone_rule`: `REGION:CC:TRUNK:IDD:GROUPS:LENGTHS[:keep0]`.
// Other countries are checked by calling code and shown in E.164 form.
const COMPACT_PHONE_RULES = (
  'TR:90:0:00:3,3,2,2:10 CH:41:0:00:2,3,2,2:9 DE:49:0:00:2,7:5-13 GB:44:0:00:2,4,4:7-10 ' +
  'FR:33:0:00:1,2,2,2,2:9 IT:39::00:2,4,4:6-11:keep0 US:1:1:011:3,3,4:10 ' +
  'CA:1:1:011:3,3,4:10 RU:7:8:810:3,3,2,2:10 NL:31:0:00:2,3,4:7-11 BE:32:0:00:2,3,2,2:8-9 ' +
  'AT:43:0:00:1,7:4-13 ES:34::00:3,3,3:9 PL:48::00:3,3,3:9 SE:46:0:00:2,3,2,2:6-10 ' +
  'NO:47::00:2,2,2,2:5,8 FI:358:0:00:2,3,4:5-12 DK:45::00:2,2,2,2:8 IE:353:0:00:2,3,4:7-10 ' +
  'PT:351::00:3,3,3:9 GR:30::00:3,3,4:10 JP:81:0:010:2,4,4:8-11 KR:82:0:001:2,4,4:8-11 ' +
  'CN:86:0:00:3,4,4:8-12 HU:36:06:00:2,3,4:8-9 AE:971:0:00:2,3,4:7-9 SA:966:0:00:2,3,4:8-10 ' +
  'AU:61:0:0011:1,4,4:9 IN:91:0:00:5,5:10-11 BR:55:0:00:2,5,4:10-11 MX:52::00:2,4,4:10 ' +
  'UA:380:0:00:2,3,2,2:9 AZ:994:0:00:2,3,2,2:9 IL:972:0:00:2,3,4:8-9 EG:20:0:00:2,4,4:8-10 ' +
  'ZA:27:0:00:2,3,4:9 SG:65::001:4,4:8 HK:852::001:4,4:8 QA:974::00:4,4:8 CY:357::00:2,6:8 ' +
  'LU:352::00:3,3,3:6-11'
).split(' ');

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
const ASSIGNED_E164_CALLING_CODES: ReadonlySet<string> = new Set(
  [
    decodeLengthSpec(
      '1,7,20,27,30-34,36,39-41,43-49,51-58,60-66,81,82,84,86,90-95,98,211-213,216,218,220-258,' +
        '260-269,290,291,297-299,350-359,370-383,385-387,389,420,421,423,500-509,590-599,670,' +
        '672-683,685-692,800,808,850,852,853,855,856,880-883,886,960-968,970-977,992-996,998',
    ),
  ]
    .flat()
    .map(String),
);

const PHONE_SEPARATORS = '[\\s./-]*';
const BIDI_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const LEADING_PAREN_PLUS = /^\(\s*\+([0-9]+)\s*\)/;
const ALLOWED_PHONE_TEXT = /^\+?[0-9\s()./-]+$/;
const E164_DIGITS = /^[1-9][0-9]{6,14}$/;
// Extension after the number: `;ext=104`, `dahili no: 104`, `ext. 104`, `int. 104`, `x104`, `(#104)`.
const EXT_SUFFIX =
  /^(.+?[0-9)])\s*(?:;ext=|[,;/-]?\s*\(?\s*(?:(?:dah[iİıI]l[iİıI]|dah\.?)(?:\s+no\.?)?|d[:.]|extension|ext\.?|[iİıI]nt(?:erno|\.?)|x|#)\s*[:=.-]?\s*)([0-9]{1,6})\s*\)?$/i;
const SLASH_EXT_SUFFIX = /^(.+?)\s*\/\s*([0-9]{1,5})$/;

function matchAssignedCallingCode(intlDigits: string): string | undefined {
  return [3, 2, 1]
    .map((width) => (intlDigits.length > width ? intlDigits.slice(0, width) : ''))
    .find((candidate) => ASSIGNED_E164_CALLING_CODES.has(candidate));
}

/** One level of parentheses, and each group holds a digit. */
const BALANCED_PARENTHESES = /^[^()]*(?:\([^()]*[0-9][^()]*\)[^()]*)*$/;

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

function activePhoneRegion(options?: PhoneFormatOptions): string | undefined {
  return cleanRegion(options?.region) ?? cleanRuleRegion(options?.phoneRule?.region);
}

function buildEffectiveRules(options?: PhoneFormatOptions): readonly PhoneRegionRule[] {
  const custom = options?.phoneRule;
  const activeRegion = cleanRuleRegion(custom?.region) ?? cleanRegion(options?.region);
  if (!custom || !activeRegion) return DEFAULT_PHONE_RULES;
  const base = DEFAULT_PHONE_RULES.find((rule) => rule.region === activeRegion);
  const countryCode = (custom.countryCode ?? base?.countryCode ?? '').replace(/\D/g, '');
  if (!countryCode) return DEFAULT_PHONE_RULES;
  // Empty server values (and an empty group list) keep the built-in rule value.
  const given = Object.fromEntries(
    Object.entries(custom).filter(
      ([key, value]) => value != null && !(key === 'displayGroups' && !(value as []).length),
    ),
  ) as Partial<PhoneRegionRule>;
  const merged: PhoneRegionRule = {
    trunkPrefix: '',
    internationalPrefix: '00',
    displayGroups: [3, 3, 4],
    ...base,
    ...given,
    region: activeRegion,
    countryCode,
  };
  return [merged, ...DEFAULT_PHONE_RULES.filter((rule) => rule.region !== activeRegion)];
}

function matchRuleByCountryCode(
  intlDigits: string,
  rules: readonly PhoneRegionRule[],
  preferredRegion?: string,
): PhoneRegionRule | undefined {
  // The longest calling code wins; among equal codes the preferred region, then the first rule.
  let best: PhoneRegionRule | undefined;
  for (const rule of rules) {
    if (!intlDigits.startsWith(rule.countryCode)) continue;
    const longer = rule.countryCode.length - (best?.countryCode.length ?? -1);
    if (
      longer > 0 ||
      (longer === 0 && rule.region === preferredRegion && best?.region !== rule.region)
    ) {
      best = rule;
    }
  }
  return best;
}

/**
 * Returns the digits after `+` without a parenthesized national trunk prefix right after the
 * calling code, such as `+49 (0)30 1234567`, `+49 (030) 1234567` or `0049 (0)30 1234567`. Countries
 * whose leading zero is part of the E.164 number (such as Italy `+39 (06) ...`) keep it.
 */
function dropParenthesizedTrunk(
  intlText: string,
  intlDigits: string,
  callingCode: string,
  rule: PhoneRegionRule | undefined,
): string {
  const trunk = rule ? rule.trunkPrefix : '0';
  if (rule?.keepLeadingZero || callingCode === '379' || !trunk) return intlDigits;
  const inside = new RegExp(
    `^${PHONE_SEPARATORS}${[...callingCode].join(PHONE_SEPARATORS)}${PHONE_SEPARATORS}\\(\\s*([0-9]+)\\s*\\)`,
  ).exec(intlText)?.[1];
  const dropped =
    inside === trunk ? trunk.length : rule && trunk === '0' && /^0[1-9]/.test(inside ?? '') ? 1 : 0;
  return callingCode + intlDigits.slice(callingCode.length + dropped);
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
  // Small island numbering plans have national numbers of four or five digits.
  if (national.length < 4 || national.length > 12) return null;
  return `+${intlDigits}`;
}

function parseBaseE164Phone(rawCleanedBase: string, options?: PhoneFormatOptions): string | null {
  if (rawCleanedBase === '') return null;
  const cleanedBase = rawCleanedBase.replace(LEADING_PAREN_PLUS, '+$1');
  if (!ALLOWED_PHONE_TEXT.test(cleanedBase) || !BALANCED_PARENTHESES.test(cleanedBase)) {
    return null;
  }
  const rawDigits = cleanedBase.replace(/\D/g, '');
  if (rawDigits.length === 0) return null;

  const activeRegion = activePhoneRegion(options);
  const rules = buildEffectiveRules(options);
  const activeRule = activeRegion ? rules.find((rule) => rule.region === activeRegion) : undefined;
  const iddPrefix = activeRule?.internationalPrefix ?? '00';
  // The dialling prefix (`00`, `011`) becomes `+`, so both forms take one path.
  const iddText =
    iddPrefix && rawDigits.startsWith(iddPrefix)
      ? new RegExp(`^[(]?${[...iddPrefix].join(PHONE_SEPARATORS)}[)]?`).exec(cleanedBase)
      : null;
  const intlText = cleanedBase.startsWith('+')
    ? cleanedBase.slice(1)
    : iddText
      ? cleanedBase.slice(iddText[0].length)
      : undefined;

  if (intlText !== undefined) {
    const intlDigits = intlText.replace(/\D/g, '');
    const prelimRule = matchRuleByCountryCode(intlDigits, rules, activeRegion);
    const prelimCc = prelimRule?.countryCode ?? matchAssignedCallingCode(intlDigits);
    return parseInternationalDigits(
      prelimCc ? dropParenthesizedTrunk(intlText, intlDigits, prelimCc, prelimRule) : intlDigits,
      rules,
      activeRegion,
    );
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
  const match = EXT_SUFFIX.exec(cleaned);
  return match?.[1] && match[2] ? { base: match[1].trim(), ext: match[2] } : { base: cleaned };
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
  // `0212 555 01 23 / 104`: a slash suffix is an extension only when the number before it parses.
  const slash = SLASH_EXT_SUFFIX.exec(cleaned);
  const beforeSlash = slash?.[1] ? parseBaseE164Phone(slash[1], options) : null;
  if (beforeSlash) return `${beforeSlash};ext=${slash?.[2]}`;

  return parseBaseE164Phone(cleaned, options);
}

function groupNationalDigits(national: string, rule: PhoneRegionRule): string[] {
  let groups = rule.displayGroups;
  const special = rule.specialNationalPattern?.test(national);
  if (rule.region === 'TR' && special) {
    groups = [3, 2, 2];
  } else if (rule.region === 'DE' && /^1[567]/.test(national)) {
    groups = [4, national.length - 4];
  } else if (rule.region === 'JP' && national.length === 9 && /^[36]/.test(national)) {
    groups = [1, 4, 4];
  } else if (rule.region === 'KR') {
    if (special) groups = [4, 4];
    else if (national.startsWith('2')) groups = [1, Math.max(3, national.length - 5), 4];
    else if (national.length === 9) groups = [2, 3, 4];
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

  const activeRegion = activePhoneRegion(options);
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
