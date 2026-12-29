/**
 * Billing party, address and tax number check, and terms acceptance (AJA-1785, AJA-1733, CW-P16, CW-P17).
 *
 * Source contracts are in the `atonota/corecore` repository (AJA-1776):
 * - `contracts/billing_identity.schema.json`: the billing country selects the address format.
 *   The screen language never selects it.
 * - `contracts/terms_acceptance.schema.json`: an acceptance is a new record. It keeps the version
 *   and the language of the text that the user saw.
 *
 * Address fields, required fields, subdivisions, postal code rules and tax number rules come from
 * the server (`CC-P265`, `CC-P282`, `CC-P291`). Product code keeps no copy of country address or
 * tax rules.
 *
 * Terms acceptance follows `contracts/terms_acceptance.schema.json` (atonota/corecore, 0.2.0, CC-P294):
 * an acceptance is a new record that keeps the version, the country, the language and the SHA-256
 * digest of the text that the user saw.
 */
import { foldCode } from '@/app/locale/code';

import type { RequestOptions } from '../runtime';
import type { Invoice } from './invoices';

export const ADDRESS_FIELDS = [
  'line1',
  'line2',
  'district',
  'province',
  'city',
  'region',
  'postal_code',
] as const;

export type AddressField = (typeof ADDRESS_FIELDS)[number];

/** Target billing countries offered in the selector (CW-P17). */
export const BILLING_COUNTRIES = [
  'TR',
  'RU',
  'GB',
  'US',
  'CA',
  'CH',
  'SE',
  'NO',
  'FI',
  'FR',
  'DE',
  'ES',
  'AU',
] as const;
export type BillingCountry = (typeof BILLING_COUNTRIES)[number];

export interface SubdivisionOption {
  code: string;
  name: string;
}

export const POSTAL_CODE_KINDS = ['postal_code', 'zip'] as const;
export type PostalCodeKind = (typeof POSTAL_CODE_KINDS)[number];

export const REGION_KINDS = ['region', 'state', 'province'] as const;
export type RegionKind = (typeof REGION_KINDS)[number];

export const TAX_ID_KINDS = [
  'default',
  'vkn_tckn',
  'inn',
  'vat',
  'ein',
  'bn',
  'uid',
  'mva',
  'alv',
  'tva',
  'ust_idnr',
  'nif',
  'abn',
] as const;
export type TaxIdKind = (typeof TAX_ID_KINDS)[number];

export interface TaxIdFormatRule {
  kind: TaxIdKind;
  pattern: string | null;
}

/** Country format returned by the server (`CC-P265`, `CC-P282`, `CC-P291`). */
export interface CountryBillingFormat {
  billing_country: string;
  format_key: string;
  fields: readonly AddressField[];
  required: readonly AddressField[];
  postal_code_pattern: string | null;
  postal_code_kind?: PostalCodeKind;
  region_kind?: RegionKind;
  subdivisions?: readonly SubdivisionOption[];
  tax_id_rule?: TaxIdFormatRule | null;
}

export type PartyKind = 'person' | 'company';

export interface BillingDraft {
  kind: PartyKind;
  name: string;
  taxId: string;
  country: string;
  address: Partial<Record<AddressField, string>>;
}

export interface BillingInput {
  party: { kind: PartyKind; name: string; tax_id: string | null };
  billing_address: { billing_country: string } & Partial<Record<AddressField, string | null>>;
}

export type TaxIdResult = 'valid' | 'invalid' | 'unavailable';

export interface TaxIdCheck {
  result: TaxIdResult;
  checked_at: string;
  billing_country?: string;
}

export interface SavedBilling {
  tax_id_check?: TaxIdCheck | null;
}

/**
 * Language tag of a terms text. Example: `tr`, `de-DE` or `en-GB`.
 * The server picks the text by billing country and UI language (CC-P294). If the country has no
 * text in that language, the server returns its fallback text (British English). So the shown language can differ
 * from the asked language.
 */
export type TermsLocale = string;

/** The terms request: the billing country and the full UI language tag. */
export interface TermsQuery {
  country: string;
  locale: TermsLocale;
}

