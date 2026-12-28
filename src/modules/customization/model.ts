/**
 * Rules for the customisation screen (G-97 part 2, AJA-2492, AJA-2534).
 * Adding a field writes a `Custom Field` document; the record layer draws the form from the schema.
 * Field labels, field visibility and the side menu change only through server endpoints (AJA-2516).
 * This file wraps the record layer adapter to enforce three rules on screen:
 * 1. Lock the target document type on the `Custom Field` form to the selected type.
 * 2. Send custom field names with the `custom_` prefix; the server rejects unprefixed names.
 * 3. Reject generic record writes to `Property Setter` and `Workspace` before they leave the client.
 * The server still checks permission on every request; this filter only protects the screen.
 */
import { foldCode } from '@/app/locale/code';
import type { DocField, DocTypeMeta, RecordDataAdapter, RecordLocale } from '@/views/record';
import { RecordApiError } from '@/views/record';

export const CUSTOMIZATION_PATH = '/administration/customization';
export const CUSTOM_FIELD_DOCTYPE = 'Custom Field';
export const WORKSPACE_DOCTYPE = 'Workspace';
/** The screen never writes to these two types via generic record endpoints. */
const SERVER_ONLY_DOCTYPES: ReadonlySet<string> = new Set(['Property Setter', WORKSPACE_DOCTYPE]);
/**
 * The page opens for accounts that can read both types (G-94). The server grants read permission.
 * The server does not grant `Property Setter` read access to `Tenant Admin`, so the gate omits it.
 * Role names are never hardcoded in the client.
 */
export const CUSTOMIZATION_DOCTYPES = [CUSTOM_FIELD_DOCTYPE, WORKSPACE_DOCTYPE] as const;
/** Prefix required on every field added by a tenant. */
const CUSTOM_PREFIX = 'custom_';

/** Columns that Frappe adds to every document type, such as `owner` and `modified`. */
const FRAPPE_SYSTEM_FIELDNAMES: ReadonlySet<string> = new Set([
  'name',
  'owner',
  'creation',
  'modified',
  'modified_by',
  'docstatus',
  'idx',
  'parent',
  'parentfield',
  'parenttype',
  'amended_from',
  'naming_series',
  'doctype',
]);

/**
 * A system field cannot be modified. System fields are:
 * - Frappe's built-in columns (for example `owner`).
 * - Required standard fields of the document type, since hiding them would block saving records.
 * Required custom fields added by the tenant remain editable.
 */
export function isSystemField(
  field: Pick<DocField, 'fieldname'> & { reqd?: boolean | undefined },
  customFieldnames: ReadonlySet<string>,
): boolean {
  if (FRAPPE_SYSTEM_FIELDNAMES.has(field.fieldname)) return true;
  if (customFieldnames.has(field.fieldname)) return false;
  return field.reqd === true;
}

/** Only these two properties are editable: display label and visibility. */
export const EDITABLE_PROPERTIES = { label: 'Data', hidden: 'Check' } as const;
export type EditableProperty = keyof typeof EDITABLE_PROPERTIES;

/** A field property entry from the server. Application-defined `locked` entries cannot change. */
export interface FieldPropertyRecord {
  fieldname: string;
  property: EditableProperty;
  value: string;
  locked: boolean;
}

/** Field customisation state returned by `list_field_properties`. */
export interface FieldPropertyState {
  /** Fields listed by the server. Any field omitted from this map is treated as non-editable. */
  fields: ReadonlyMap<string, { system: boolean; hiddenLocked: boolean }>;
  properties: readonly FieldPropertyRecord[];
}

export interface CustomizationScope {
  /** Document type being customised. */
  doctype: string;
  /** Display language for adapter validation messages. Defaults to `'tr'`. */
  locale?: RecordLocale | undefined;
}

const VALIDATION_MESSAGES: Record<
  RecordLocale,
  { systemFieldname: string; serverOnlyDoctype: string }
