// CW-P41: masking of the shared screen state at the source.
//
// A hidden field's value never leaves the browser. The rule is an allow list: only fields that are
// known and not masked are copied into the shared state. An unknown key is never copied.
//
// A field is masked when any of these is true:
// 1. `permlevel` is above 0. Frappe guards such fields with a separate permission level.
// 2. The DocType lists the field in `support_mask_fields`.
// 3. The field belongs to a personal data class: identity number (TCKN), IBAN, card or salary.
// The field type `Password` and the field-level `restricted` sensitivity are masked as well.

import { foldCode } from '@/app/locale/code';

/** The part of a field definition the mask reads. Both list and record fields fit this shape. */
export interface MaskableField {
  fieldname: string;
  fieldtype: string;
  label?: string | null | undefined;
  options?: string | null | undefined;
  permlevel?: number | null | undefined;
  sensitivity?: string | undefined;
}

export type PersonalDataClass = 'tckn' | 'iban' | 'card' | 'salary';

/** Matches the normalised field name or label. Over-masking is safe; under-masking is not. */
const PERSONAL_DATA_PATTERNS: Readonly<Record<PersonalDataClass, RegExp>> = {
  tckn: /(^|_)(tckn|tc_?kimlik(_?no)?|tc_?no|kimlik_?(no|numarasi)|national_?id|identity_?number|vkn|tax_?id)(_|$)|t_?c_?kimlik/,
  iban: /iban|bank_?account|hesap_?no|account_?number|swift|bic(_|$)/,
  card: /(^|_)(card|kart|kredi_?karti|credit_?card|pan|cvv|cvc)(_|$)|card_?(no|number)|kart_?(no|numarasi)/,
  salary: /salary|maas|ucret|gross_?pay|net_?pay|(^|_)ctc(_|$)|payroll|bordro/,
};

/** Turkish letters of both cases fold to ASCII before lowercasing. No locale is used. */
const TURKISH_FOLD: Readonly<Record<string, string>> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

/** Folds Turkish letters, lowercases without a locale and turns every non-letter run into `_`. */
function normalise(value: string): string {
  return foldCode(value.replace(/[çÇğĞıİöÖşŞüÜ]/g, (letter) => TURKISH_FOLD[letter] ?? letter))
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** The personal data class of a field, or `null`. The field name, label and options are read. */
export function personalDataClass(field: MaskableField): PersonalDataClass | null {
  const names = [field.fieldname, field.label ?? '', field.options ?? ''].map(normalise);
  for (const [kind, pattern] of Object.entries(PERSONAL_DATA_PATTERNS) as [
    PersonalDataClass,
    RegExp,
  ][]) {
    if (names.some((name) => name && pattern.test(name))) return kind;
  }
  return null;
}

/** True if the field's value must not be shared. */
export function isMaskedField(field: MaskableField, maskFields: readonly string[] = []): boolean {
  return (
    (field.permlevel ?? 0) > 0 ||
    maskFields.includes(field.fieldname) ||
    personalDataClass(field) !== null ||
    field.fieldtype === 'Password' ||
    field.sensitivity === 'restricted'
  );
}

export type SharedScalar = string | number | boolean | null;

/**
 * Field types whose value may be shared. This is an allow list. Files, signatures, images,
 * code, JSON, rich text and locations are never shared, even when they are not masked.
 */
const SHAREABLE_TYPES = new Set([
  'Data',
  'Select',
  'Link',
  'Dynamic Link',
  'Int',
  'Float',
  'Currency',
  'Percent',
  'Check',
  'Date',
  'Datetime',
  'Time',
  'Duration',
  'Rating',
  'Small Text',
  'Text',
  'Long Text',
  'Read Only',
]);

/** True if a value of this field type may be shared at all. */
export function isShareableType(fieldtype: string): boolean {
  return SHAREABLE_TYPES.has(fieldtype);
}

/**
 * Copies the unmasked scalar values of the given fields. Masked fields appear in `masked` by name
 * only. Non-scalar values (child tables) and types outside the allow list are not shared.
 */
export function maskValues(
  values: Readonly<Record<string, unknown>>,
  fields: readonly MaskableField[],
  maskFields: readonly string[] = [],
): { values: Record<string, SharedScalar>; masked: string[] } {
  const shared: Record<string, SharedScalar> = {};
  const masked: string[] = [];
  for (const field of fields) {
    if (isMaskedField(field, maskFields)) {
      masked.push(field.fieldname);
      continue;
    }
    if (!isShareableType(field.fieldtype)) continue;
    if (!Object.hasOwn(values, field.fieldname)) continue;
    const value = values[field.fieldname];
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    ) {
      shared[field.fieldname] = value;
    }
  }
  return { values: shared, masked };
}
