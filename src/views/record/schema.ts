import type {
  ConditionScope,
  DocField,
  DocTypeMeta,
  DocTypeSchema,
  FieldCondition,
  LinkOption,
  RecordDocument,
  ScalarComparisonOperator,
  SelectChoice,
  Sensitivity,
  TruthConditionOperator,
  UnsupportedConditionKind,
} from './types';

export class SchemaValidationError extends Error {
  public readonly path: string;

  public constructor(message: string, path = '$') {
    super(`${path}: ${message}`);
    this.name = 'SchemaValidationError';
    this.path = path;
  }
}

const ALLOWED_META_KEYS = new Set([
  'schema',
  'meta_hash',
  'perm_version',
  'child_tables',
  'catalog_version',
  'mobile_cache_allowed',
  'truncated',
]);

const ALLOWED_DOCTYPE_KEYS = new Set([
  'name',
  'module',
  'fields',
  'title_field',
  'search_fields',
  'sort_field',
  'sensitivity',
  'support_mask_fields',
  'is_submittable',
]);

const ALLOWED_FIELD_KEYS = new Set([
  'fieldname',
  'link_filters',
  'fieldtype',
  'read_only',
  'label',
  'description',
  'options',
  'default',
  'reqd',
  'hidden',
  'permlevel',
  'depends_on',
  'mandatory_depends_on',
  'read_only_depends_on',
  'fetch_from',
  'fetch_if_empty',
  'set_only_once',
  'unique',
  'in_list_view',
  'in_standard_filter',
  'precision',
  'length',
  'non_negative',
  'collapsible',
  'collapsible_depends_on',
  'unsupported_conditions',
  'component',
  'sensitivity',
  'choices',
]);

const ALLOWED_CONDITION_KEYS = new Set(['scope', 'field', 'op', 'value']);
const ALLOWED_CHOICE_KEYS = new Set(['value', 'label']);
const TRUTH_OPS = new Set<TruthConditionOperator>(['truthy', 'falsy']);
const SCALAR_OPS = new Set<ScalarComparisonOperator>(['eq', 'ne', 'gt', 'gte', 'lt', 'lte']);
const UNSUPPORTED_CONDITIONS = new Set<UnsupportedConditionKind>([
  'depends_on',
  'mandatory_depends_on',
  'read_only_depends_on',
  'collapsible_depends_on',
]);

function isValidLinkFilterRow(row: unknown): row is readonly unknown[] {
  if (!Array.isArray(row) || (row.length !== 3 && row.length !== 4)) return false;
  for (let i = 0; i < row.length - 1; i += 1) {
    const item: unknown = row[i];
    if (typeof item !== 'string' || item.trim().length === 0) return false;
  }
  return row.length - 1 in row;
}

function parseLinkFilters(raw: unknown, path: string): DocField['link_filters'] {
  if (raw == null || raw === '') return undefined;
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      throw new SchemaValidationError('Invalid link filters', path);
    }
  }
  if (isPlainObject(value) || (Array.isArray(value) && value.every(isValidLinkFilterRow))) {
    return value;
  }
  throw new SchemaValidationError('Invalid link filters', path);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string,
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new SchemaValidationError(`Unexpected property "${key}"`, path);
    }
  }
}

function assertString(value: unknown, path: string, nonEmpty = false): string {
  if (typeof value !== 'string') {
    throw new SchemaValidationError('Expected string', path);
  }
  if (nonEmpty && value.trim().length === 0) {
    throw new SchemaValidationError('Expected non-empty string', path);
  }
  return value;
}

function assertNullableString(value: unknown, path: string): string | null {
  if (value === null) {
    return null;
  }
  return assertString(value, path);
}

function assertOptionalNullableString(value: unknown, path: string): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  return assertNullableString(value, path);
}

function assertBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new SchemaValidationError('Expected boolean', path);
  }
  return value;
}

function assertOptionalBoolean(value: unknown, path: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  return assertBoolean(value, path);
}

function assertSensitivity(value: unknown, path: string): Sensitivity {
  if (value === 'standard' || value === 'restricted') {
    return value;
  }
  throw new SchemaValidationError('Expected sensitivity "standard" or "restricted"', path);
}

