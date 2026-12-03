/**
 * Özelleştirme sayfasının istemcisi (G-97 parça 2). Kod ilk yüke girmez.
 * Modül istemcisi bu dosyayı yalnız `customization()` çağrısında yükler.
 *
 * Kurallar AJA-2516 ve AJA-2633 kararlarındadır:
 * - Alan eklemek için `Custom Field` kaydı Frappe'nin kayıt yolundan yazılır.
 * - Alanın adı ve gizliliği yalnız sunucu uçlarından değişir. `Property Setter` kayıt yoluna yazılmaz.
 * - Kenar menüsü yalnız sunucu uçlarından değişir. `Workspace` kayıt yoluna yazılmaz.
 *
 * Uçların sözleşmesi arka uç deposundadır: `contracts/platform_core-customization.openapi.yaml`.
 * Bu ön uç kopyasına sözleşme henüz eşitlenmedi. Tipler bu yüzden bu dosyada yazılıdır.
 * Yetkiyi her istekte sunucu denetler. Reddedilen istek `ApiError` olarak döner.
 */
import type { ApiClient, RequestOptions } from '@/api';
import { createDocumentRecordAdapter, type RecordDataAdapter } from '@/views/record';

import {
  CUSTOM_FIELD_DOCTYPE,
  EDITABLE_PROPERTIES,
  type EditableProperty,
  type FieldPropertyRecord,
  type FieldPropertyState,
} from './model';

const METHOD = '/api/method/platform_core.api.customization.';

export interface WorkspaceRow {
  name: string;
  title: string;
  hidden: boolean;
  /** Menüdeki sıra. Site ayarı uygulandıktan sonraki değerdir. */
  sequence: number;
  /** Uygulamanın kurmadığı ortak sayfa. Bu sayfayı yalnız operatör değiştirir. */
  locked: boolean;
}

export interface FieldPropertyChange {
  doctype: string;
  fieldname: string;
  property: EditableProperty;
  /** `label` için yeni ad, `hidden` için gizlilik. */
  value: string | boolean;
}

export interface WorkspaceLayout {
  hidden?: boolean | undefined;
  sequence?: number | undefined;
}

export interface CustomizationClient {
  /** `Custom Field` formu için yeni bağdaştırıcı. Tür tanımı önbelleği her değişiklikten sonra boş başlar. */
  createAdapter: () => RecordDataAdapter;
  listDocTypes: (options: RequestOptions) => Promise<string[]>;
  /** Kiracının bu türe eklediği alanların adları. Uygulamanın kurduğu alan sayılmaz. */
  listCustomFieldnames: (doctype: string, options: RequestOptions) => Promise<Set<string>>;
  /** Sunucunun alan kararı: hangi alan değişir, hangi kayıt kilitlidir. */
  listFieldProperties: (doctype: string, options: RequestOptions) => Promise<FieldPropertyState>;
  setFieldProperty: (change: FieldPropertyChange, options: RequestOptions) => Promise<void>;
  removeFieldProperty: (
    target: Omit<FieldPropertyChange, 'value'>,
    options: RequestOptions,
  ) => Promise<void>;
  listWorkspaces: (options: RequestOptions) => Promise<WorkspaceRow[]>;
  setWorkspaceLayout: (
    workspace: string,
    layout: WorkspaceLayout,
    options: RequestOptions,
  ) => Promise<void>;
  resetWorkspaceLayout: (workspace: string, options: RequestOptions) => Promise<void>;
}

type Api = Pick<ApiClient, 'requestDocument' | 'listDocuments'>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const flag = (value: unknown) => value === 1 || value === true || value === '1';

/** Kilit bilgisini katı okur. Değer eksik ya da tanınmazsa yanıt geçersizdir. */
function lockFlag(value: unknown): boolean {
  if (value === 1 || value === true || value === '1') return true;
  if (value === 0 || value === false || value === '0') return false;
  return invalid();
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);

function invalid(): never {
  throw new Error('invalid_response');
}

async function call(
  api: Api,
  method: 'GET' | 'POST',
  endpoint: string,
  input: Record<string, unknown>,
  options: RequestOptions,
): Promise<unknown> {
  const path = `${METHOD}${endpoint}`;
  const response = await api.requestDocument(
    method === 'GET'
      ? {
          method,
          path,
          query: Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v)])),
          signal: options.signal,
        }
      : { method, path, body: input, signal: options.signal },
  );
  if (!response.ok) throw response.error;
  const body: unknown = response.body;
  return isRecord(body) && 'message' in body ? body.message : undefined;
}

type ListQuery = NonNullable<Parameters<Api['listDocuments']>[1]>;

/** Sunucu bir sayfada en çok 100 kayıt verir. */
const PAGE_SIZE = 100;

/**
 * Listenin bütün sayfalarını okur. Sunucu "devamı yok" diyene kadar sürer.
 * Eksik liste yanlış karar doğurur. Örneğin listede olmayan özel alan sistem alanı sayılır.
 * Sıra `name asc` olur. Sabit sıra olmazsa kayıt iki sayfa arasında kaybolabilir.
 */
