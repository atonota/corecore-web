import { isLayoutBreakFieldType } from './layout';
import type { DocTypeMeta, RecordDocument } from './types';

const AMEND_CHILD_SYSTEM_KEYS = new Set([
  'name',
  'parent',
  'parentfield',
  'parenttype',
  'docstatus',
  'owner',
  'creation',
  'modified',
  'modified_by',
]);

/** Copy of a cancelled record for Amend. Only fields of the form are copied. */
export function buildAmendPayload(
  meta: DocTypeMeta,
  record: RecordDocument,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of meta.schema.fields) {
    if (isLayoutBreakFieldType(field.fieldtype) || !(field.fieldname in record)) continue;
    const value = record[field.fieldname];
    if (Array.isArray(value)) {
      payload[field.fieldname] = value.map((row: unknown) =>
        typeof row === 'object' && row !== null
          ? Object.fromEntries(
              Object.entries(row).filter(([key]) => !AMEND_CHILD_SYSTEM_KEYS.has(key)),
            )
          : row,
      );
    } else {
      payload[field.fieldname] = value;
    }
  }
  payload['amended_from'] = record.name;
  return payload;
}