/** Published terms version (`$defs.terms_version` of `terms_acceptance.schema.json` 0.2.0). */
export interface TermsText {
  terms_id: string;
  terms_version: string;
  /** Country whose law the text follows. */
  jurisdiction: string;
  /** Language of the returned text. It is the shown language, not the asked language. */
  locale: TermsLocale;
  document_type: string;
  /** Plain text. The screen draws it as text, never as HTML. */
  text: string;
  /** Lowercase hex SHA-256 of the UTF-8 bytes of `text`, computed by the server. */
  text_sha256: string;
}

export interface TermsAcceptanceInput {
  terms_id: string;
  terms_version: string;
  jurisdiction: string;
  shown_locale: TermsLocale;
  /** Digest of the text drawn on the screen. The screen computes it itself. */
  text_sha256: string;
}

export interface TermsAcceptance extends TermsAcceptanceInput {
  acceptance_id: string;
  user: string;
  accepted_at: string;
}

/** Billing details and terms calls (AJA-1785, CW-P17). */
export interface BillingDetailsClient {
  /** Reads the address fields, required fields, subdivisions, postal code rule and tax number rule of a country. */
  getCountryFormat: (country: string, options: RequestOptions) => Promise<CountryBillingFormat>;
  /** A refused draft throws. A silent tax service gives `unavailable`, the draft is still saved. */
  saveBillingDraft: (input: BillingInput, options: RequestOptions) => Promise<SavedBilling>;
  getTerms: (termsId: string, query: TermsQuery, options: RequestOptions) => Promise<TermsText>;
  acceptTerms: (input: TermsAcceptanceInput, options: RequestOptions) => Promise<TermsAcceptance>;
}

/** Invoice calls of the Press contract (CW-P34). */
export interface InvoiceClient {
  /** `get_invoices`. */
  listInvoices: (options: RequestOptions) => Promise<Invoice[]>;
  /** `upcoming_invoice`. `null` means there is no upcoming invoice. */
  upcomingInvoice: (options: RequestOptions) => Promise<Invoice | null>;
  /** Address of the `download_invoice` endpoint for one invoice. */
  invoicePdfUrl: (name: string) => string;
  /** `allow_billing` of the person's Press role. */
  hasBillingAccess: (options: RequestOptions) => Promise<boolean>;
}

/**
 * The page shows a section only if the client has its calls.
 * The live Press client has the invoice calls only. The demo client has all calls.
 */
export type BillingClient = Partial<BillingDetailsClient> &
  Partial<InvoiceClient> &
  Partial<PaymentClient>;

/** A stored card. Press never sends the card number; the panel shows only the last four digits. */
export interface StoredCard {
  id: string;
  last4: string;
  isDefault: boolean;
}

/** Bank transfer instructions. Bank details always come from the server. */
export interface TransferInstructions {
  bank: string;
  beneficiary: string;
  iban: string;
  /** The code that the customer writes in the transfer description. */
  reference: `PRS-${string}`;
}

export interface ConsentRecord {
  kind: 'terms' | 'privacy';
  version: string;
  acceptedAt: string;
}

/** Team billing summary: suspension (CC-P217), credit, transfer, budget and consents (CC-P214). */
export interface PaymentSummary {
  suspended: boolean;
  credit: number;
  currency: string;
  transfer: TransferInstructions;
  /** Spending limit in TRY. */
  limitTry: number;
  /** Budget alert threshold in TRY. */
  warningTry: number;
  consents: ConsentRecord[];
}

/**
 * Payment method calls (CW-P36). The card calls follow the Press contract:
 * `get_payment_methods`, `set_as_default` and `remove_payment_method` (CC-P206).
 * The live Press access path is not decided yet, so the live client has none of these calls and
 * the page shows no payment section. The panel never takes a card number: a new card is added on
 * the iyzico page that `startCardRegistration` returns.
 */
export interface PaymentClient {
  listPaymentMethods: (options: RequestOptions) => Promise<StoredCard[]>;
  paymentSummary: (options: RequestOptions) => Promise<PaymentSummary>;
  setDefaultPaymentMethod: (id: string) => Promise<void>;
  removePaymentMethod: (id: string) => Promise<void>;
  saveBudget: (limitTry: number, warningTry: number) => Promise<void>;
  /** Returns the iyzico card registration page. */
  startCardRegistration: () => Promise<string>;
}