function validateCondition(input: unknown, path: string): FieldCondition {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected condition object', path);
  }
  assertAllowedKeys(input, ALLOWED_CONDITION_KEYS, path);

  const rawScope = input['scope'];
  if (rawScope !== 'doc' && rawScope !== 'parent') {
    throw new SchemaValidationError('Expected condition scope "doc" or "parent"', `${path}.scope`);
  }
  const scope: ConditionScope = rawScope;
  const field = assertString(input['field'], `${path}.field`, true);
  const rawOp = assertString(input['op'], `${path}.op`, true);

  if (TRUTH_OPS.has(rawOp as TruthConditionOperator)) {
    if ('value' in input) {
      throw new SchemaValidationError(
        `Operator "${rawOp}" must not carry a comparison value`,
        `${path}.value`,
      );
    }
    return {
      scope,
      field,
      op: rawOp as TruthConditionOperator,
    };
  }

  if (SCALAR_OPS.has(rawOp as ScalarComparisonOperator)) {
    if (!('value' in input)) {
      throw new SchemaValidationError(
        `Operator "${rawOp}" requires a scalar comparison value`,
        `${path}.value`,
      );
    }
    const rawVal = input['value'];
    if (
      rawVal !== null &&
      typeof rawVal !== 'string' &&
      typeof rawVal !== 'number' &&
      typeof rawVal !== 'boolean'
    ) {
      throw new SchemaValidationError('Expected scalar comparison value', `${path}.value`);
    }
    if (typeof rawVal === 'number' && !Number.isFinite(rawVal)) {
      throw new SchemaValidationError('Expected finite numeric value', `${path}.value`);
    }
    return {
      scope,
      field,
      op: rawOp as ScalarComparisonOperator,
      value: rawVal,
    };
  }

  throw new SchemaValidationError(`Unsupported condition operator "${rawOp}"`, `${path}.op`);
}

function validateSelectChoice(input: unknown, path: string): SelectChoice {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected SelectChoice object', path);
  }
  assertAllowedKeys(input, ALLOWED_CHOICE_KEYS, path);
  return {
    value: assertString(input['value'], `${path}.value`),
    label: assertString(input['label'], `${path}.label`),
  };
}

