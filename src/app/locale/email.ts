/**
 * Unicode e-mail addresses: EAI (RFC 6531) local part and IDNA2008 domain (CW-P18, CC-P278).
 * Punycode comes from the platform URL host parser, so no extra library is needed.
 */
// Dot-atoms of ASCII atext (RFC 5322) or Unicode letters, digits and marks (RFC 6531).
const LOCAL_PART =
  /^[\w!#$%&'*+/=?^`{|}~\p{L}\p{N}\p{M}-]+(?:\.[\w!#$%&'*+/=?^`{|}~\p{L}\p{N}\p{M}-]+)*$/u;
const ASCII_LABEL = /^(?!..--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$|^xn--[a-z0-9-]+$/;

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

function parseDomain(raw: string): { ascii: string; unicode: string } | null {
  const unicode = raw.trim().replace(/\.$/, '').normalize('NFC').toLowerCase();
  // Characters that would end the URL host are not part of a domain name.
  if (!unicode || /[\s/\\?#@:%[\]]/.test(unicode)) return null;
  let ascii: string;
  try {
    ascii = new URL(`http://${unicode}/`).hostname;
  } catch {
    return null;
  }
  const labels = ascii.split('.');
  const valid =
    labels.length > 1 &&
    ascii.length <= 253 &&
    !/^\d+$/.test(labels[labels.length - 1] ?? '') &&
    labels.every((label) => ASCII_LABEL.test(label)) &&
    // The host parser maps some characters (such as full-width dots); keep the label count.
    unicode.split('.').length === labels.length;
  return valid ? { ascii, unicode } : null;
}

/** Converts a domain name to its lower-case IDNA2008 Punycode form (`xn--fa-hia.de`). */
export function toAsciiDomain(rawDomain: string): string | null {
  return parseDomain(rawDomain)?.ascii ?? null;
}

export interface ParsedEmailAddress {
  readonly local: string;
  readonly asciiDomain: string;
  readonly unicodeDomain: string;
  /** Stored wire form with Punycode domain (CC-P278 `EmailAddress.address`). */
  readonly address: string;
  /** Human-readable form with Unicode domain (CC-P278 `EmailAddress.display`). */
  readonly display: string;
  /** True when the local part has characters outside ASCII (RFC 6531 SMTPUTF8). */
  readonly smtputf8: boolean;
}

/**
 * Validates and splits an e-mail address: RFC 5322/6531 (EAI) local part and IDNA2008 domain
 * (CC-P278). Quoted local parts and single-label domains are rejected.
 */
export function parseEmailAddress(rawEmail: string): ParsedEmailAddress | null {
  const parts = rawEmail.trim().normalize('NFC').split('@');
  const [local = '', rawDomain = ''] = parts;
  if (parts.length !== 2 || !LOCAL_PART.test(local) || utf8Bytes(local) > 64) return null;
  const domain = rawDomain.endsWith('.') ? null : parseDomain(rawDomain);
  const address = domain && `${local}@${domain.ascii}`;
  if (!domain || !address || utf8Bytes(address) > 254) return null;
  return {
    local,
    asciiDomain: domain.ascii,
    unicodeDomain: domain.unicode,
    address,
    display: `${local}@${domain.unicode}`,
    smtputf8: /[^\0-\x7f]/.test(local),
  };
}

/** Returns true when `rawEmail` is a valid ASCII or Unicode (EAI + IDNA2008) e-mail address. */
export function isValidEmail(rawEmail: string): boolean {
  return parseEmailAddress(rawEmail) !== null;
}

/** Trims and NFC-normalizes the address and writes the domain in lower-case Unicode form. */
export function normalizeEmailInput(rawEmail: string): string {
  const trimmed = rawEmail.trim().normalize('NFC');
  return parseEmailAddress(trimmed)?.display ?? trimmed;
}

/** Without `type="email"` the phone keyboard must not change the typed address. */
export const EMAIL_TYPING = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };
