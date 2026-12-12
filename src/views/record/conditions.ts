import type { DocField, FieldCondition } from './types';

export interface ConditionContext {
  doc: Readonly<Record<string, unknown>>;
  parent?: Readonly<Record<string, unknown>> | undefined;
}

export interface EvaluatedFieldState {
  visible: boolean;
  required: boolean;
  readOnly: boolean;
  collapsible: boolean;
}

export function isDocumentTruthy(value: unknown): boolean {
  if (value === null || value === undefined || value === false || value === 0 || value === '') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return true;
}

export function evaluateCondition(condition: FieldCondition, context: ConditionContext): boolean {
  const targetDoc = condition.scope === 'parent' ? (context.parent ?? {}) : context.doc;
  const actual = targetDoc[condition.field];

  switch (condition.op) {
    case 'truthy':
      return isDocumentTruthy(actual);
    case 'falsy':
      return !isDocumentTruthy(actual);
    case 'eq':
      return actual === condition.value;
    case 'ne':
      return actual !== condition.value;
    case 'gt':
      if (typeof actual === 'number' && typeof condition.value === 'number') {
        return actual > condition.value;
      }
      if (typeof actual === 'string' && typeof condition.value === 'string') {
        return actual > condition.value;
      }
      return false;
    case 'gte':
      if (typeof actual === 'number' && typeof condition.value === 'number') {
        return actual >= condition.value;
      }
      if (typeof actual === 'string' && typeof condition.value === 'string') {
        return actual >= condition.value;
      }
      return false;
    case 'lt':
      if (typeof actual === 'number' && typeof condition.value === 'number') {
        return actual < condition.value;
      }
      if (typeof actual === 'string' && typeof condition.value === 'string') {
        return actual < condition.value;
      }
      return false;
    case 'lte':
      if (typeof actual === 'number' && typeof condition.value === 'number') {
        return actual <= condition.value;
      }
      if (typeof actual === 'string' && typeof condition.value === 'string') {
        return actual <= condition.value;
      }
      return false;
  }
}

export interface EvaluateFieldStateOptions extends ConditionContext {
  isExistingRecord?: boolean | undefined;
  baseValue?: unknown;
  parentReadOnly?: boolean | undefined;
}

export function evaluateFieldState(
  field: DocField,
  options: EvaluateFieldStateOptions,
): EvaluatedFieldState {
  const unsupported = new Set(field.unsupported_conditions ?? []);

  let visible = field.hidden !== true;
  if (visible && field.depends_on && !unsupported.has('depends_on')) {
    visible = evaluateCondition(field.depends_on, options);
  }

  let required = field.reqd === true;
  if (!required && field.mandatory_depends_on && !unsupported.has('mandatory_depends_on')) {
    required = evaluateCondition(field.mandatory_depends_on, options);
  }
  if (!visible) {
    required = false;
  }

  let readOnly =
    field.read_only ||
    field.fieldtype === 'Read Only' ||
    options.parentReadOnly === true ||
    unsupported.has('read_only_depends_on');

  if (!readOnly && field.set_only_once === true && options.isExistingRecord === true) {
    if (options.baseValue != null && options.baseValue !== '') {
      readOnly = true;
    }
  }

  if (!readOnly && field.read_only_depends_on) {
    readOnly = evaluateCondition(field.read_only_depends_on, options);
  }

  let collapsible = field.collapsible === true;
  if (collapsible && field.collapsible_depends_on && !unsupported.has('collapsible_depends_on')) {
    collapsible = evaluateCondition(field.collapsible_depends_on, options);
  }

  return {
    visible,
    required,
    readOnly,
    collapsible,
  };
}

type FieldValues = Readonly<Record<string, unknown>>;

/** Doctype searched, fetched and checked for a Link or Dynamic Link value. */
export function linkTargetDoctype(field: DocField, doc: FieldValues): string {
  const { fieldtype, options } = field;
  const raw = fieldtype === 'Dynamic Link' && options ? doc[options] : options;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function savedOnce(field: DocField, base: FieldValues | undefined) {
  const saved = base?.[field.fieldname];
  return field.set_only_once && base?.['name'] && saved != null && saved !== '';
}

function lockedLinkFields(fields: readonly DocField[], base: FieldValues | undefined) {
  const locked = new Set(
    fields.filter((field) => savedOnce(field, base)).map((field) => field.fieldname),
  );
  for (const name of locked) {
    const field = fields.find((candidate) => candidate.fieldname === name);
    if (field?.fieldtype === 'Dynamic Link' && field.options) locked.add(field.options);
  }
  return locked;
}

export function fetchDestinations(
  fields: readonly DocField[],
  source: string,
  current: FieldValues,
  base: FieldValues | undefined,
) {
  const locked = lockedLinkFields(fields, base);
  return fields.flatMap((field) => {
    const value = current[field.fieldname];
    if (locked.has(field.fieldname) || (field.fetch_if_empty && value != null && value !== ''))
      return [];
    const [link, key, extra] = field.fetch_from?.split('.') ?? [];
    return link === source && key && extra === undefined ? [{ field, key }] : [];
  });
}

export function fetchedFieldChanges(
  destinations: ReturnType<typeof fetchDestinations>,
  linked: FieldValues,
) {
  const changes: Record<string, unknown> = {};
  for (const { field, key } of destinations) {
    changes[field.fieldname] = Object.hasOwn(linked, key) ? linked[key] : null;
  }
  return changes;
}

export function clearChangedDynamicLinks(
  fields: readonly DocField[],
  previous: FieldValues,
  changes: Record<string, unknown>,
  base: FieldValues | undefined,
) {
  const pending = new Set(Object.keys(changes));
  for (const key of lockedLinkFields(fields, base)) {
    if (pending.delete(key)) changes[key] = previous[key];
  }
  const current = { ...previous, ...changes };
  const clear = (name: string) => {
    current[name] = changes[name] = null;
    pending.add(name);
  };
  for (const key of pending) {
    for (const field of fields) {
      const { fieldtype, fieldname: name, options: control } = field;
      if (fieldtype !== 'Dynamic Link') continue;
      const target = linkTargetDoctype(field, current);
      const supplied = changes[name];
      const retargeted = key === control && target !== linkTargetDoctype(field, previous);
      if (!retargeted && !(key === name && supplied)) continue;
      if (supplied && target) continue;
      clear(name);
      for (const { field } of fetchDestinations(fields, name, current, base)) {
        clear(field.fieldname);
      }
    }
  }
}

type Row = Record<string, unknown>;
const rowKeys = new WeakMap<Row, number>();
let rowSequence = 0;

export function childRowKey(row: Row) {
  if (typeof row.name === 'string' && row.name) return 'saved:' + row.name;
  if (!rowKeys.has(row)) rowKeys.set(row, ++rowSequence);
  return 'draft:' + rowKeys.get(row);
}

export function editChildRow(row: Row, changes: Row) {
  const next = { ...row, ...changes };
  childRowKey(row);
  const key = rowKeys.get(row);
  if (key !== undefined) rowKeys.set(next, key);
  return next;
}

export function childRows(value: unknown): Row[] {
  return Array.isArray(value)
    ? value.filter((row): row is Row => !!row && typeof row === 'object')
    : [];
}