function validateDocField(input: unknown, path: string): DocField {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected Field object', path);
  }
  assertAllowedKeys(input, ALLOWED_FIELD_KEYS, path);

  const fieldname = assertString(input['fieldname'], `${path}.fieldname`, true);
  const fieldtype = assertString(input['fieldtype'], `${path}.fieldtype`, true);
  const readOnly = assertBoolean(input['read_only'], `${path}.read_only`);
  const component = assertNullableString(input['component'], `${path}.component`);
  const sensitivity = assertSensitivity(input['sensitivity'], `${path}.sensitivity`);

  let permlevel: number | null | undefined;
  if (input['permlevel'] !== undefined) {
    if (input['permlevel'] === null) {
      permlevel = null;
    } else if (typeof input['permlevel'] === 'number' && Number.isInteger(input['permlevel'])) {
      permlevel = input['permlevel'];
    } else {
      throw new SchemaValidationError('Expected integer or null', `${path}.permlevel`);
    }
  }

  let length: number | null | undefined;
  if (input['length'] !== undefined) {
    if (input['length'] === null) {
      length = null;
    } else if (
      typeof input['length'] === 'number' &&
      Number.isInteger(input['length']) &&
      input['length'] >= 0
    ) {
      length = input['length'];
    } else {
      throw new SchemaValidationError('Expected non-negative integer or null', `${path}.length`);
    }
  }

  let unsupportedConditions: UnsupportedConditionKind[] | undefined;
  if (input['unsupported_conditions'] !== undefined) {
    if (!Array.isArray(input['unsupported_conditions'])) {
      throw new SchemaValidationError('Expected array', `${path}.unsupported_conditions`);
    }
    const seen = new Set<UnsupportedConditionKind>();
    unsupportedConditions = [];
    for (let i = 0; i < input['unsupported_conditions'].length; i += 1) {
      const item = input['unsupported_conditions'][i];
      if (
        typeof item !== 'string' ||
        !UNSUPPORTED_CONDITIONS.has(item as UnsupportedConditionKind)
      ) {
        throw new SchemaValidationError(
          'Invalid unsupported_conditions entry',
          `${path}.unsupported_conditions[${i}]`,
        );
      }
      const typed = item as UnsupportedConditionKind;
      if (seen.has(typed)) {
        throw new SchemaValidationError(
          'Duplicate unsupported_conditions entry',
          `${path}.unsupported_conditions[${i}]`,
        );
      }
      seen.add(typed);
      unsupportedConditions.push(typed);
    }
  }

  let choices: SelectChoice[] | undefined;
  if (input['choices'] !== undefined) {
    if (!Array.isArray(input['choices'])) {
      throw new SchemaValidationError('Expected choices array', `${path}.choices`);
    }
    choices = input['choices'].map((item, index) =>
      validateSelectChoice(item, `${path}.choices[${index}]`),
    );
  }

  return {
    fieldname,
    link_filters: parseLinkFilters(input['link_filters'], `${path}.link_filters`),
    fieldtype,
    read_only: readOnly,
    component,
    sensitivity,
    label: assertOptionalNullableString(input['label'], `${path}.label`),
    description: assertOptionalNullableString(input['description'], `${path}.description`),
    options: assertOptionalNullableString(input['options'], `${path}.options`),
    default: assertOptionalNullableString(input['default'], `${path}.default`),
    reqd: assertOptionalBoolean(input['reqd'], `${path}.reqd`),
    hidden: assertOptionalBoolean(input['hidden'], `${path}.hidden`),
    permlevel,
    depends_on:
      input['depends_on'] !== undefined
        ? validateCondition(input['depends_on'], `${path}.depends_on`)
        : undefined,
    mandatory_depends_on:
      input['mandatory_depends_on'] !== undefined
        ? validateCondition(input['mandatory_depends_on'], `${path}.mandatory_depends_on`)
        : undefined,
    read_only_depends_on:
      input['read_only_depends_on'] !== undefined
        ? validateCondition(input['read_only_depends_on'], `${path}.read_only_depends_on`)
        : undefined,
    fetch_from: assertOptionalNullableString(input['fetch_from'], `${path}.fetch_from`),
    fetch_if_empty: assertOptionalBoolean(input['fetch_if_empty'], `${path}.fetch_if_empty`),
    set_only_once: assertOptionalBoolean(input['set_only_once'], `${path}.set_only_once`),
    unique: assertOptionalBoolean(input['unique'], `${path}.unique`),
    in_list_view: assertOptionalBoolean(input['in_list_view'], `${path}.in_list_view`),
    in_standard_filter: assertOptionalBoolean(
      input['in_standard_filter'],
      `${path}.in_standard_filter`,
    ),
    precision: assertOptionalNullableString(input['precision'], `${path}.precision`),
    length,
    non_negative: assertOptionalBoolean(input['non_negative'], `${path}.non_negative`),
    collapsible: assertOptionalBoolean(input['collapsible'], `${path}.collapsible`),
    collapsible_depends_on:
      input['collapsible_depends_on'] !== undefined
        ? validateCondition(input['collapsible_depends_on'], `${path}.collapsible_depends_on`)
        : undefined,
    unsupported_conditions: unsupportedConditions,
    choices,
  };
}

export function validateDocTypeSchema(input: unknown, path = '$.schema'): DocTypeSchema {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected DocType schema object', path);
  }
  assertAllowedKeys(input, ALLOWED_DOCTYPE_KEYS, path);

  if (!Array.isArray(input['fields'])) {
    throw new SchemaValidationError('Expected fields array', `${path}.fields`);
  }

  return {
    name: assertString(input['name'], `${path}.name`, true),
    module: assertNullableString(input['module'], `${path}.module`),
    fields: input['fields'].map((field, index) =>
      validateDocField(field, `${path}.fields[${index}]`),
    ),
    title_field: assertNullableString(input['title_field'], `${path}.title_field`),
    search_fields: assertString(input['search_fields'], `${path}.search_fields`),
    sort_field: assertNullableString(input['sort_field'], `${path}.sort_field`),
    sensitivity: assertSensitivity(input['sensitivity'], `${path}.sensitivity`),
    ...(input['support_mask_fields'] === undefined || input['support_mask_fields'] === null
      ? {}
      : {
          support_mask_fields: assertStringList(
            input['support_mask_fields'],
            `${path}.support_mask_fields`,
          ),
        }),
    ...(input['is_submittable'] === undefined
      ? {}
      : {
          is_submittable: assertBoolean(input['is_submittable'], `${path}.is_submittable`),
        }),
  };
}

