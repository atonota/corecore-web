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

function hasValue(value: unknown, fieldtype?: DocField['fieldtype']) {
  if ((fieldtype === 'Table' || fieldtype === 'Table MultiSelect') && Array.isArray(value)) {
    return value.length > 0;
  }
  return value != null && value !== '';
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

  const readOnly =
    field.read_only ||
    field.fieldtype === 'Read Only' ||
    options.parentReadOnly === true ||
    unsupported.has('read_only_depends_on') ||
    (options.isExistingRecord === true &&
      field.set_only_once === true &&
      hasValue(options.baseValue, field.fieldtype)) ||
    Boolean(field.read_only_depends_on && evaluateCondition(field.read_only_depends_on, options));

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

/** Doctype used by Link and Dynamic Link searches. */
export function linkTargetDoctype(field: DocField, doc: FieldValues): string {
  const { fieldtype, options } = field;
  const raw = fieldtype === 'Dynamic Link' && options ? doc[options] : options;
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Fields whose value must not change, plus the controllers of locked dynamic
 * links. `set_only_once` fields lock on their saved value. A dynamic link
 * locks when its value in `context.doc` is filled and its effective read-only
 * state (including `read_only_depends_on`) is true for the given context.
 * A controller locks only while its value in `context.doc` is filled.
 * Display and change handling must both use this helper.
 */
export function lockedLinkFields(
  fields: readonly DocField[],
  base: FieldValues | undefined,
  context: ConditionContext = { doc: base ?? {} },
) {
  const locked = new Set<string>();
  const savedRecord = base?.name ? base : undefined;
  for (const field of fields) {
    const name = field.fieldname;
    const saved = savedRecord && Object.hasOwn(savedRecord, name) ? savedRecord[name] : undefined;
    const readOnlyLink =
      field.fieldtype === 'Dynamic Link' &&
      Object.hasOwn(context.doc, name) &&
      hasValue(context.doc[name]) &&
      evaluateFieldState(field, {
        ...context,
        isExistingRecord: Boolean(savedRecord),
        baseValue: saved,
      }).readOnly;
    if ((field.set_only_once && hasValue(saved, field.fieldtype)) || readOnlyLink) locked.add(name);
  }
  for (const name of locked) {
    const controller = fields.find(
      (field) => field.fieldname === name && field.fieldtype === 'Dynamic Link',
    )?.options;
    if (controller && hasValue(context.doc[controller])) locked.add(controller);
  }
  return locked;
}

export function clearChangedDynamicLinks(
  fields: readonly DocField[],
  previous: FieldValues,
  changes: Record<string, unknown>,
  base: FieldValues | undefined,
  parent?: FieldValues,
) {
  const pending = new Set(Object.keys(changes));
  const locked = lockedLinkFields(fields, base, { doc: previous, parent });
  for (const key of locked) {
    if (pending.delete(key)) changes[key] = previous[key];
  }
  const current = { ...previous, ...changes };
  const clear = (name: string) => {
    current[name] = changes[name] = null;
    pending.add(name);
  };
  for (const key of pending) {
    for (const field of fields) {
      const name = field.fieldname;
      // A locked link keeps its value even when its empty controller gets a first value.
      if (field.fieldtype !== 'Dynamic Link' || locked.has(name)) continue;
      const target = linkTargetDoctype(field, current);
      const supplied = Object.hasOwn(changes, name) ? changes[name] : undefined;
      const retargeted = key === field.options && target !== linkTargetDoctype(field, previous);
      if (!retargeted && !(key === name && supplied)) continue;
      if (supplied && target) continue;
      clear(name);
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