async function listAll(
  api: Api,
  doctype: string,
  query: Pick<ListQuery, 'fields' | 'filters'>,
  options: RequestOptions,
): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  for (;;) {
    const page = await api.listDocuments(
      doctype,
      { ...query, orderBy: 'name asc', start: all.length, limit: PAGE_SIZE },
      options,
    );
    all.push(...page.data);
    // Boş sayfa ilerleme sağlamaz. Sunucu yine de "devamı var" derse okuma durur.
    if (!page.hasNextPage || page.data.length === 0) return all;
  }
}

function property(value: unknown): EditableProperty | undefined {
  return typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(EDITABLE_PROPERTIES, value)
    ? (value as EditableProperty)
    : undefined;
}

function editable(name: string): EditableProperty {
  const known = property(name);
  // Başka özellik ekrandan değişmez. İstek sunucuya gitmez.
  if (!known) throw new Error('unsupported_property');
  return known;
}

function fieldState(message: unknown): FieldPropertyState {
  // Kilit bilgisi eksikse yanıt geçersizdir. Yoksa kilitli alan düzenlenebilir görünür.
  if (
    !isRecord(message) ||
    !Array.isArray(message['fields']) ||
    !Array.isArray(message['properties'])
  )
    invalid();
  const fields = new Map(
    rows(message['fields'])
      .filter((row) => text(row['fieldname']))
      .map((row) => [
        text(row['fieldname']),
        { system: lockFlag(row['system']), hiddenLocked: lockFlag(row['hidden_locked']) },
      ]),
  );
  const properties: FieldPropertyRecord[] = rows(message['properties']).flatMap((row) => {
    const name = property(row['property']);
    const fieldname = text(row['fieldname']);
    return name && fieldname
      ? [{ fieldname, property: name, value: text(row['value']), locked: lockFlag(row['locked']) }]
      : [];
  });
  return { fields, properties };
}

function workspaceRow(row: Record<string, unknown>): WorkspaceRow {
  const sequence = Number(row['sequence_id']);
  return {
    name: text(row['name']),
    title: text(row['title']) || text(row['name']),
    hidden: flag(row['hidden']),
    sequence: Number.isFinite(sequence) ? sequence : 0,
    locked: lockFlag(row['locked']),
  };
}

export function createCustomizationClient(api: Api): CustomizationClient {
  return {
    createAdapter: () => createDocumentRecordAdapter({ api }),
    listDocTypes: async (options) => {
      const all = await listAll(
        api,
        'DocType',
        { fields: ['name'], filters: { istable: 0, issingle: 0 } },
        options,
      );
      return all.map((row) => text(row['name'])).filter(Boolean);
    },
    listCustomFieldnames: async (doctype, options) => {
      const all = await listAll(
        api,
        CUSTOM_FIELD_DOCTYPE,
        {
          fields: ['fieldname'],
          // Uygulamanın kurduğu alanda `is_system_generated` 1 olur. O alan sistem alanıdır.
          filters: { dt: doctype, is_system_generated: 0 },
        },
        options,
      );
      return new Set(all.map((row) => text(row['fieldname'])).filter(Boolean));
    },
    listFieldProperties: async (doctype, options) =>
      fieldState(await call(api, 'GET', 'list_field_properties', { doctype }, options)),
    setFieldProperty: async (change, options) => {
      const name = editable(change.property);
      const value = name === 'hidden' ? (flag(change.value) ? 1 : 0) : String(change.value).trim();
      await call(
        api,
        'POST',
        'set_field_property',
        {
          doctype: change.doctype,
          fieldname: change.fieldname,
          property: name,
          property_value: value,
        },
        options,
      );
    },
    removeFieldProperty: async (target, options) => {
      await call(
        api,
        'POST',
        'remove_field_property',
        {
          doctype: target.doctype,
          fieldname: target.fieldname,
          property: editable(target.property),
        },
        options,
      );
    },
    listWorkspaces: async (options) => {
      const message = await call(api, 'GET', 'list_workspaces', {}, options);
      if (!isRecord(message) || !Array.isArray(message['workspaces'])) invalid();
      return rows(message['workspaces'])
        .map(workspaceRow)
        .filter((row) => row.name);
    },
    setWorkspaceLayout: async (workspace, layout, options) => {
      // Sunucu yalnız iki değeri alır: gizlilik ve sıra. Başlık, içerik ve roller gönderilmez.
      await call(
        api,
        'POST',
        'set_workspace_layout',
        {
          workspace,
          ...(layout.hidden === undefined ? {} : { hidden: layout.hidden ? 1 : 0 }),
          ...(layout.sequence === undefined ? {} : { sequence_id: layout.sequence }),
        },
        options,
      );
    },
    resetWorkspaceLayout: async (workspace, options) => {
      await call(api, 'POST', 'reset_workspace_layout', { workspace }, options);
    },
  };
}