/** A list of field names. Used by `support_mask_fields` (CW-P41). */
function assertStringList(value: unknown, path: string): readonly string[] {
  if (!Array.isArray(value)) throw new SchemaValidationError('Expected string array', path);
  return value.map((item, index) => assertString(item, `${path}[${index}]`, true));
}

export function validateDocTypeMeta(input: unknown): DocTypeMeta {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected Meta object or API message envelope', '$');
  }

  let metaSource: Record<string, unknown> = input;
  let basePath = '$';
  if ('message' in input) {
    if (Object.keys(input).length !== 1) {
      throw new SchemaValidationError('Unexpected properties alongside message envelope', '$');
    }
    if (!isPlainObject(input['message'])) {
      throw new SchemaValidationError('Expected Meta object inside message', '$.message');
    }
    metaSource = input['message'];
    basePath = '$.message';
  }

  assertAllowedKeys(metaSource, ALLOWED_META_KEYS, basePath);

  const schema = validateDocTypeSchema(metaSource['schema'], `${basePath}.schema`);
  const metaHash = assertString(metaSource['meta_hash'], `${basePath}.meta_hash`, true);
  const permVersion = assertString(metaSource['perm_version'], `${basePath}.perm_version`, true);

  if (!isPlainObject(metaSource['child_tables'])) {
    throw new SchemaValidationError('Expected child_tables map', `${basePath}.child_tables`);
  }
  const childTables: Record<string, DocTypeSchema> = {};
  for (const [childName, childDef] of Object.entries(metaSource['child_tables'])) {
    childTables[childName] = validateDocTypeSchema(
      childDef,
      `${basePath}.child_tables.${childName}`,
    );
  }

  const catalogVersion = metaSource['catalog_version'];
  if (
    typeof catalogVersion !== 'number' ||
    !Number.isInteger(catalogVersion) ||
    catalogVersion < 1
  ) {
    throw new SchemaValidationError(
      'Expected integer catalog_version >= 1',
      `${basePath}.catalog_version`,
    );
  }

  const mobileCacheAllowed = assertBoolean(
    metaSource['mobile_cache_allowed'],
    `${basePath}.mobile_cache_allowed`,
  );

  let truncated: true | undefined;
  if ('truncated' in metaSource && metaSource['truncated'] !== undefined) {
    if (metaSource['truncated'] !== true) {
      throw new SchemaValidationError(
        'truncated must be true when present',
        `${basePath}.truncated`,
      );
    }
    if (
      schema.fields.length > 0 ||
      Object.keys(childTables).length > 0 ||
      mobileCacheAllowed ||
      schema.title_field !== null ||
      schema.search_fields !== '' ||
      schema.sort_field !== null
    ) {
      throw new SchemaValidationError(
        'Truncated Meta violated empty-projection contract',
        `${basePath}.truncated`,
      );
    }
    truncated = true;
  }

  return {
    schema,
    meta_hash: metaHash,
    perm_version: permVersion,
    child_tables: childTables,
    catalog_version: catalogVersion,
    mobile_cache_allowed: mobileCacheAllowed,
    truncated,
  };
}

export function validateRecordDocument(input: unknown, path = '$.data'): RecordDocument {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected record document object', path);
  }
  const name = assertString(input['name'], `${path}.name`, true);
  if (input['modified'] !== undefined && typeof input['modified'] !== 'string') {
    throw new SchemaValidationError('Expected string modified version', `${path}.modified`);
  }
  if (
    input['docstatus'] !== undefined &&
    input['docstatus'] !== 0 &&
    input['docstatus'] !== 1 &&
    input['docstatus'] !== 2
  ) {
    throw new SchemaValidationError('Expected docstatus 0, 1, or 2', `${path}.docstatus`);
  }

  // Copy own keys without altering null vs "" vs omitted properties (SZ-9).
  const result: RecordDocument = { name };
  for (const [key, val] of Object.entries(input)) {
    result[key] = val;
  }
  return result;
}

const STANDARD_RECORD_STRING_KEYS = new Set([
  'doctype',
  'owner',
  'creation',
  'modified',
  'modified_by',
  'amended_from',
]);

const STANDARD_CHILD_STRING_KEYS = new Set([
  'name',
  'doctype',
  'owner',
  'creation',
  'modified',
  'modified_by',
  'parent',
  'parentfield',
  'parenttype',
]);

