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

export function isTable(
  field: DocField | undefined,
): field is DocField & { fieldtype: 'Table' | 'Table MultiSelect' } {
  return field?.fieldtype === 'Table' || field?.fieldtype === 'Table MultiSelect';
}

export function hasAssignedValue(value: unknown, field?: DocField) {
  return isTable(field) && Array.isArray(value) ? value.length > 0 : value != null && value !== '';
}

export function isDocumentTruthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return hasAssignedValue(value) && value !== false && value !== 0;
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

function savedOnce(field: DocField, value: unknown) {
  return field.set_only_once === true && hasAssignedValue(value);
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
    (options.isExistingRecord === true && savedOnce(field, options.baseValue)) ||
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

export function fieldNamed(fields: readonly DocField[], name?: string) {
  return fields.find((field) => field.fieldname === name);
}

export function dynamicController(field?: DocField) {
  return field?.fieldtype === 'Dynamic Link' ? field.options : undefined;
}

/** Doctype searched, fetched and checked for a Link or Dynamic Link value. */
export function linkTargetDoctype(field: DocField, doc: FieldValues): string {
  const controller = dynamicController(field);
  const raw = controller ? doc[controller] : field.options;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function lockedLinkFields(fields: readonly DocField[], base: FieldValues | undefined) {
  const locked = new Set<string>();
  if (!base?.name) return locked;
  for (const field of fields) {
    if (savedOnce(field, base[field.fieldname])) locked.add(field.fieldname);
  }
  for (const name of locked) {
    const controller = dynamicController(fieldNamed(fields, name));
    if (controller) locked.add(controller);
  }
  return locked;
}

export function fetchDestinations(
  fields: readonly DocField[],
  linkField: DocField,
  current: FieldValues,
  base: FieldValues | undefined,
  ancestors: readonly string[] = [],
  optionalOnly = false,
) {
  const source = linkField.fieldname;
  if (
    !['Link', 'Dynamic Link'].includes(linkField.fieldtype) ||
    (current[source] && !linkTargetDoctype(linkField, current))
  )
    return [];
  const locked = lockedLinkFields(fields, base);
  return fields.flatMap((field) => {
    const [link, key, extra] = field.fetch_from?.split('.') ?? [];
    const name = field.fieldname;
    return link === source &&
      key &&
      extra === undefined &&
      name !== source &&
      !ancestors.includes(name) &&
      !locked.has(name) &&
      (field.fetch_if_empty ? !hasAssignedValue(current[name], field) : !optionalOnly)
      ? [{ field, key }]
      : [];
  });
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
      const name = field.fieldname;
      if (field.fieldtype !== 'Dynamic Link') continue;
      const target = linkTargetDoctype(field, current);
      const supplied = changes[name];
      const retargeted = key === field.options && target !== linkTargetDoctype(field, previous);
      if (!retargeted && !(key === name && supplied)) continue;
      if (supplied && target) continue;
      clear(name);
      for (const target of fetchDestinations(fields, field, current, base)) {
        clear(target.field.fieldname);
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
