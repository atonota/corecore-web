/**
 * Phone numbers in E.164 and the server display format (CW-P18, CC-P266).
 * The server sends the display style (`phone_format`); the country rules are in the table below.
 */
import { resolveCountryCode } from './person-name';

export type PhoneDisplayStyle = 'national' | 'international';

export interface PhoneRegionRule {
  readonly region: string;
  /** Country calling code without `+`. */
  readonly code: string;
  /** National trunk prefix, such as `0`. */
  readonly trunk: string;
  /** Display group widths of the national number. */
  readonly groups: readonly number[];
  /** Shortest and longest national number (without trunk prefix). */
  readonly min: number;
  readonly max: number;
}

export interface PhoneFormatOptions {
  region?: string | null | undefined;
  phoneFormat?: PhoneDisplayStyle | 'local' | null | undefined;
  language?: string | null | undefined;
}

// Country rules: `REGION:CALLING CODE:TRUNK:GROUP WIDTHS:MIN LENGTH-MAX LENGTH`.
const RULES: readonly PhoneRegionRule[] = (
  'TR:90:0:3322:10 CH:41:0:2322:9 DE:49:0:37:5-13 GB:44:0:244:7-10 FR:33:0:12222:9 ' +
  'IT:39::244:6-11 US:1:1:334:10 NL:31:0:234:7-11 ES:34::333:9 RU:7:8:3322:10 ' +
  'UA:380:0:2322:9 JP:81:0:244:8-11 KR:82:0:244:8-11 CN:86:0:344:8-12'
)
  .split(' ')
  .map((entry) => {
    const [region = '', code = '', trunk = '', groups = '', length = ''] = entry.split(':');
    const [min = 0, max = min] = length.split('-').map(Number);
    return { region, code, trunk, groups: [...groups].map(Number), min, max };
  });

/** TR corporate numbers such as `444 12 34` have no trunk prefix. */
const TR_CORPORATE = /^444\d{4}$/;
// Extension after the number: `;ext=104`, `dahili 104`, `dahili no: 104`, `ext. 104`, `x104`.
const EXTENSION =
  /^(.*?\d\)?)\s*(?:;ext=|,?\s*(?:dah[iİ]l[iİ](?:\s+no)?|ext\.?|x)\s*:?\s*)(\d{1,6})$/i;

const activeRule = (options?: PhoneFormatOptions): PhoneRegionRule | undefined =>
  RULES.find((rule) => rule.region === resolveCountryCode(options?.region));

function ruleFor(digits: string, preferred?: PhoneRegionRule): PhoneRegionRule | undefined {
  if (preferred && digits.startsWith(preferred.code)) return preferred;
  return RULES.filter((rule) => digits.startsWith(rule.code)).sort(
    (a, b) => b.code.length - a.code.length,
  )[0];
}

const validLength = (national: string, rule: PhoneRegionRule): boolean =>
  (rule.region === 'TR' && TR_CORPORATE.test(national)) ||
  (national.length >= rule.min && national.length <= rule.max);

function parseBase(text: string, options?: PhoneFormatOptions): string | null {
  // `(+90) 212 ...` and `+49 (0)30 ...` become `+90 212 ...` and `+49 30 ...`.
  const cleaned = text.replace(/^\(\s*\+(\d+)\s*\)/, '+$1').replace(/^((?:\+|00).+?)\(0\)/, '$1');
  if (!/^\+?[\d\s()./-]+$/.test(cleaned)) return null;
  let digits = cleaned.replace(/\D/g, '');
  const local = activeRule(options);
  const idd = local?.code === '1' ? '011' : '00';
  const international = cleaned.startsWith('+') || digits.startsWith(idd);
  if (international) {
    if (!cleaned.startsWith('+')) digits = digits.slice(idd.length);
    const rule = ruleFor(digits, local);
    if (rule) {
      const national = digits.slice(rule.code.length);
      if (rule.trunk === '0' && national.startsWith('0')) return null;
      return validLength(national, rule) ? `+${digits}` : null;
    }
    // Other countries: the E.164 shape with at least eight digits.
    return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  }
  if (!local) return null;
  const trunk = local.trunk;
  const national =
    trunk && digits.startsWith(trunk) && digits.length > (local.code === '1' ? 10 : 0)
      ? digits.slice(trunk.length)
      : digits;
  if (national.startsWith('0') || !validLength(national, local)) return null;
  return `+${local.code}${national}`;
}

/**
 * Normalizes a phone number to E.164 (`+41446681800`, or `+902125550123;ext=104` with an
 * extension) without inventing digits. Returns `''` for empty input and `null` when invalid.
 */
export function toE164Phone(raw: string, options?: PhoneFormatOptions): string | null {
  const text = raw.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
  if (!text) return '';
  const match = EXTENSION.exec(text);
  const base = parseBase(match?.[1] ?? text, options);
  return base && match ? `${base};ext=${match[2]}` : base;
}

/** True when a national number has no country rule, so it must be written with `+` and the code. */
export const needsCountryCode = (raw: string, options?: PhoneFormatOptions): boolean =>
  !activeRule(options) && !/^\s*\(?\s*(?:\+|00)/.test(raw);

/**
 * Formats a phone number in the server style (`national` or `international`).
 * An unparseable value comes back unchanged, so broken data never breaks the screen.
 */
export function formatPhone(raw: string, options?: PhoneFormatOptions): string {
  const stored = toE164Phone(raw, options);
  if (!stored) return raw;
  const [e164 = '', ext] = stored.split(';ext=');
  const suffix = ext
    ? /^tr/i.test(options?.language ?? '')
      ? ` dahili ${ext}`
      : ` ext. ${ext}`
    : '';
  const local = activeRule(options);
  const rule = ruleFor(e164.slice(1), local);
  if (!rule) return e164 + suffix;
  const national = e164.slice(rule.code.length + 1);
  const corporate = rule.region === 'TR' && TR_CORPORATE.test(national);
  const parts: string[] = [];
  let cursor = 0;
  for (const width of corporate ? [3, 2, 2] : rule.groups) {
    if (cursor < national.length) parts.push(national.slice(cursor, (cursor += width)));
  }
  if (cursor < national.length) parts.push(national.slice(cursor));
  const grouped = parts.join(' ');
  const showNational =
    (options?.phoneFormat === 'national' || options?.phoneFormat === 'local') &&
    (!local || local.region === rule.region);
  if (!showNational) return `+${rule.code} ${grouped}${suffix}`;
  return (corporate ? '' : rule.trunk) + grouped + suffix;
}
