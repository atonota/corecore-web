// G-97 part 2 (AJA-2492, AJA-2534) mock endpoints for the customisation page.
// `Custom Field` is written via Frappe's standard record endpoint.
// Field labels, visibility and the side menu go through server endpoints: `platform_core.api.customization.*`.
// The contract lives in the backend repository: `contracts/platform_core-customization.openapi.yaml`.
// Generic record writes to `Property Setter` and `Workspace` return HTTP 403, matching the real server.
// DocType schemas follow the `platform_core.api.meta.get_doctype` shape; state resets on each page load.
import { delay, http, HttpResponse, type JsonBodyType } from 'msw';

import type { components as ShellComponents } from '@/api/generated/platform_core-shell';

import { sampleDocTypeMeta } from './fixtures';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
interface Helpers {
  guard: Guard;
  message: (body: JsonBodyType) => Response;
  apiError: (status: number, excType: string) => Response;
  listRows: <T extends Record<string, unknown>>(rows: T[], url: URL) => Response | undefined;
  /** DocType names for which the metadata endpoint returns HTTP 200; modified by role scenarios. */
  readable: () => ReadonlySet<string>;
}

type Meta = ShellComponents['schemas']['Meta'];
type Row = Record<string, unknown> & { name: string; modified: string };

const TARGET = sampleDocTypeMeta.schema.name;
const field = (
  fieldname: string,
  fieldtype: string,
  label: string,
  component: string,
  extra: Record<string, unknown> = {},
) => ({
  fieldname,
  fieldtype,
  label,
  read_only: false,
  component,
  sensitivity: 'standard',
  ...extra,
});

function meta(name: string, fields: ReturnType<typeof field>[]): Meta {
  return {
    ...sampleDocTypeMeta,
    schema: {
      name,
      module: 'Custom',
      sensitivity: 'standard',
      title_field: null,
      search_fields: '',
      sort_field: null,
      fields,
    },
  } as Meta;
}

const FIELD_TYPES = ['Data', 'Int', 'Check', 'Date', 'Small Text'];

const METAS: Record<string, Meta> = {
  'Custom Field': meta('Custom Field', [
    field('dt', 'Link', 'Belge türü', 'link-select', { options: 'DocType', reqd: true }),
    field('label', 'Data', 'Etiket', 'input', { reqd: true }),
    field('fieldtype', 'Select', 'Alan türü', 'select', {
      reqd: true,
      default: 'Data',
      options: FIELD_TYPES.join('\n'),
      choices: FIELD_TYPES.map((value) => ({ value, label: value })),
    }),
  ]),
};

/** Frappe's built-in system columns; the server rejects property changes targeting them. */
const FRAPPE_COLUMNS = new Set([
  'name',
  'owner',
  'creation',
  'modified',
  'modified_by',
  'docstatus',
]);
const CUSTOM_PREFIX = 'custom_';
const METHOD = '*/api/method/platform_core.api.customization.';

const scrub = (label: string) =>
  label
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

let counter = 0;
const version = () => {
  counter += 1;
  return `2026-11-28 10:00:00.${String(counter).padStart(6, '0')}`;
};

interface WorkspaceRow {
  name: string;
  title: string;
  module: string;
  hidden: 0 | 1;
  sequence_id: number;
  locked: 0 | 1;
}

/** Default application workspace values restored on reset. */
const APPLICATION_WORKSPACES: readonly WorkspaceRow[] = [
  { name: 'Ana Sayfa', title: 'Ana sayfa', module: 'Core', hidden: 0, sequence_id: 1, locked: 0 },
  { name: 'HR', title: 'İnsan kaynakları', module: 'HR', hidden: 0, sequence_id: 2, locked: 0 },
  // Shared workspace created on the site by the operator; non-standard and locked.
  {
    name: 'Depo Raporlari',
    title: 'Depo raporları',
    module: 'Stock',
    hidden: 0,
    sequence_id: 30,
    locked: 1,
  },
];

const initialWorkspaces = () =>
  new Map(APPLICATION_WORKSPACES.map((row) => [row.name, { ...row }]));

/** CW-P185: editor.js content of each Workspace; `save_page` replaces it. */
const initialBlocks = () =>
  JSON.stringify([
    { id: 'b1', type: 'header', data: { text: 'Özet' } },
    { id: 'b2', type: 'chart', data: { chart_name: 'satis-egilimi', col: 12 } },
  ]);
/** Ready blocks readable in mock mode. `Custom HTML Block` is forbidden, so none of them is offered. */
const READY_ROWS: Record<string, Row[]> = {
  'Dashboard Chart': [{ name: 'satis-egilimi', chart_name: 'Satış eğilimi', modified: '' }],
  'Number Card': [{ name: 'acik-siparisler', label: 'Açık siparişler', modified: '' }],
};

