// Pure functions of the data transfer page (G-97 part 3, AJA-2493).
//
// The field list comes from the server's definition endpoint (`platform_core.api.meta.get_doctype`).
// The endpoint returns only fields the user can read. Export writes only these fields.
// Even if the server sends an extra field in a row, that field does not enter the file.
import type { DocTypeMeta } from '@/api';

export interface DataColumn {
  fieldname: string;
  label: string;
}

/** Field types that carry no value or are not exported. A password is never written. */
const NO_VALUE_TYPES = new Set([
  'Section Break',
  'Column Break',
  'Tab Break',
  'HTML',
  'Button',
  'Image',
  'Fold',
  'Heading',
  'Table',
  'Table MultiSelect',
  'Password',
]);

/** The Frappe column-mapping value for "do not import this column". */
export const SKIP_COLUMN = "Don't Import";

type Field = DocTypeMeta['schema']['fields'][number];

const valueFields = (meta: DocTypeMeta): Field[] =>
  meta.schema.fields.filter((field) => !NO_VALUE_TYPES.has(field.fieldtype));

const labelOf = (field: Field) => field.label?.trim() || field.fieldname;

/** Export columns. The first column is the record ID. The rest are readable value fields. */
export function exportColumns(meta: DocTypeMeta): DataColumn[] {
  return [
    { fieldname: 'name', label: 'ID' },
    ...valueFields(meta).map((field) => ({ fieldname: field.fieldname, label: labelOf(field) })),
  ];
}

/**
 * Columns of the import template. Only writable value fields are included.
 * Frappe matches a column header by label or by field name. If two fields share a label, the field name is written.
 */
export function templateColumns(meta: DocTypeMeta): DataColumn[] {
  const fields = valueFields(meta).filter((field) => !field.read_only);
  const counts = new Map<string, number>();
  for (const field of fields) counts.set(labelOf(field), (counts.get(labelOf(field)) ?? 0) + 1);
  return fields.map((field) => ({
    fieldname: field.fieldname,
    label: counts.get(labelOf(field)) === 1 ? labelOf(field) : field.fieldname,
  }));
}

/** Prefixes that a spreadsheet program may run as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

export type CsvSeparator = ',' | ';';

/** The country's number format decides. Without it the language does. */
export function csvSeparator(locale: string, countryMark?: ',' | '.'): CsvSeparator {
  const decimal =
    countryMark ??
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value;
  return decimal === ',' ? ';' : ',';
}

function cell(value: unknown, separator: CsvSeparator): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  let text = typeof value === 'string' ? value : JSON.stringify(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return text.includes(separator) || /["\r\n]/.test(text) || text !== text.trim()
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

/** Builds the CSV text. Only the given columns are read from a row. Line endings are CRLF. */
export function toCsv(
  columns: readonly DataColumn[],
  rows: readonly Record<string, unknown>[],
  separator: CsvSeparator = ',',
) {
  const lines = [columns.map((column) => cell(column.label, separator)).join(separator)];
  for (const row of rows)
    lines.push(columns.map((column) => cell(row[column.fieldname], separator)).join(separator));
  return lines.join('\r\n');
}

export interface PreviewColumn {
  index: number;
  header: string;
  /** The field Frappe suggests. It is `null` when there is no match. */
  field: string | null;
}
export interface ImportPreview {
  columns: PreviewColumn[];
  rows: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads the `get_preview_from_template` response. Throws an `invalid_response` error if the format is broken. */
export function parsePreview(value: unknown): ImportPreview {
  if (!isRecord(value) || !Array.isArray(value.columns) || !Array.isArray(value.data)) {
    throw new Error('invalid_response');
  }
  const columns = value.columns.map((column, index): PreviewColumn => {
    if (!isRecord(column)) throw new Error('invalid_response');
    const header = typeof column.header_title === 'string' ? column.header_title : '';
    const df = isRecord(column.df) ? column.df : undefined;
    const field =
      column.skip_import !== true && typeof df?.fieldname === 'string' ? df.fieldname : null;
    return { index, header, field };
  });
  return { columns, rows: value.data.length };
}

/** Converts the mapping to the JSON text of Frappe's `template_options` field. */
export function templateOptions(map: Readonly<Record<number, string | null>>): string {
  const columnToField = Object.fromEntries(
    Object.entries(map).map(([index, field]) => [index, field ?? SKIP_COLUMN]),
  );
  return JSON.stringify({ column_to_field_map: columnToField });
}

export interface ImportFailure {
  /** Row numbers in the file. The header row is row 1. */
  rows: number[];
  messages: string[];
}

function parseJsonList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Strips HTML tags from the server message. The screen shows the message as plain text. */
const plain = (text: string) =>
  text
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Extracts only the failed rows from the `get_import_logs` response. */
export function parseImportLogs(value: unknown): ImportFailure[] {
  if (!Array.isArray(value)) throw new Error('invalid_response');
  return value.filter(isRecord).flatMap((log) => {
    if (log.success === 1 || log.success === true) return [];
    const rows = parseJsonList(log.row_indexes).filter(
      (row): row is number => typeof row === 'number' && Number.isInteger(row),
    );
    const messages = parseJsonList(log.messages)
      .map((entry) =>
        typeof entry === 'string'
          ? entry
          : isRecord(entry) && typeof entry.message === 'string'
            ? entry.message
            : '',
      )
      .map(plain)
      .filter(Boolean);
    return [{ rows, messages }];
  });
}

/** Frappe Data Import statuses. An unknown value counts as "Pending". */
export type ImportStatus = 'Pending' | 'Success' | 'Partial Success' | 'Error' | 'Timed Out';
const STATUSES = new Set<ImportStatus>([
  'Pending',
  'Success',
  'Partial Success',
  'Error',
  'Timed Out',
]);
export const importStatus = (value: unknown): ImportStatus =>
  typeof value === 'string' && STATUSES.has(value as ImportStatus)
    ? (value as ImportStatus)
    : 'Pending';
