/**
 * Client for the customisation page (G-97 part 2). Excluded from the initial load chunk;
 * the module client loads this file on demand when `customization()` is called.
 *
 * Rules come from decisions AJA-2516 and AJA-2633:
 * - Adding a field writes a `Custom Field` document via Frappe's standard record endpoint.
 * - Field labels and visibility change only via server endpoints; `Property Setter` is never written directly.
 * - The side menu changes only via server endpoints; `Workspace` is never written directly.
 *
 * The endpoint contract lives in the backend repository (`contracts/platform_core-customization.openapi.yaml`)
 * and has not been synced to this frontend copy yet, so the types are declared here.
 * The server checks permission on every request; rejected requests surface as `ApiError`.
 */
import {
  createWorkspaceBlockClient,
  type ApiClient,
  type RequestOptions,
  type WorkspaceBlockClient,
} from '@/api';
import {
  createDocumentRecordAdapter,
  type RecordDataAdapter,
  type RecordLocale,
} from '@/views/record';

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
  /** Effective menu order after applying any site-level override. */
  sequence: number;
  /** Shared workspace not installed by the application; only the operator may change it. */
  locked: boolean;
}

export interface FieldPropertyChange {
  doctype: string;
  fieldname: string;
  property: EditableProperty;
  /** New label text for `label`, or boolean visibility state for `hidden`. */
  value: string | boolean;
}

export interface WorkspaceLayout {
  hidden?: boolean | undefined;
  sequence?: number | undefined;
}

export interface CustomizationClient {
  /** Fresh record adapter so DocType metadata reads start with an empty cache after changes. */
  createAdapter: (locale?: RecordLocale) => RecordDataAdapter;
  listDocTypes: (options: RequestOptions) => Promise<string[]>;
  /** Names of custom fields added by the tenant to this DocType (excludes app-generated fields). */
  listCustomFieldnames: (doctype: string, options: RequestOptions) => Promise<Set<string>>;
  /** Server field decisions: which fields are editable and which property overrides are locked. */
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
  /** Block order of a Workspace through Frappe's own editor API (CW-P185). */
  blocks?: WorkspaceBlockClient | undefined;
}

type Api = Pick<ApiClient, 'requestDocument' | 'listDocuments'>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const flag = (value: unknown) => value === 1 || value === true || value === '1';

/** Strictly parses a lock flag; missing or unrecognised values invalidate the response. */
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

/** Maximum number of rows returned per page by the server. */
const PAGE_SIZE = 100;

/**
 * Fetches every page of a list until the server reports no further pages.
 * A truncated list would misclassify fields (for example treating a tenant custom field as a system field).
 * Uses `name asc` ordering so records cannot be skipped or duplicated across page boundaries.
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
    // Stop on an empty page even if `hasNextPage` is still true to avoid an infinite loop.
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
  // Reject unsupported properties on the client without sending a request.
  if (!known) throw new Error('unsupported_property');
  return known;
}

function fieldState(message: unknown): FieldPropertyState {
  // Reject responses missing lock metadata so locked fields can never appear editable.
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
    createAdapter: (locale) => createDocumentRecordAdapter({ api, locale }),
    blocks: createWorkspaceBlockClient(api),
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
          // App-installed fields carry `is_system_generated: 1` and count as system fields.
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
      // Send only visibility and sequence; title, content and roles are never sent from the client.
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