const KNOWN_STRING_FIELDTYPES = new Set([
  'Data',
  'Select',
  'Autocomplete',
  'Link',
  'Dynamic Link',
  'Date',
  'Datetime',
  'Time',
  'Text',
  'Small Text',
  'Long Text',
  'Text Editor',
  'Markdown',
  'Markdown Editor',
  'Code',
  'Attach',
  'Attach Image',
  'Signature',
  'Color',
  'Barcode',
  'Password',
  'Phone',
  'Geolocation',
]);

const KNOWN_NUMERIC_FIELDTYPES = new Set(['Float', 'Currency', 'Percent', 'Rating', 'Duration']);

const KNOWN_PRIMITIVE_ONLY_FIELDTYPES = new Set([
  'Read Only',
  'Tab Break',
  'Section Break',
  'Column Break',
  'HTML',
  'Button',
  'Heading',
]);

function validateFieldValueAgainstSchema(
  val: unknown,
  field: DocField,
  meta: DocTypeMeta,
  path: string,
): unknown {
  if (val === null || val === undefined) {
    return val;
  }

  const { fieldtype } = field;

  if (fieldtype === 'Int') {
    const validNumber = typeof val === 'number' && Number.isInteger(val);
    const validNumericString =
      typeof val === 'string' &&
      (val === '' || (/^[+-]?\d+$/.test(val.trim()) && Number.isSafeInteger(Number(val.trim()))));
    if (!validNumber && !validNumericString) {
      throw new SchemaValidationError(`Expected integer value for Int field`, path);
    }
    return val;
  }

  if (KNOWN_NUMERIC_FIELDTYPES.has(fieldtype)) {
    const validNumber = typeof val === 'number' && Number.isFinite(val);
    const validNumericString =
      typeof val === 'string' &&
      (val === '' || (val.trim().length > 0 && Number.isFinite(Number(val.trim()))));
    if (!validNumber && !validNumericString) {
      throw new SchemaValidationError(`Expected numeric value for ${fieldtype} field`, path);
    }
    return val;
  }

  if (fieldtype === 'Check') {
    if (val !== 0 && val !== 1 && val !== true && val !== false) {
      throw new SchemaValidationError('Expected 0, 1, or boolean for Check field', path);
    }
    return val;
  }

  if (fieldtype === 'Table' || fieldtype === 'Table MultiSelect') {
    if (!Array.isArray(val)) {
      throw new SchemaValidationError(`Expected array for ${fieldtype} field`, path);
    }
    const childSchema = field.options ? meta.child_tables[field.options] : undefined;
    const childFieldMap = new Map<string, DocField>();
    if (childSchema) {
      for (const cf of childSchema.fields) {
        childFieldMap.set(cf.fieldname, cf);
      }
    }

    return val.map((item: unknown, rowIndex: number) => {
      const rowPath = `${path}[${rowIndex}]`;
      if (!isPlainObject(item)) {
        throw new SchemaValidationError('Expected plain object in child table row', rowPath);
      }
      const cleanRow: Record<string, unknown> = {};
      for (const [rKey, rVal] of Object.entries(item)) {
        if (rVal === undefined) {
          continue;
        }
        if (STANDARD_CHILD_STRING_KEYS.has(rKey)) {
          if (rVal !== null && typeof rVal !== 'string') {
            throw new SchemaValidationError(`Expected string for ${rKey}`, `${rowPath}.${rKey}`);
          }
          cleanRow[rKey] = rVal;
          continue;
        }
        if (rKey === 'docstatus') {
          if (rVal !== null && rVal !== 0 && rVal !== 1 && rVal !== 2) {
            throw new SchemaValidationError(
              'Expected docstatus 0, 1, or 2',
              `${rowPath}.docstatus`,
            );
          }
          cleanRow[rKey] = rVal;
          continue;
        }
        if (rKey === 'idx') {
          if (rVal !== null && (typeof rVal !== 'number' || !Number.isInteger(rVal))) {
            throw new SchemaValidationError('Expected integer idx', `${rowPath}.idx`);
          }
          cleanRow[rKey] = rVal;
          continue;
        }
        if (childSchema) {
          const childField = childFieldMap.get(rKey);
          if (childField) {
            cleanRow[rKey] = validateFieldValueAgainstSchema(
              rVal,
              childField,
              meta,
              `${rowPath}.${rKey}`,
            );
          }
          // Undeclared child row keys are dropped (SZ-4).
        } else {
          if (
            rVal !== null &&
            typeof rVal !== 'string' &&
            typeof rVal !== 'number' &&
            typeof rVal !== 'boolean'
          ) {
            throw new SchemaValidationError(
              'Expected primitive value in unschematized child row',
              `${rowPath}.${rKey}`,
            );
          }
          cleanRow[rKey] = rVal;
        }
      }
      return cleanRow;
    });
  }

  if (KNOWN_STRING_FIELDTYPES.has(fieldtype)) {
    if (typeof val !== 'string') {
      throw new SchemaValidationError(`Expected string value for ${fieldtype} field`, path);
    }
    return val;
  }

  if (KNOWN_PRIMITIVE_ONLY_FIELDTYPES.has(fieldtype)) {
    if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') {
      throw new SchemaValidationError(`Expected primitive value for ${fieldtype} field`, path);
    }
    return val;
  }

  // Unknown/future fieldtype: allow safe JSON primitives only; reject nested objects/functions.
  if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') {
    throw new SchemaValidationError(`Expected primitive value for unknown fieldtype`, path);
  }
  return val;
}