/** Only an https iyzico page without credentials or a port may receive the customer. */
export function isIyzicoCheckout(raw: string): boolean {
  // The host must follow the scheme directly and end at a slash: no user, password or port.
  return /^https:\/\/([a-z0-9-]+\.)*iyzico\.com\//i.test(raw);
}

export const TERMS_ID = 'terms-of-use';

/** Error keys are the backend's English source sentences (`billing_identity.py`, `MESSAGE_KEYS`). */
export const FIELD_ERRORS = {
  name: 'Enter the name or the company title.',
  country: 'Choose the billing country.',
  line1: 'Enter the street address.',
  line2: 'Enter the second address line.',
  district: 'Enter the district.',
  province: 'Enter the province.',
  city: 'Enter the city.',
  region: 'Enter the region.',
  postal_code: 'Enter the postal code.',
  postal_code_invalid: 'Enter a valid postal code for the selected billing country.',
  tax_id_invalid: 'Enter a valid tax number for the selected billing country.',
} as const;

export type FieldErrorKey = (typeof FIELD_ERRORS)[keyof typeof FIELD_ERRORS];
export type DraftField = 'name' | 'country' | 'taxId' | AddressField;

const CONTROL_CHARS = /[\r\n\t]/;

function matchesServerPattern(value: string, pattern: string | null | undefined): boolean {
  if (CONTROL_CHARS.test(value)) return false;
  if (!pattern) return true;
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return false;
  }
}

/** Whether the field uses the server's subdivision list (`US`, `CA`, `AU`, `TR`, `ES`, `RU`, ...). */
export function hasSubdivisionSelect(
  field: AddressField,
  format: CountryBillingFormat,
): format is CountryBillingFormat & { subdivisions: readonly SubdivisionOption[] } {
  return (
    (field === 'region' || field === 'province') &&
    Array.isArray(format.subdivisions) &&
    format.subdivisions.length > 0
  );
}

/** Drops a stale subdivision code left over from another billing country. */
export function effectiveAddressValue(
  field: AddressField,
  raw: string | undefined,
  format: CountryBillingFormat,
): string {
  const value = raw ?? '';
  if (!hasSubdivisionSelect(field, format)) return value;
  return format.subdivisions.some((option) => option.code === value) ? value : '';
}

/** Immediate postal code format check using the server's country rule (`CC-P265`). */
export function validatePostalCode(
  raw: string | undefined,
  format: CountryBillingFormat | null,
): FieldErrorKey | undefined {
  if (!format || !format.fields.includes('postal_code') || raw === undefined) return undefined;
  if (CONTROL_CHARS.test(raw)) return FIELD_ERRORS.postal_code_invalid;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return matchesServerPattern(trimmed, format.postal_code_pattern)
    ? undefined
    : FIELD_ERRORS.postal_code_invalid;
}

/** Immediate tax number format check using the server's country rule (`CC-P291`). */
export function validateTaxId(
  raw: string | undefined,
  format: CountryBillingFormat | null,
): FieldErrorKey | undefined {
  if (!format || raw === undefined) return undefined;
  if (CONTROL_CHARS.test(raw)) return FIELD_ERRORS.tax_id_invalid;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return matchesServerPattern(trimmed, format.tax_id_rule?.pattern)
    ? undefined
    : FIELD_ERRORS.tax_id_invalid;
}

/**
 * Checks the draft against the server's country format before sending it.
 * A name is one field. A one-part name such as "Madonna" is valid.
 */
export function validateDraft(
  draft: BillingDraft,
  format: CountryBillingFormat | null,
): Partial<Record<DraftField, FieldErrorKey>> {
  const errors: Partial<Record<DraftField, FieldErrorKey>> = {};
  if (!draft.name.trim()) errors.name = FIELD_ERRORS.name;
  if (!/^[A-Z]{2}$/.test(draft.country) || !format || format.billing_country !== draft.country) {
    errors.country = FIELD_ERRORS.country;
    return errors;
  }
  const taxError = validateTaxId(draft.taxId, format);
  if (taxError) errors.taxId = taxError;

  for (const field of format.required) {
    if (!effectiveAddressValue(field, draft.address[field], format).trim()) {
      errors[field] = FIELD_ERRORS[field];
    }
  }
  if (!errors.postal_code) {
    const postalError = validatePostalCode(draft.address.postal_code, format);
    if (postalError) errors.postal_code = postalError;
  }
  return errors;
}