const state = {
  blocks: new Map<string, string>(),
  customFields: new Map<string, Row>(),
  /** Field property overrides keyed by `<fieldname>-<property>`. */
  properties: new Map<string, string>(),
  workspaces: initialWorkspaces(),
  /** When developer mode is on, workspace layout writes return HTTP 403. */
  developerMode: false,
  /** Delays rename and workspace writes in the slow-save scenario. */
  slowWrites: false,
  /** True after the page asked for the workspaces, so the shell's permission check has passed. */
  pageOpened: false,
  /** Holds field property writes until the test calls the release endpoint. */
  holdFieldWrites: false,
};

/** Callbacks that release held field writes. */
let releaseFieldWrites: (() => void)[] = [];

/** Second DocType shown in the list during the slow-save scenario. */
export const SECOND_DOCTYPE = 'İkinci Kayıt';

/** Workspace whose save resolves late and fails during the slow-save scenario. */
const SLOW_FAILING_WORKSPACE = 'Ana Sayfa';

/** Artificial delay (ms) used by the slow-save scenario. */
const SLOW_WRITE_MS = 3000;

/** Mutable state hooks exposed to mock scenarios (`./scenarios.ts`). */
export const customizationMockState = {
  setDeveloperMode(value: boolean) {
    state.developerMode = value;
  },
  setSlowWrites(value: boolean) {
    state.slowWrites = value;
  },
  setHoldFieldWrites(value: boolean) {
    state.holdFieldWrites = value;
  },
};

export function resetCustomizationState() {
  state.blocks.clear();
  state.customFields.clear();
  state.properties.clear();
  state.workspaces = initialWorkspaces();
  state.developerMode = false;
  state.slowWrites = false;
  state.pageOpened = false;
  state.holdFieldWrites = false;
  releaseFieldWrites = [];
}

/** Fields of the target DocType: sample fields followed by tenant-added custom fields. */
function targetFields() {
  return [
    ...sampleDocTypeMeta.schema.fields,
    ...[...state.customFields.values()].map((row) =>
      field(String(row['fieldname']), String(row['fieldtype']), String(row['label']), 'input'),
    ),
  ];
}

/** Applies custom fields and property overrides to the target DocType schema. */
function customizedTarget(): Meta {
  const fields = targetFields().map((item) => {
    const label = state.properties.get(`${item.fieldname}-label`);
    const hidden = state.properties.get(`${item.fieldname}-hidden`);
    return {
      ...item,
      ...(label !== undefined ? { label } : {}),
      ...(hidden !== undefined ? { hidden: hidden === '1' } : {}),
    };
  });
  return { ...sampleDocTypeMeta, schema: { ...sampleDocTypeMeta.schema, fields } } as Meta;
}

/** Required standard fields and built-in Frappe columns count as system fields. */
function isSystem(item: { fieldname: string; reqd?: boolean }) {
  if (FRAPPE_COLUMNS.has(item.fieldname)) return true;
  if (item.fieldname.startsWith(CUSTOM_PREFIX)) return false;
  return item.reqd === true;
}

const data = (row: Row) => HttpResponse.json({ data: row as JsonBodyType });

