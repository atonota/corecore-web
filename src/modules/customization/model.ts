/**
 * Özelleştirme ekranının kuralları (G-97 parça 2, AJA-2492, AJA-2534).
 * Alan ekleme `Custom Field` kaydıyla yapılır. Formu kayıt katmanı türün tanımından çizer.
 * Alanın adı, gizliliği ve kenar menüsü yalnız sunucu uçlarından değişir (AJA-2516 kararı).
 * Bu dosya kayıt katmanının bağdaştırıcısını sarar. Sarmal üç iş yapar:
 * 1. `Custom Field` formundaki belge türünü seçili türe kilitler.
 * 2. Alan adını `custom_` önekiyle gönderir. Sunucu öneksiz adı reddeder.
 * 3. `Property Setter` ve `Workspace` kayıt yoluna giden yazmayı sunucuya göndermeden reddeder.
 * Yetkiyi sunucu yine her istekte denetler. Bu süzgeç yalnız ekranı korur.
 */
import type { DocField, DocTypeMeta, RecordDataAdapter } from '@/views/record';
import { RecordApiError } from '@/views/record';

export const CUSTOMIZATION_PATH = '/administration/customization';
export const CUSTOM_FIELD_DOCTYPE = 'Custom Field';
export const WORKSPACE_DOCTYPE = 'Workspace';
/** Bu iki türe ekran genel kayıt yolundan yazmaz. Yazma sunucu uçlarından geçer. */
const SERVER_ONLY_DOCTYPES: ReadonlySet<string> = new Set(['Property Setter', WORKSPACE_DOCTYPE]);
/**
 * Sayfa bu iki türü okuyabilen kişiye açılır (G-94). Okuma iznini sunucu verir.
 * Sunucu "Tenant Admin" rolüne `Property Setter` okuma izni vermez. Kapı bu yüzden ona bakmaz.
 * Kodda rol adı yoktur.
 */
export const CUSTOMIZATION_DOCTYPES = [CUSTOM_FIELD_DOCTYPE, WORKSPACE_DOCTYPE] as const;
/** Kiracının eklediği alanın adı bu önekle başlar. */
const CUSTOM_PREFIX = 'custom_';

/** Frappe'nin her türe eklediği sütunlar. Örnek: `owner`, `modified`. */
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
 * Sistem alanı değiştirilemez. Sistem alanları şunlardır:
 * - Frappe'nin sistem sütunları. Örnek: `owner`.
 * - Türün kendi zorunlu alanları. Bu alan gizlenirse kayıt kaydedilemez.
 * Kiracının eklediği özel alan zorunlu olsa da değiştirilebilir.
 */
export function isSystemField(
  field: Pick<DocField, 'fieldname'> & { reqd?: boolean | undefined },
  customFieldnames: ReadonlySet<string>,
): boolean {
  if (FRAPPE_SYSTEM_FIELDNAMES.has(field.fieldname)) return true;
  if (customFieldnames.has(field.fieldname)) return false;
  return field.reqd === true;
}

/** Yalnız bu iki özellik değişir: görünen ad ve gizlilik. */
export const EDITABLE_PROPERTIES = { label: 'Data', hidden: 'Check' } as const;
export type EditableProperty = keyof typeof EDITABLE_PROPERTIES;

/** Sunucunun bir alan özelliği kaydı. `locked` kaydı uygulama kurdu. Kayıt değişmez. */
export interface FieldPropertyRecord {
  fieldname: string;
  property: EditableProperty;
  value: string;
  locked: boolean;
}

/** Sunucunun alan kararı (`list_field_properties`). */
export interface FieldPropertyState {
  /** Sunucunun listelediği alanlar. Listede olmayan alan değişmez. */
  fields: ReadonlyMap<string, { system: boolean; hiddenLocked: boolean }>;
  properties: readonly FieldPropertyRecord[];
}

export interface CustomizationScope {
  /** Değiştirilen belge türü. */
  doctype: string;
}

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

/** Alan adı boşsa boş kalır. Adı sunucu kurar. Dolu ad `custom_` önekini alır. */
function customFieldname(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const name = value.trim();
  if (FRAPPE_SYSTEM_FIELDNAMES.has(name)) refuse('Bu ad bir sistem alanına aittir.');
  return name.startsWith(CUSTOM_PREFIX) ? name : `${CUSTOM_PREFIX}${name}`;
}

/** Kayıt katmanının bağdaştırıcısını seçili türe kilitler. */
export function scopedCustomizationAdapter(
  adapter: RecordDataAdapter,
  scope: CustomizationScope,
): RecordDataAdapter {
  return {
    ...adapter,
    getNewRecordContext: undefined,
    async getDocTypeMeta(params) {
      return lockedMeta(await adapter.getDocTypeMeta(params), scope);
    },
    async saveRecord(params) {
      if (SERVER_ONLY_DOCTYPES.has(params.doctype))
        refuse('Bu değişiklik yalnız özelleştirme uçlarından yapılır.');
      if (params.doctype === CUSTOM_FIELD_DOCTYPE && !params.name) {
        const { fieldname: given, ...data } = params.data;
        const fieldname = customFieldname(given);
        return adapter.saveRecord({
          ...params,
          data: { ...data, dt: scope.doctype, ...(fieldname ? { fieldname } : {}) },
        });
      }
      return adapter.saveRecord(params);
    },
  };
}

/** Alan listesinde yerleşim satırları yoktur. Örnek: `Section Break`. */
const LAYOUT_TYPES = new Set(['Section Break', 'Column Break', 'Tab Break', 'Fold']);

export interface FieldRow {
  fieldname: string;
  label: string;
  fieldtype: string;
  hidden: boolean;
  /** Alanın hiçbir özelliği değişmez. */
  system: boolean;
  /** Gizlilik değişmez. Ad değişebilir. */
  hiddenLocked: boolean;
  /** Ad değişmez. */
  labelLocked: boolean;
}

/**
 * Alan satırlarını kurar. Ekran ile sunucu kararından daha sıkı olan geçer.
 * Sunucunun listesinde olmayan alan sistem alanı sayılır.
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
