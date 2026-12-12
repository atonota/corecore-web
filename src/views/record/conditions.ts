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
