/**
 * Unicode e-mail addresses: EAI (RFC 6531) local part and IDNA2008 domain (CW-P18, CC-P278).
 * Punycode comes from the platform URL host parser, so no extra library is needed.
 */
const ASCII_DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IDNA2008_CHAR = /^(?:[\p{Ll}\p{Lo}\p{Lm}\p{Nd}\p{Mn}\p{Mc}-]|\u200C|\u200D)$/u;
const LEADING_MARK = /^\p{M}/u;
// Dot-atoms of ASCII atext (RFC 5322) or Unicode letters, digits and marks (RFC 6531).
const LOCAL_PART =
  /^[\w!#$%&'*+/=?^`{|}~\p{L}\p{N}\p{M}-]+(?:\.[\w!#$%&'*+/=?^`{|}~\p{L}\p{N}\p{M}-]+)*$/u;

const MAX_DOMAIN_LENGTH = 253;
const MAX_LOCAL_OCTETS = 64;
const MAX_ADDRESS_OCTETS = 254;

function foldAscii(text: string): string {
  return text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

function isAsciiOnly(text: string): boolean {
  return /^[\0-\x7f]*$/.test(text);
}

function isValidUnicodeDomainLabel(label: string): boolean {
  if (!label || label !== label.normalize('NFC')) return false;
  if (label.startsWith('-') || label.endsWith('-') || LEADING_MARK.test(label)) return false;
  const points = Array.from(label);
  if (points[2] === '-' && points[3] === '-') return false;
  return points.every((ch) => IDNA2008_CHAR.test(ch));
}

/** Encodes one Unicode label with the platform's IDNA (WHATWG URL host parser). */
function platformAsciiLabel(label: string): string | null {
  try {
    return new URL(`http://${label}/`).hostname;
  } catch {
    return null;
  }
}

function lowerLabel(rawLabel: string): string {
  return rawLabel.normalize('NFC').toLowerCase().normalize('NFC');
}

/** Returns the Punycode (ASCII) form of one lower-case label, or `null` when it is invalid. */
function encodeDomainLabel(lowered: string): string | null {
  if (isAsciiOnly(lowered)) {
    if (!ASCII_DOMAIN_LABEL.test(lowered)) return null;
    // The host parser rejects broken Punycode; the label stays in its ASCII form.
    if (lowered.startsWith('xn--')) return platformAsciiLabel(lowered) === lowered ? lowered : null;
    return lowered.slice(2, 4) === '--' ? null : lowered;
  }
  if (!isValidUnicodeDomainLabel(lowered)) return null;
  const ascii = platformAsciiLabel(lowered);
  return ascii?.startsWith('xn--') && ASCII_DOMAIN_LABEL.test(ascii) ? ascii : null;
}

function parseDomainLabels(
  rawDomain: string,
  allowTrailingDot: boolean,
): { ascii: string; unicode: string; labelCount: number } | null {
  const trimmed = rawDomain.trim();
  const domain = allowTrailingDot && trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;
  if (!domain || /\s/.test(domain)) return null;
  const unicodeLabels = domain.split('.').map(lowerLabel);
  const asciiLabels = unicodeLabels.map(encodeDomainLabel);
  if (asciiLabels.some((label) => !label)) return null;
  const ascii = asciiLabels.join('.');
  if (/^\d+$/.test(asciiLabels[asciiLabels.length - 1] ?? '') || ascii.length > MAX_DOMAIN_LENGTH)
    return null;
  return { ascii, unicode: unicodeLabels.join('.'), labelCount: asciiLabels.length };
}

/** Converts a domain name to its lower-case IDNA2008 Punycode form (`xn--fa-hia.de`). */
export function toAsciiDomain(
  rawDomain: string,
  options?: { allowTrailingDot?: boolean | undefined },
): string | null {
  return parseDomainLabels(rawDomain, options?.allowTrailingDot ?? true)?.ascii ?? null;
}

const textEncoder = new TextEncoder();

function utf8Bytes(text: string): number {
  return textEncoder.encode(text).length;
}

function isValidEmailLocalPart(local: string): boolean {
  return utf8Bytes(local) <= MAX_LOCAL_OCTETS && LOCAL_PART.test(local);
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
