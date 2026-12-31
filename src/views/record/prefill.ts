import { localeBundle } from '@/app/locale';
import { writeActiveNumber } from '@/app/locale/number-format';

import { formatRecordMessage } from './messages';
import type { RecordMessageKey } from './messages';
import type {
  DocTypeMeta,
  NewRecordContext,
  PrefillRow,
  PrefillSource,
  PrefillValue,
  RecordDocument,
  RecordLocale,
} from './types';

/**
 * Fill a new record from a host-supplied context. Only fields named in the context and present in
 * metadata are touched. A field named with a null value or a null source is cleared, so stale
 * metadata defaults never look like server data.
 */
export function applyNewRecordContext(
  meta: DocTypeMeta,
  initial: RecordDocument,
  context: NewRecordContext | undefined,
) {
  if (!context) return { meta, record: initial };
  const record = { ...initial };
  const prefillSources: Record<string, PrefillSource> = {};
  const readOnly = new Set(context.readOnly ?? []);
  const rows = context.rows ?? {};
  const fields = meta.schema.fields.map((field) => {
    const key = field.fieldname;
    if (Object.hasOwn(rows, key) && field.fieldtype === 'Table') {
      const source = context.sources[key];
      const childFields = field.options ? meta.child_tables[field.options]?.fields : undefined;
      record[key] = source && childFields ? copyRows(rows[key] ?? [], childFields) : [];
      if (source && childFields) prefillSources[key] = source;
      return readOnly.has(key) ? { ...field, read_only: true } : field;
    }
    if (!Object.hasOwn(context.values, key)) return field;
    const value = context.values[key];
    const source = context.sources[key];
    record[key] = value != null && source ? value : null;
    if (value != null && source) prefillSources[key] = source;
    // Keep metadata's numeric type when present. Data controls use string values.
    if (typeof record[key] === 'number' && field.fieldtype === 'Data') {
      record[key] = String(record[key]);
    }
    return readOnly.has(key) ? { ...field, read_only: true } : field;
  });
  return { meta: { ...meta, schema: { ...meta.schema, fields } }, record, prefillSources };
}

/** Keep only child fields known to metadata. Row identity of the source document is dropped. */
function copyRows(
  rows: readonly PrefillRow[],
  childFields: readonly { fieldname: string }[],
): Record<string, PrefillValue>[] {
  return rows.map((row) => {
    const copy: Record<string, PrefillValue> = {};
    for (const { fieldname } of childFields) {
      if (fieldname !== 'name' && Object.hasOwn(row, fieldname))
        copy[fieldname] = row[fieldname] ?? null;
    }
    return copy;
  });
}

const SOURCE_NOTES: Readonly<Record<string, RecordMessageKey>> = {
  Employee: 'sourceEmployee',
  'Leave Type': 'sourceLeaveType',
  'Leave Allocation': 'sourceLeaveAllocation',
  'Leave Ledger Entry': 'sourceLeaveBalance',
};

/** A source without a known note shows no note. */
export function prefillSourceNote(source: PrefillSource | undefined, locale: RecordLocale) {
  const key = source ? SOURCE_NOTES[source] : undefined;
  return key ? formatRecordMessage(locale, key) : undefined;
}

/** Format only the visible balance. Keep raw values out of localized display strings. */
export function formatLeaveBalance(value: unknown, locale: RecordLocale): string {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') return '';
  const days = Number(value);
  if (!Number.isFinite(days)) return '';
  return writeActiveNumber(localeBundle(locale).intl, days, {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
    maximumFractionDigits: 20,
  });
}
