import { resolveCountryCode } from '@/app/locale';
import { isValidEmail, normalizeEmailInput } from '@/app/locale/email';
import { needsCountryCode, toE164Phone, type PhoneFormatOptions } from '@/app/locale/phone';

import { indexBaseRows } from './childBase';
import { evaluateFieldState, isDocumentTruthy } from './conditions';
import { buildFormLayout, isLayoutBreakFieldType, isOptionalPersonSurname } from './layout';
import { formatRecordMessage } from './messages';
import { UnreadNumber } from '@/app/locale/unread-number';
import { deriveSelectChoices } from './selectChoices';
import type { DocField, DocTypeMeta, RecordLocale, SiteFormatting } from './types';

const NON_DATA_FIELDTYPES = new Set([
  'Section Break',
  'Column Break',
  'Tab Break',
  'HTML',
  'Heading',
  'Button',
  'Read Only',
]);

function normalizeCheckValue(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

/** Text of table rows for a comparison. `JSON.stringify` alone would leave an `UnreadNumber` out. */
function rowsText(rows: unknown[]): string {
  return JSON.stringify(rows, function (this: Record<string, unknown>, key, value: unknown) {
    const cell = this[key];
    return cell instanceof UnreadNumber ? { unread: cell.text } : value;
  });
}

function areValuesEqualForField(field: DocField, left: unknown, right: unknown): boolean {
  if (field.fieldtype === 'Check') {
    return normalizeCheckValue(left) === normalizeCheckValue(right);
  }
  if (field.fieldtype === 'Table' || field.fieldtype === 'Table MultiSelect') {
    const leftArr = Array.isArray(left) ? left : [];
    const rightArr = Array.isArray(right) ? right : [];
    if (leftArr.length !== rightArr.length) {
      return false;
    }
    return rowsText(leftArr) === rowsText(rightArr);
  }
  if ((left === undefined || left === null) && (right === undefined || right === null)) {
    return true;
  }
  return Object.is(left, right);
}

/** Whether a value, or a cell of its table rows, is unclear number text. */
function holdsUnread(value: unknown): boolean {
  if (Array.isArray(value))
    return value.some((row) => Object.values((row ?? {}) as object).some(holdsUnread));
  return value instanceof UnreadNumber;
}

function visibleFields(
  fields: readonly DocField[],
  doc: Readonly<Record<string, unknown>>,
  parent?: Readonly<Record<string, unknown>>,
) {
  const layout = buildFormLayout(fields, {
    doc,
    parent,
    isPhoneViewport: false,
    defaultTabLabel: '',
  });
  return layout.tabs.flatMap((tab) =>
    tab.sections.flatMap((section) => section.columns.flatMap((column) => column.fields)),
  );
}

export function computeDirtyFields(
  fields: readonly DocField[],
  baseRecord: Readonly<Record<string, unknown>>,
  draftValues: Readonly<Record<string, unknown>>,
): string[] {
  const dirty: string[] = [];
  const isExistingRecord =
    typeof baseRecord['name'] === 'string' && baseRecord['name'].trim().length > 0;

  const shown = new Set(visibleFields(fields, draftValues));
  for (const field of fields) {
    if (NON_DATA_FIELDTYPES.has(field.fieldtype)) {
      continue;
    }
    // Review 1 Minor 4: Check evaluated readOnly (including read_only_depends_on & unsupported_conditions).
    const evaluated = evaluateFieldState(field, {
      doc: draftValues,
      isExistingRecord,
      baseValue: baseRecord[field.fieldname],
    });
    const baseVal = baseRecord[field.fieldname];
    const draftVal = draftValues[field.fieldname];
    // Unclear text in a locked field is still the user's change: it stops the save.
    if ((!shown.has(field) || evaluated.readOnly) && !holdsUnread(draftVal)) {
      continue;
    }
    if (!areValuesEqualForField(field, baseVal, draftVal)) {
      dirty.push(field.fieldname);
    }
  }
  return dirty;
}

type FieldKind = Pick<DocField, 'fieldtype' | 'options' | 'component'>;

/** A `Phone` field, or a `Data` field with the phone option or component. */
export const isPhoneDocField = (field: FieldKind): boolean =>
  field.fieldtype === 'Phone' ||
  (field.fieldtype === 'Data' && (field.options === 'Phone' || field.component === 'phone'));

/** A `Data` field with the e-mail option or component. */
export const isEmailDocField = (field: FieldKind): boolean =>
  field.fieldtype === 'Data' && (field.options === 'Email' || field.component === 'email');

type Doc = Readonly<Record<string, unknown>> | undefined;

/** The country written on the record (`country` or `country_code`), or on its parent record. */
export const resolveRecordCountry = (...docs: Doc[]): string | undefined =>
  docs
    .flatMap((doc) => [doc?.['country'], doc?.['country_code']])
    .map(resolveCountryCode)
    .find(Boolean);

/** Phone rules: the session country comes first, then the country on the record. */
export const phoneOptionsFromFormatting = (
  formatting: SiteFormatting | undefined,
  locale?: RecordLocale,
  ...docs: Doc[]
): PhoneFormatOptions => ({
  region: resolveCountryCode(formatting?.country_code) ?? resolveRecordCountry(...docs),
  phoneFormat: formatting?.phone_format,
  language: locale,
});

function isValidUrlValue(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseNumericDraftValue(rawValue: unknown): number {
  if (typeof rawValue === 'number') {
    return rawValue;
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    // Review 1 Minor 2: Whitespace-only strings must NOT coerce to 0 via Number(' ').
    if (trimmed.length === 0) {
      return Number.NaN;
    }
    return Number(trimmed);
  }
  return Number.NaN;
}

/**
 * The error text of a changed phone or e-mail value that is invalid or too long when stored.
 * A saved value the user did not touch is not checked again.
 */
function contactProblem(
  locale: RecordLocale,
  field: DocField,
  value: string,
  saved: unknown,
  phoneOptions: PhoneFormatOptions,
): string | undefined {
  if (value === saved) return undefined;
  const label = field.label ?? field.fieldname;
  const email = isEmailDocField(field);
  const stored = email
    ? isValidEmail(value)
      ? normalizeEmailInput(value)
      : null
    : toE164Phone(value, phoneOptions);
  if (stored === null) {
    const key = email
      ? 'validationEmail'
      : needsCountryCode(value, phoneOptions)
        ? 'validationPhoneCountry'
        : 'validationPhone';
    return formatRecordMessage(locale, key, { label });
  }
  if (field.length && stored.length > field.length) {
    return formatRecordMessage(locale, 'validationMaxLength', { label, max: field.length });
  }
  return undefined;
}

/** Only send fields that still belong to the permitted layout. Preserve child row identity. */
export function normalizeEmailFields(
  meta: DocTypeMeta,
  data: Record<string, unknown>,
  fields: readonly DocField[] = meta.schema.fields,
  parent?: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (parent) {
    for (const key of [
      'name',
      'idx',
      'doctype',
      'parent',
      'parenttype',
      'parentfield',
      'docstatus',
    ]) {
      if (Object.hasOwn(data, key)) out[key] = data[key];
    }
  }
  // An update only includes dirty values. The full document already decided visibility
  // in computeDirtyFields, so an unchanged controller missing from the patch is not false.
  const available = fields.map((field) => {
    const condition = field.depends_on;
    const source = condition?.scope === 'parent' ? parent : data;
    return condition &&
      source &&
      source === (parent ?? data) &&
      !Object.hasOwn(source, condition.field) &&
      meta.schema.fields.some((candidate) => candidate.fieldname === condition.field)
      ? { ...field, depends_on: undefined }
      : field;
  });
  for (const field of visibleFields(available, data, parent)) {
    if (!Object.hasOwn(data, field.fieldname)) continue;
    const value = data[field.fieldname];
    out[field.fieldname] = value;
    const child =
      (field.fieldtype === 'Table' || field.fieldtype === 'Table MultiSelect') &&
      meta.child_tables[field.options ?? ''];
    if (typeof value === 'string' && isEmailDocField(field)) {
      out[field.fieldname] = normalizeEmailInput(value);
    } else if (child && Array.isArray(value)) {
      out[field.fieldname] = value.map((row: unknown) =>
        row && typeof row === 'object'
          ? normalizeEmailFields(meta, row as Record<string, unknown>, child.fields, data)
          : row,
      );
    }
  }
  return out;
}

/**
 * The server refuses a select value that is not one of the options. It skips the naming series
 * field, an empty value and a field without options. The form applies the same rule to the
 * choices it shows. A value that equals a shown choice exactly always passes here.
 */
function isUnknownSelectValue(field: DocField, rawValue: unknown): boolean {
  if (field.fieldtype !== 'Select' || field.fieldname === 'naming_series') {
    return false;
  }
  const choices = deriveSelectChoices(field);
  if (rawValue === undefined || rawValue === null || choices.length === 0) {
    return false;
  }
  // A list or an object is never one listed value, whatever its text form is.
  if (typeof rawValue === 'object') {
    return true;
  }
  const selected = String(rawValue);
  const trimmed = selected.trim();
  if (trimmed === '') {
    return false;
  }
  return !choices.some((choice) => choice.value === selected || choice.value === trimmed);
}

export interface ValidateDraftOptions {
  isExistingRecord?: boolean | undefined;
  baseRecord?: Readonly<Record<string, unknown>> | undefined;
  formatting?: SiteFormatting | undefined;
}

/** Frappe stores exactly six hexadecimal digits after the hash. */
export function isColorCode(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function validateRecordDraft(
  meta: DocTypeMeta,
  draftValues: Readonly<Record<string, unknown>>,
  locale: RecordLocale,
  options?: ValidateDraftOptions,
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of visibleFields(meta.schema.fields, draftValues)) {
    if (NON_DATA_FIELDTYPES.has(field.fieldtype)) {
      continue;
    }

    const state = evaluateFieldState(field, {
      doc: draftValues,
      isExistingRecord: options?.isExistingRecord,
      baseValue: options?.baseRecord?.[field.fieldname],
    });

    if (!state.visible || state.readOnly) {
      continue;
    }

    const label = field.label ?? field.fieldname;
    const rawValue = draftValues[field.fieldname];
    const required = state.required && !isOptionalPersonSurname(meta.schema.fields, field);

    if (required && !isDocumentTruthy(rawValue)) {
      errors[field.fieldname] = formatRecordMessage(locale, 'validationRequired', { label });
      continue;
    }

    if (rawValue === undefined || rawValue === null || rawValue === '') {
      continue;
    }

    if (rawValue instanceof UnreadNumber) {
      errors[field.fieldname] = rawValue.message(locale, label);
      continue;
    }

    if (
      field.fieldtype === 'Color' &&
      !isColorCode(rawValue) &&
      !(options?.isExistingRecord && options.baseRecord?.[field.fieldname] === rawValue)
    ) {
      errors[field.fieldname] = formatRecordMessage(locale, 'validationColor', { label });
      continue;
    }

    if (field.fieldtype === 'Int') {
      const num = parseNumericDraftValue(rawValue);
      if (!Number.isInteger(num)) {
        errors[field.fieldname] = formatRecordMessage(locale, 'validationInteger', { label });
        continue;
      }
      if (field.non_negative === true && num < 0) {
        errors[field.fieldname] = formatRecordMessage(locale, 'validationNonNegative', { label });
        continue;
      }
    }

    if (
      field.fieldtype === 'Float' ||
      field.fieldtype === 'Currency' ||
      field.fieldtype === 'Percent'
    ) {
      const num = parseNumericDraftValue(rawValue);
      if (!Number.isFinite(num)) {
        errors[field.fieldname] = formatRecordMessage(locale, 'validationNumber', { label });
        continue;
      }
      if (field.non_negative === true && num < 0) {
        errors[field.fieldname] = formatRecordMessage(locale, 'validationNonNegative', { label });
        continue;
      }
    }

    if (isUnknownSelectValue(field, rawValue)) {
      errors[field.fieldname] = formatRecordMessage(locale, 'validationSelectOption', { label });
      continue;
    }

    if (typeof rawValue === 'string') {
      if (isPhoneDocField(field) || isEmailDocField(field)) {
        const problem = contactProblem(
          locale,
          field,
          rawValue,
          options?.baseRecord?.[field.fieldname],
          phoneOptionsFromFormatting(options?.formatting, locale, draftValues),
        );
        if (problem) errors[field.fieldname] = problem;
        continue;
      }
      if (typeof field.length === 'number' && field.length > 0 && rawValue.length > field.length) {
        errors[field.fieldname] = formatRecordMessage(locale, 'validationMaxLength', {
          label,
          max: field.length,
        });
        continue;
      }
      if (field.fieldtype === 'Data' && field.options === 'URL' && !isValidUrlValue(rawValue)) {
        errors[field.fieldname] = formatRecordMessage(locale, 'validationUrl', { label });
        continue;
      }
    }

    if (field.fieldtype === 'Table' && field.options && Array.isArray(rawValue)) {
      const childSchema = meta.child_tables[field.options];
      if (childSchema) {
        // A table the user did not touch keeps its saved phone numbers and e-mails as they are.
        const savedTable = options?.baseRecord?.[field.fieldname];
        const untouchedTable = areValuesEqualForField(field, savedTable, rawValue);
        // The form finds the saved row by its name. A row without a saved row is a new row.
        const baseRows = indexBaseRows(options?.baseRecord?.[field.fieldname]);
        for (let rowIndex = 0; rowIndex < rawValue.length; rowIndex += 1) {
          const rowItem: unknown = rawValue[rowIndex];
          const rowRecord =
            typeof rowItem === 'object' && rowItem !== null
              ? (rowItem as Record<string, unknown>)
              : {};
          const rowName = rowRecord['name'];
          const baseRow = typeof rowName === 'string' ? baseRows.get(rowName) : undefined;
          for (const childField of childSchema.fields) {
            if (
              isLayoutBreakFieldType(childField.fieldtype) ||
              NON_DATA_FIELDTYPES.has(childField.fieldtype)
            ) {
              continue;
            }
            const childState = evaluateFieldState(childField, {
              doc: rowRecord,
              parent: draftValues,
              isExistingRecord: options?.isExistingRecord === true && baseRow !== undefined,
              baseValue: baseRow?.[childField.fieldname],
            });
            if (childState.visible && !childState.readOnly && childState.required) {
              if (!isDocumentTruthy(rowRecord[childField.fieldname])) {
                errors[field.fieldname] = formatRecordMessage(
                  locale,
                  'validationChildRowRequired',
                  {
                    row: rowIndex + 1,
                    label: childField.label ?? childField.fieldname,
                  },
                );
                break;
              }
            }
            const cell = rowRecord[childField.fieldname];
            if (childState.visible && !childState.readOnly && cell instanceof UnreadNumber) {
              errors[field.fieldname] = formatRecordMessage(locale, 'validationChildRow', {
                row: rowIndex + 1,
                message: cell.message(locale, childField.label ?? childField.fieldname),
              });
              break;
            }
            if (
              childField.fieldtype === 'Color' &&
              childState.visible &&
              !childState.readOnly &&
              !untouchedTable &&
              cell != null &&
              cell !== '' &&
              cell !== baseRow?.[childField.fieldname] &&
              !isColorCode(cell)
            ) {
              errors[field.fieldname] = formatRecordMessage(locale, 'validationChildRow', {
                row: rowIndex + 1,
                message: formatRecordMessage(locale, 'validationColor', {
                  label: childField.label ?? childField.fieldname,
                }),
              });
              break;
            }
            // The server checks the select fields of every row with the same rule.
            if (
              childState.visible &&
              !childState.readOnly &&
              isUnknownSelectValue(childField, rowRecord[childField.fieldname])
            ) {
              errors[field.fieldname] = formatRecordMessage(
                locale,
                'validationChildRowSelectOption',
                {
                  row: rowIndex + 1,
                  label: childField.label ?? childField.fieldname,
                },
              );
              break;
            }
            const problem =
              childState.visible &&
              !childState.readOnly &&
              !untouchedTable &&
              typeof cell === 'string' &&
              cell &&
              (isPhoneDocField(childField) || isEmailDocField(childField))
                ? contactProblem(
                    locale,
                    childField,
                    cell,
                    baseRow?.[childField.fieldname],
                    phoneOptionsFromFormatting(options?.formatting, locale, rowRecord, draftValues),
                  )
                : undefined;
            if (problem) {
              errors[field.fieldname] = formatRecordMessage(locale, 'validationChildRow', {
                row: rowIndex + 1,
                message: problem,
              });
              break;
            }
          }
          if (errors[field.fieldname]) {
            break;
          }
        }
      }
    }
  }

  return errors;
}

/**
 * Unclear number text that `validateRecordDraft` does not report, because the user cannot edit its
 * field now. One sentence for each text says where it is. The save must stop while there is one:
 * the server would never get the text, and the form would lose it.
 * `shown` has the names of the fields in the layout. A hidden section or tab hides its fields too.
 */
export function describeLostText(
  meta: DocTypeMeta,
  draftValues: Readonly<Record<string, unknown>>,
  locale: RecordLocale,
  baseRecord: Readonly<Record<string, unknown>>,
  shown: ReadonlySet<string>,
): string[] {
  const lost: string[] = [];
  // `set_only_once` locks a field that has a saved value.
  const isExistingRecord = Boolean(baseRecord['name']);
  const add = (cell: unknown, visible: boolean, readOnly: boolean, label: string) => {
    if (cell instanceof UnreadNumber && !(visible && !readOnly))
      lost.push(
        formatRecordMessage(locale, visible ? 'unreadLocked' : 'unreadHidden', {
          label,
          text: cell.text,
        }),
      );
  };
  for (const [name, value] of Object.entries(draftValues)) {
    if (!holdsUnread(value)) continue;
    const field = meta.schema.fields.find(({ fieldname }) => fieldname === name);
    const state =
      field &&
      evaluateFieldState(field, {
        doc: draftValues,
        isExistingRecord,
        baseValue: baseRecord[name],
      });
    const visible = state?.visible === true && shown.has(name);
    const readOnly = state?.readOnly === true;
    const label = field?.label ?? name;
    add(value, visible, readOnly, label);
    if (!Array.isArray(value)) continue;
    const columns = meta.child_tables[field?.options ?? '']?.fields;
    const baseRows = indexBaseRows(baseRecord[name]);
    value.forEach((row: Record<string, unknown>, index) => {
      const baseRow = baseRows.get(String(row?.['name']));
      for (const [key, cell] of Object.entries(row ?? {})) {
        const column = columns?.find(({ fieldname }) => fieldname === key);
        const cellState =
          column &&
          evaluateFieldState(column, {
            doc: row,
            parent: draftValues,
            parentReadOnly: readOnly,
            isExistingRecord: isExistingRecord && baseRow !== undefined,
            baseValue: baseRow?.[key],
          });
        add(
          cell,
          visible && cellState?.visible === true,
          cellState?.readOnly === true,
          formatRecordMessage(locale, 'unreadCell', {
            table: label,
            row: index + 1,
            label: column?.label ?? key,
          }),
        );
      }
    });
  }
  return lost;
}