> = {
  tr: {
    systemFieldname: 'Bu ad bir sistem alanına aittir.',
    serverOnlyDoctype: 'Bu değişiklik yalnız özelleştirme uçlarından yapılır.',
  },
  en: {
    systemFieldname: 'This name belongs to a system field.',
    serverOnlyDoctype: 'This change is only allowed through the customisation endpoints.',
  },
};

function refuse(message: string): never {
  throw new RecordApiError({ code: 'validation', message });
}

function lockedMeta(meta: DocTypeMeta, scope: CustomizationScope): DocTypeMeta {
  if (meta.schema.name !== CUSTOM_FIELD_DOCTYPE) return meta;
  const fields = meta.schema.fields.map((field): DocField =>
    field.fieldname === 'dt'
      ? { ...field, default: scope.doctype, read_only: true, reqd: false, hidden: false }
      : field,
  );
  return { ...meta, schema: { ...meta.schema, fields } };
}

/** Leaves an empty name unset so the server derives it; prefixes a provided name with `custom_`. */
function customFieldname(value: unknown, locale: RecordLocale): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const name = value.trim();
  const bare = name.startsWith(CUSTOM_PREFIX) ? name.slice(CUSTOM_PREFIX.length).trim() : name;
  if (!bare) return undefined;
  if (FRAPPE_SYSTEM_FIELDNAMES.has(foldCode(name)))
    refuse(VALIDATION_MESSAGES[locale].systemFieldname);
  return `${CUSTOM_PREFIX}${bare}`;
}

/** Locks the record layer adapter to the selected document type. */
export function scopedCustomizationAdapter(
  adapter: RecordDataAdapter,
  scope: CustomizationScope,
): RecordDataAdapter {
  const locale: RecordLocale = scope.locale ?? 'tr';
  return {
    ...adapter,
    getNewRecordContext: undefined,
    async getDocTypeMeta(params) {
      return lockedMeta(await adapter.getDocTypeMeta(params), scope);
    },
    async saveRecord(params) {
      if (SERVER_ONLY_DOCTYPES.has(params.doctype))
        refuse(VALIDATION_MESSAGES[locale].serverOnlyDoctype);
      if (params.doctype === CUSTOM_FIELD_DOCTYPE) {
        const { fieldname: given, ...data } = params.data;
        const fieldname = customFieldname(given, locale);
        return adapter.saveRecord({
          ...params,
          data: { ...data, dt: scope.doctype, ...(fieldname ? { fieldname } : {}) },
        });
      }
      return adapter.saveRecord(params);
    },
  };
}

/** Layout break rows are excluded from the editable field list (for example `Section Break`). */
const LAYOUT_TYPES = new Set(['Section Break', 'Column Break', 'Tab Break', 'Fold']);

export interface FieldRow {
  fieldname: string;
  label: string;
  fieldtype: string;
  hidden: boolean;
  /** None of the field's properties can change. */
  system: boolean;
  /** Visibility is locked, though the label may still change. */
  hiddenLocked: boolean;
  /** Label is locked. */
  labelLocked: boolean;
}

/**
 * Builds the field rows, applying whichever decision is stricter between client and server.
 * Any field absent from the server's list is treated as a system field.
 */
export function fieldRows(
  meta: DocTypeMeta,
  customFieldnames: ReadonlySet<string>,
  state: FieldPropertyState,
): FieldRow[] {
  const locked = (fieldname: string, property: EditableProperty) =>
    state.properties.some(
      (record) => record.fieldname === fieldname && record.property === property && record.locked,
    );
  return meta.schema.fields
    .filter((field) => !LAYOUT_TYPES.has(field.fieldtype))
    .map((field) => {
      const server = state.fields.get(field.fieldname);
      const system = !server || server.system || isSystemField(field, customFieldnames);
      return {
        fieldname: field.fieldname,
        label: field.label?.trim() || field.fieldname,
        fieldtype: field.fieldtype,
        hidden: field.hidden === true,
        system,
        hiddenLocked: system || server.hiddenLocked || locked(field.fieldname, 'hidden'),
        labelLocked: system || locked(field.fieldname, 'label'),
      };
    });
}
