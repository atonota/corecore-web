import type { DocField } from './types';

/** One value that a link field copies from the linked record into a field of this record. */
export interface FetchRule {
  target: string;
  source: string;
}

/** The copy rules of a form. The key is the name of the link field. */
export type FetchPlan = ReadonlyMap<string, readonly FetchRule[]>;

const LINK_FIELD_TYPES: ReadonlySet<string> = new Set(['Link', 'Dynamic Link']);

// The desk form copies a value into these field types. It copies into any read-only field too.
const FETCH_TARGET_TYPES: ReadonlySet<string> = new Set([
  'Data',
  'Read Only',
  'Text',
  'Small Text',
  'Currency',
  'Check',
  'Text Editor',
  'Attach Image',
  'Code',
  'Link',
  'Float',
  'Int',
  'Date',
  'Datetime',
  'Select',
  'Duration',
  'Time',
  'Percent',
  'Phone',
  'Barcode',
  'Autocomplete',
  'Icon',
  'Color',
  'Rating',
]);

/**
 * Read the `fetch_from` settings of a form. A setting has the form `link_field.source_field`.
 * A setting is skipped when its link field is not a link field of the same form.
 */
export function buildFetchPlan(fields: readonly DocField[]): FetchPlan {
  const linkFieldNames = new Set(
    fields.filter((field) => LINK_FIELD_TYPES.has(field.fieldtype)).map((field) => field.fieldname),
  );
  const plan = new Map<string, FetchRule[]>();
  for (const field of fields) {
    if (!field.read_only && !FETCH_TARGET_TYPES.has(field.fieldtype)) {
      continue;
    }
    const [linkFieldName, source, ...extraParts] = (field.fetch_from ?? '').split('.');
    if (!linkFieldName || !source || extraParts.length > 0 || !linkFieldNames.has(linkFieldName)) {
      continue;
    }
    const rules = plan.get(linkFieldName) ?? [];
    rules.push({ target: field.fieldname, source });
    plan.set(linkFieldName, rules);
  }
  return plan;
}

/**
 * Return the new values of the target fields. `linked` is the record the link field points to.
 * When the link field is empty, `linked` is undefined and every target becomes empty.
 */
export function fetchedValues(
  rules: readonly FetchRule[],
  linked: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  const hasLinkedRecord = typeof linked?.['name'] === 'string' && linked['name'].length > 0;
  // The object has no prototype, so a target such as `__proto__` becomes an own entry.
  const changes = Object.create(null) as Record<string, unknown>;
  for (const rule of rules) {
    changes[rule.target] =
      hasLinkedRecord && Object.hasOwn(linked, rule.source) ? linked[rule.source] : '';
  }
  return changes;
}