/**
 * Validates a `RecordDocument` against its `DocTypeMeta` field definitions (SZ-4, SZ-9, Review 1 Finding 5).
 * - Rejects type-mismatched values with `SchemaValidationError`.
 * - Drops undeclared non-system keys so unapproved fields never reach the form.
 * - Preserves exact distinction between `null`, `""`, and omitted keys.
 */
export function validateRecordAgainstMeta(
  input: RecordDocument,
  meta: DocTypeMeta,
  path = '$.data',
): RecordDocument {
  const baseDoc = validateRecordDocument(input, path);
  const fieldMap = new Map<string, DocField>();
  for (const field of meta.schema.fields) {
    fieldMap.set(field.fieldname, field);
  }

  const sanitized: RecordDocument = { name: baseDoc.name };

  for (const [key, val] of Object.entries(baseDoc)) {
    if (key === 'name' || val === undefined) {
      continue;
    }
    if (STANDARD_RECORD_STRING_KEYS.has(key)) {
      if (val !== null && typeof val !== 'string') {
        throw new SchemaValidationError(`Expected string for ${key}`, `${path}.${key}`);
      }
      sanitized[key] = val;
      continue;
    }
    if (key === 'docstatus') {
      if (val !== 0 && val !== 1 && val !== 2) {
        throw new SchemaValidationError('Expected docstatus 0, 1, or 2', `${path}.docstatus`);
      }
      sanitized.docstatus = val;
      continue;
    }
    if (key === 'idx') {
      if (val !== null && (typeof val !== 'number' || !Number.isInteger(val))) {
        throw new SchemaValidationError('Expected integer idx', `${path}.idx`);
      }
      sanitized[key] = val;
      continue;
    }

    const declaredField = fieldMap.get(key);
    if (!declaredField) {
      // Drop undeclared keys (SZ-4, Review 1 Finding 5).
      continue;
    }

    sanitized[key] = validateFieldValueAgainstSchema(val, declaredField, meta, `${path}.${key}`);
  }

  return sanitized;
}

export function validateRecordEnvelope(input: unknown): RecordDocument {
  if (!isPlainObject(input)) {
    throw new SchemaValidationError('Expected record response envelope', '$');
  }
  if ('data' in input) {
    return validateRecordDocument(input['data'], '$.data');
  }
  if ('message' in input) {
    return validateRecordDocument(input['message'], '$.message');
  }
  throw new SchemaValidationError('Expected "data" or "message" property in record response', '$');
}

export function validateLinkSearchResponse(input: unknown): LinkOption[] {
  if (!isPlainObject(input) || !Array.isArray(input['message'])) {
    throw new SchemaValidationError('Expected search_link message array', '$.message');
  }
  return input['message'].map((item: unknown, index: number) => {
    const itemPath = `$.message[${index}]`;
    if (!isPlainObject(item)) {
      throw new SchemaValidationError('Expected link option object', itemPath);
    }
    const value = assertString(item['value'], `${itemPath}.value`, true);
    const label =
      item['label'] !== undefined && item['label'] !== null
        ? assertString(item['label'], `${itemPath}.label`)
        : undefined;
    const description =
      item['description'] !== undefined && item['description'] !== null
        ? assertString(item['description'], `${itemPath}.description`)
        : undefined;
    return {
      value,
      label,
      description,
    };
  });
}
