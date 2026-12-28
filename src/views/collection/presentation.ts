import { shortDate, shortDateTime } from '@/app/locale/short-date';
import type { Formatter } from '@/app/locale';
import { htmlToPlainText } from '@/components/safe-html/plain-text';

import type { CollectionText } from './messages';
import type { CollectionField, CollectionRow, SummaryState } from './types';
import { cellText } from './model';
const renderers = new Set([
  'Input',
  'Text',
  'Select',
  'DatePicker',
  'InputNumber',
  'Checkbox',
  'Link',
  'input',
  'text',
  'select',
  'date',
  'number',
  'check',
  'link',
]);
export function dateValue(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
    ? time
    : undefined;
}
/**
 * A rich text field's value is HTML. The list cell shows only plain text.
 * The shared function in the `safe-html` folder extracts the text (GV-2).
 */
const richTextTypes = new Set(['Text Editor', 'HTML Editor']);
/** The cell's visible text. Dates and numbers are written in the format of the user's country (IC-13). */
export function displayCell(
  row: CollectionRow,
  field: CollectionField,
  format: Formatter,
  text: CollectionText,
  /** Display name of a record type or a role. */
  recordName?: (doctype: string, name: string) => string,
): string {
  const value = row[field.fieldname];
  if (value === null || value === undefined) return text('collection.cell.empty');
  if (field.nameOf && recordName && typeof value === 'string')
    return recordName(field.nameOf, value);
  if (typeof value === 'string' && richTextTypes.has(field.fieldtype))
    return htmlToPlainText(value);
  if (field.fieldtype === 'Datetime' && typeof value === 'string')
    return shortDateTime(format, value);
  if (field.fieldtype === 'Time' && format.country)
    return format.country.fieldText(format.intl, value) || String(value);
  // With country formats a date is short. The backend's component names are not in `renderers`.
  const short = field.fieldtype === 'Date' && format.country;
  const known = short || (field.fieldtype === 'Duration' && format.country);
  if (!known && (!field.component || !renderers.has(field.component))) return String(value);
  if (field.fieldtype === 'Date') {
    if (dateValue(value) === undefined) return text('collection.cell.invalidDate');
    const date = shortDate(format, value as string);
    return short ? date : text('collection.cell.date', { date });
  }
  if (typeof value === 'number') return format.number(value, { maximumFractionDigits: 4 });
  if (typeof value === 'boolean') return text(value ? 'collection.cell.yes' : 'collection.cell.no');
  return cellText(row, field, text('collection.cell.empty'));
}
/** `emptyLabel` names the group of records without a value. */
export function groupRows(rows: CollectionRow[], field: CollectionField, emptyLabel: string) {
  const groups = new Map<string, { label: string; rows: CollectionRow[] }>();
  for (const choice of field.choices) groups.set(choice.value, { label: choice.label, rows: [] });
  for (const row of rows) {
    const key = String(row[field.fieldname] ?? '');
    const group = groups.get(key) ?? { label: cellText(row, field, emptyLabel), rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, group]) => ({ ...group, key }));
}

export interface GroupCount {
  key: string;
  label: string;
  count: number;
}
/** Groups and scope. Counts all records if the server summary is ready, else only the page. */
export function groupCounts(
  rows: CollectionRow[],
  field: CollectionField,
  summary: SummaryState | undefined,
  emptyLabel: string,
): { scope: 'all' | 'page'; groups: GroupCount[]; total: number; truncated: boolean } {
  if (summary?.status === 'ready') {
    return {
      scope: 'all',
      groups: summary.summary.groups.map((group) => ({
        key: String(group.value ?? ''),
        label:
          group.value === null
            ? emptyLabel
            : (field.choices.find((choice) => choice.value === String(group.value))?.label ??
              String(group.value)),
        count: group.count,
      })),
      total: summary.summary.totalCount,
      truncated: summary.summary.truncated,
    };
  }
  return {
    scope: 'page',
    groups: groupRows(rows, field, emptyLabel).map((group) => ({
      key: group.key,
      label: group.label,
      count: group.rows.length,
    })),
    total: rows.length,
    truncated: false,
  };
}
/** A sentence describing the summary state. Empty while the page summary is in use. */
export function summaryNotice(
  summary: SummaryState | undefined,
  text: CollectionText,
): string | undefined {
  if (!summary) return undefined;
  if (summary.status === 'loading') return text('collection.summary.loading');
  if (summary.status === 'error') return text('collection.summary.error');
  if (summary.status === 'unauthorized') return text('collection.summary.unauthorized');
  if (summary.status === 'ready' && summary.summary.truncated)
    return text('collection.summary.truncated');
  return undefined;
}