/** Only the fields of the country's server format are sent. A hidden field never reaches the server. */
export function buildBillingInput(draft: BillingDraft, format: CountryBillingFormat): BillingInput {
  const address: BillingInput['billing_address'] = { billing_country: draft.country };
  for (const field of format.fields) {
    address[field] = effectiveAddressValue(field, draft.address[field], format).trim() || null;
  }
  return {
    party: { kind: draft.kind, name: draft.name.trim(), tax_id: draft.taxId.trim() || null },
    billing_address: address,
  };
}

/** Lowercase hex SHA-256 of the UTF-8 bytes of a text, as the server computes it. */
export async function textSha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Base language of a tag. Example: `de-DE` gives `de`. */
export function baseLanguage(tag: string): string {
  return foldCode(tag.split(/[-_]/)[0] ?? tag);
}

/** `true` if the shown text is in another language than the asked one. `de` and `de-DE` are the same. */
export function shownInOtherLanguage(asked: TermsLocale, shown: TermsLocale): boolean {
  return baseLanguage(asked) !== baseLanguage(shown);
}

/**
 * The acceptance carries the version, country and language of the text on the screen, not the
 * account language. `shownSha256` is the digest of the drawn text.
 */
export function acceptanceInput(shown: TermsText, shownSha256: string): TermsAcceptanceInput {
  return {
    terms_id: shown.terms_id,
    terms_version: shown.terms_version,
    jurisdiction: shown.jurisdiction,
    shown_locale: shown.locale,
    text_sha256: shownSha256,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAddressField(value: unknown): value is AddressField {
  return typeof value === 'string' && (ADDRESS_FIELDS as readonly string[]).includes(value);
}

function isChoice<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

/** Validates the server's `get_address_format` payload before the form uses it. */
export function parseCountryBillingFormat(value: unknown): CountryBillingFormat {
  if (!isRecord(value)) throw new Error('invalid_response');
  const country = value['billing_country'];
  const formatKey = value['format_key'];
  const rawFields = value['fields'];
  const rawRequired = value['required'];
  const pattern = value['postal_code_pattern'];

  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new Error('invalid_response');
  }
  if (typeof formatKey !== 'string' || !formatKey.trim()) {
    throw new Error('invalid_response');
  }
  if (!Array.isArray(rawFields) || rawFields.length === 0 || !rawFields.every(isAddressField)) {
    throw new Error('invalid_response');
  }
  if (!Array.isArray(rawRequired) || !rawRequired.every(isAddressField)) {
    throw new Error('invalid_response');
  }
  if (!rawRequired.every((req) => rawFields.includes(req))) {
    throw new Error('invalid_response');
  }
  if (pattern !== null && pattern !== undefined && typeof pattern !== 'string') {
    throw new Error('invalid_response');
  }

  const out: CountryBillingFormat = {
    billing_country: country,
    format_key: formatKey,
    fields: rawFields,
    required: rawRequired,
    postal_code_pattern: pattern ?? null,
  };

  if (isChoice(value['postal_code_kind'], POSTAL_CODE_KINDS)) {
    out.postal_code_kind = value['postal_code_kind'];
  }
  if (isChoice(value['region_kind'], REGION_KINDS)) {
    out.region_kind = value['region_kind'];
  }
  if (Array.isArray(value['subdivisions'])) {
    out.subdivisions = value['subdivisions'].map((item) => {
      if (
        !isRecord(item) ||
        typeof item['code'] !== 'string' ||
        !item['code'].trim() ||
        typeof item['name'] !== 'string' ||
        !item['name'].trim()
      ) {
        throw new Error('invalid_response');
      }
      return { code: item['code'], name: item['name'] };
    });
  }
  if (value['tax_id_rule'] !== undefined && value['tax_id_rule'] !== null) {
    const rule = value['tax_id_rule'];
    if (!isRecord(rule) || !isChoice(rule['kind'], TAX_ID_KINDS)) {
      throw new Error('invalid_response');
    }
    const taxPattern = rule['pattern'];
    if (taxPattern !== null && taxPattern !== undefined && typeof taxPattern !== 'string') {
      throw new Error('invalid_response');
    }
    out.tax_id_rule = { kind: rule['kind'], pattern: taxPattern ?? null };
  }
  return out;
}