async function body(request: Request): Promise<Record<string, unknown> | null> {
  const value: unknown = await request.json().catch(() => null);
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/**
 * Adds a second DocType to the list during the slow-save scenario.
 * Registered before data-transfer handlers; passes through in all other scenarios
 * so the data-transfer handler returns only the sample DocType.
 */
export function customizationScenarioHandlers({
  guard,
  listRows,
  apiError,
}: Pick<Helpers, 'guard' | 'listRows' | 'apiError'>) {
  return [
    http.get('*/api/v2/document/DocType', ({ request }) => {
      if (!state.slowWrites) return undefined;
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const rows = [
        { name: TARGET, istable: 0, issingle: 0 },
        { name: SECOND_DOCTYPE, istable: 0, issingle: 0 },
      ];
      return listRows(rows, new URL(request.url)) ?? apiError(417, 'ValidationError');
    }),
  ];
}

export function customizationHandlers({ guard, message, apiError, listRows, readable }: Helpers) {
  /** Only administrators may call these endpoints, identified in mock mode by `Custom Field` read access. */
  const manager = (request: Request, write: boolean) =>
    guard(request, { write }) ??
    (readable().has('Custom Field') ? undefined : apiError(403, 'PermissionError'));

  return [
    http.get('*/api/method/platform_core.api.meta.get_doctype', async ({ request }) => {
      const doctype = new URL(request.url).searchParams.get('doctype') ?? '';
      const fixed = METAS[doctype];
      // Delay the `Custom Field` schema of the add-field form in the slow-save scenario.
      // The shell reads the same schema for its permission check. A delay there only opens the page late.
      if (state.slowWrites && state.pageOpened && doctype === 'Custom Field')
        await delay(SLOW_WRITE_MS);
      const changed =
        doctype === TARGET && (state.customFields.size > 0 || state.properties.size > 0);
      if (!fixed && !changed) return undefined;
      if (fixed && !readable().has(doctype))
        return guard(request, { write: false }) ?? apiError(403, 'PermissionError');
      return guard(request, { write: false }) ?? message(fixed ?? customizedTarget());
    }),
    http.get('*/api/v2/document/Custom%20Field', ({ request }) => {
      const denied = manager(request, false);
      if (denied) return denied;
      const rows = [...state.customFields.values()];
      return listRows(rows, new URL(request.url)) ?? apiError(417, 'ValidationError');
    }),
    http.post('*/api/resource/Custom%20Field', async ({ request }) => {
      const denied = manager(request, true);
      if (denied) return denied;
      // Delay adding a field longer than workspace saves in the slow-save scenario.
      if (state.slowWrites) await delay(SLOW_WRITE_MS * 2);
      const values = await body(request);
      const label = typeof values?.['label'] === 'string' ? values['label'].trim() : '';
      if (!values || !label || values['dt'] !== TARGET) return apiError(417, 'ValidationError');
      const given = typeof values['fieldname'] === 'string' ? values['fieldname'] : '';
      // Reject unprefixed fieldnames; derive a prefixed fieldname when omitted.
      if (given && !given.startsWith(CUSTOM_PREFIX)) return apiError(403, 'PermissionError');
      const fieldname = given || `${CUSTOM_PREFIX}${scrub(label)}`;
      const name = `${TARGET}-${fieldname}`;
      if (state.customFields.has(name)) return apiError(409, 'DuplicateEntryError');
      const row: Row = {
        name,
        dt: TARGET,
        label,
        fieldname,
        fieldtype: typeof values['fieldtype'] === 'string' ? values['fieldtype'] : 'Data',
        is_system_generated: 0,
        modified: version(),
      };
      state.customFields.set(name, row);
      return data(row);
    }),
    // Generic record writes to `Property Setter` and `Workspace` are forbidden (AJA-2516, AJA-2633).
    http.all('*/api/resource/Property%20Setter*', () => apiError(403, 'PermissionError')),
    http.all('*/api/v2/document/Property%20Setter*', () => apiError(403, 'PermissionError')),
    http.post('*/api/resource/Workspace*', () => apiError(403, 'PermissionError')),
    http.put('*/api/resource/Workspace*', () => apiError(403, 'PermissionError')),
    http.delete('*/api/resource/Workspace*', () => apiError(403, 'PermissionError')),

    http.get(`${METHOD}list_field_properties`, ({ request }) => {
      const denied = manager(request, false);
      if (denied) return denied;
      const doctype = new URL(request.url).searchParams.get('doctype');
      if (doctype !== TARGET) return apiError(404, 'DoesNotExistError');
      const fields = targetFields().map((item) => {
        const system = isSystem(item);
        return {
          fieldname: item.fieldname,
          label: item.label,
          fieldtype: item.fieldtype,
          system,
          hidden_locked: system,
        };
      });
      const properties = [...state.properties.entries()].map(([key, value]) => {
        const at = key.lastIndexOf('-');
        return { fieldname: key.slice(0, at), property: key.slice(at + 1), value, locked: false };
      });
      return message({ doctype, properties, fields });
    }),
    // Mock-only test endpoint that releases held field writes.
    http.post('*/__mock/ozellestirme/birak', () => {
      const waiting = releaseFieldWrites;
      releaseFieldWrites = [];
      for (const release of waiting) release();
      return HttpResponse.json({ released: waiting.length });
    }),
    http.post(`${METHOD}set_field_property`, async ({ request }) => {
      const denied = manager(request, true);
      if (denied) return denied;
      if (state.holdFieldWrites)
        await new Promise<void>((release) => releaseFieldWrites.push(release));
      else if (state.slowWrites) await delay(SLOW_WRITE_MS);
      const values = await body(request);
      const property = values?.['property'];
      if (!values || values['doctype'] !== TARGET) return apiError(404, 'DoesNotExistError');
      if (property !== 'label' && property !== 'hidden') return apiError(403, 'PermissionError');
      const item = targetFields().find((entry) => entry.fieldname === values['fieldname']);
      if (!item) return apiError(404, 'DoesNotExistError');
      if (isSystem(item)) return apiError(403, 'PermissionError');
      const raw = values['property_value'];
      let value: string;
      if (property === 'label') {
        value = typeof raw === 'string' ? raw.trim() : '';
        if (value.length < 1 || value.length > 140) return apiError(417, 'ValidationError');
      } else {
        if (![0, 1, '0', '1', true, false].includes(raw as never))
          return apiError(417, 'ValidationError');
        value = raw === 1 || raw === '1' || raw === true ? '1' : '0';
      }
      state.properties.set(`${item.fieldname}-${property}`, value);
      return message({ doctype: TARGET, fieldname: item.fieldname, property, value });
    }),
    http.post(`${METHOD}remove_field_property`, async ({ request }) => {
      const denied = manager(request, true);
      if (denied) return denied;
      const values = await body(request);
      const key = `${String(values?.['fieldname'])}-${String(values?.['property'])}`;
      if (!values || values['doctype'] !== TARGET || !state.properties.has(key))
        return apiError(404, 'DoesNotExistError');
      state.properties.delete(key);
      return message({
        doctype: TARGET,
        fieldname: values['fieldname'] as string,
        property: values['property'] as string,
      });
    }),
    http.get('*/api/v2/document/Workspace/:name', ({ request, params }) => {
      const name = String(params.name);
      const denied = manager(request, false);
      if (denied) return denied;
      if (!state.workspaces.has(name)) return apiError(404, 'DoesNotExistError');
      return data({
        name,
        modified: '',
        public: 1,
        content: state.blocks.get(name) ?? initialBlocks(),
      });
    }),
    http.get('*/api/v2/document/Custom%20Workspace/:name', () =>
      apiError(404, 'DoesNotExistError'),
    ),
    http.get('*/api/v2/document/Custom%20HTML%20Block', () => apiError(403, 'PermissionError')),
    ...Object.entries(READY_ROWS).map(([doctype, rows]) =>
      http.get(`*/api/v2/document/${encodeURIComponent(doctype)}`, ({ request }) => {
        const denied = manager(request, false);
        return denied ?? listRows(rows, new URL(request.url)) ?? apiError(417, 'ValidationError');
      }),
    ),
    http.post(
      '*/api/method/frappe.desk.doctype.workspace.workspace.save_page',
      async ({ request }) => {
        const denied = manager(request, true);
        if (denied) return denied;
        const values = await body(request);
        const name = String(values?.['name'] ?? '');
        if (!state.workspaces.has(name) || typeof values?.['blocks'] !== 'string')
          return apiError(417, 'ValidationError');
        state.blocks.set(name, values['blocks']);
        return message({ name, public: values['public'], label: name });
      },
    ),
    http.get(`${METHOD}list_workspaces`, ({ request }) => {
      const denied = manager(request, false);
      if (denied) return denied;
      state.pageOpened = true;
      const workspaces = [...state.workspaces.values()].sort(
        (a, b) => a.sequence_id - b.sequence_id || a.name.localeCompare(b.name),
      );
      return message({ workspaces: workspaces as unknown as JsonBodyType });
    }),
    http.post(`${METHOD}set_workspace_layout`, async ({ request }) => {
      const denied = manager(request, true);
      if (denied) return denied;
      if (state.slowWrites) await delay(SLOW_WRITE_MS);
      const values = await body(request);
      const row = state.workspaces.get(String(values?.['workspace'] ?? ''));
      if (!values || !row) return apiError(404, 'DoesNotExistError');
      if (state.developerMode || row.locked) return apiError(403, 'PermissionError');
      // In the slow-save scenario, saving `SLOW_FAILING_WORKSPACE` resolves later and fails.
      if (state.slowWrites && row.name === SLOW_FAILING_WORKSPACE) {
        await delay(SLOW_WRITE_MS * 2);
        return apiError(417, 'ValidationError');
      }
      const hidden = values['hidden'];
      const sequence = values['sequence_id'];
      if (hidden === undefined && sequence === undefined) return apiError(417, 'ValidationError');
      if (hidden !== undefined && ![0, 1, true, false].includes(hidden as never))
        return apiError(417, 'ValidationError');
      if (sequence !== undefined && (typeof sequence !== 'number' || sequence < 0))
        return apiError(417, 'ValidationError');
      const next: WorkspaceRow = {
        ...row,
        ...(hidden === undefined ? {} : { hidden: hidden === 1 || hidden === true ? 1 : 0 }),
        ...(typeof sequence === 'number' ? { sequence_id: sequence } : {}),
      };
      state.workspaces.set(next.name, next);
      return message(next as unknown as JsonBodyType);
    }),
    http.post(`${METHOD}reset_workspace_layout`, async ({ request }) => {
      const denied = manager(request, true);
      if (denied) return denied;
      const values = await body(request);
      const name = String(values?.['workspace'] ?? '');
      const original = APPLICATION_WORKSPACES.find((row) => row.name === name);
      if (!original) return apiError(404, 'DoesNotExistError');
      if (state.developerMode || original.locked) return apiError(403, 'PermissionError');
      state.workspaces.set(name, { ...original });
      return message({ ...original } as unknown as JsonBodyType);
    }),
  ];
}
