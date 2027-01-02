// CW-P61 mock CRM: sample ERPNext leads and opportunities with definition, list, search, read,
// update and create endpoints, and the CRM menu group that opens the shared list route.
import { http, HttpResponse, type JsonBodyType } from 'msw';

import type { components as ShellComponents } from '@/api/generated/platform_core-shell';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
type Row = Record<string, unknown> & { name: string; modified: string };
type BootstrapSidebar = ShellComponents['schemas']['Bootstrap']['sidebars'][number];
type Reply = (status: number, excType: string) => Response;

/** `[fieldname, fieldtype, label, select values]`. The first field is the required title. */
type FieldSpec = readonly [string, 'Data' | 'Select' | 'Currency', string, string[]?];
const component = { Data: 'input', Select: 'select', Currency: 'currency' } as const;

const TYPES = {
  Lead: {
    prefix: 'CRM-LEAD-2026-',
    fields: [
      ['lead_name', 'Data', 'Name'],
      ['company_name', 'Data', 'Organisation Name'],
      ['status', 'Select', 'Status', ['Lead', 'Open', 'Replied', 'Opportunity', 'Converted']],
    ] as FieldSpec[],
    seed: (n: number) => ({ lead_name: `Örnek Aday ${n}`, company_name: `Örnek Firma ${n}` }),
  },
  Opportunity: {
    prefix: 'CRM-OPP-2026-',
    fields: [
      ['title', 'Data', 'Title'],
      ['party_name', 'Data', 'Party'],
      ['opportunity_amount', 'Currency', 'Opportunity Amount'],
      ['status', 'Select', 'Status', ['Open', 'Quotation', 'Converted', 'Lost']],
    ] as FieldSpec[],
    seed: (n: number) => ({ title: `Örnek Fırsat ${n}`, opportunity_amount: 1000 * n }),
  },
};
type CrmType = keyof typeof TYPES;
/** Scenario `crm-ornek` turns the sample on. Off, other handlers answer as before. */
export const crmMockState = { enabled: false };
const isCrm = (doctype: unknown): doctype is CrmType =>
  crmMockState.enabled && typeof doctype === 'string' && Object.hasOwn(TYPES, doctype);
const titleOf = (doctype: CrmType) => (doctype === 'Lead' ? 'lead_name' : 'title');

const meta = (doctype: CrmType) => ({
  catalog_version: 1,
  child_tables: {},
  meta_hash: 'd'.repeat(64),
  mobile_cache_allowed: false,
  perm_version: 'e'.repeat(64),
  schema: {
    name: doctype,
    module: 'CRM',
    sensitivity: 'standard',
    title_field: titleOf(doctype),
    search_fields: titleOf(doctype),
    sort_field: 'modified',
    fields: TYPES[doctype].fields.map(([fieldname, fieldtype, label, values], index) => ({
      fieldname,
      fieldtype,
      label,
      component: component[fieldtype],
      read_only: false,
      reqd: index === 0,
      in_list_view: true,
      sensitivity: 'standard',
      ...(values && {
        in_standard_filter: true,
        choices: values.map((value) => ({ value, label: value })),
      }),
    })),
  },
});

let clock = 0;
const version = () => `2026-12-30 10:00:00.${String(++clock).padStart(6, '0')}`;
const store = new Map<CrmType, Map<string, Row>>();
const nameOf = (doctype: CrmType, n: number) => TYPES[doctype].prefix + String(n).padStart(5, '0');

/** Restores the sample rows. `resetMockState` calls it. */
export function resetCrmState(): void {
  crmMockState.enabled = false;
  for (const doctype of Object.keys(TYPES) as CrmType[]) {
    const rows = [1, 2, 3].map((n) => ({
      name: nameOf(doctype, n),
      ...TYPES[doctype].seed(n),
      status: 'Open',
      modified: version(),
    }));
    store.set(doctype, new Map(rows.map((row) => [row.name, row])));
  }
}
resetCrmState();

/** The CRM menu group. A reseller account sees no tenant pages, so it gets no group. */
export function crmSidebars(roles: readonly string[]): BootstrapSidebar[] {
  if (!crmMockState.enabled || roles.some((role) => role.startsWith('Reseller'))) return [];
  const items = [
    { label: 'Leads', link_type: 'DocType', link_to: 'Lead' },
    { label: 'Opportunities', link_type: 'DocType', link_to: 'Opportunity' },
  ];
  return [{ name: 'CRM', data: { label: 'CRM', module: 'CRM', items } }];
}

/** Frappe `like` with `%` and `_` wildcards and `\` escapes, case-insensitive as in MariaDB. */
function like(value: unknown, pattern: unknown): boolean {
  if (typeof pattern !== 'string') return false;
  const parts = pattern.split(/(\\.|%|_)/).map((part) => {
    if (part === '%' || part === '_') return part === '%' ? '.*' : '.';
    return part.replace(/^\\/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return new RegExp(`^${parts.join('')}$`, 'isu').test(String(value ?? ''));
}

const matches = (row: Row, filters: unknown[]) =>
  filters.every((item) => {
    const [key, op, expected] = Array.isArray(item) ? (item as unknown[]) : [];
    const value = row[String(key)];
    return op === 'like' ? like(value, expected) : op === '=' && value === expected;
  });

function json(url: URL, key: string, fallback: string): unknown {
  try {
    return JSON.parse(url.searchParams.get(key) ?? fallback);
  } catch {
    return undefined;
  }
}

/** Reads the body and keeps only the type's fields. A missing title gives `undefined`. */
async function readBody(doctype: CrmType, request: Request, row: Partial<Row> = {}) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const known = new Set(TYPES[doctype].fields.map(([fieldname]) => fieldname));
  const data = {
    ...row,
    ...Object.fromEntries(Object.entries(body ?? {}).filter(([k]) => known.has(k))),
  };
  const title = data[titleOf(doctype)];
  return { body, data: typeof title === 'string' && title.trim() ? data : undefined };
}

interface Args {
  request: Request;
  params: Record<string, string | readonly string[] | undefined>;
}
type Run = (doctype: CrmType, args: Args) => Response | Promise<Response>;

export function crmHandlers(
  guard: Guard,
  message: (body: JsonBodyType) => Response,
  apiError: Reply,
) {
  // Passes other types to the next handler, then checks the session and the CSRF token.
  const on = (write: boolean, run: Run) => (args: Args) =>
    isCrm(args.params['doctype'])
      ? (guard(args.request, { write }) ?? run(args.params['doctype'], args))
      : undefined;
  const record = (doctype: CrmType, row: Row) =>
    HttpResponse.json({ data: { doctype, docstatus: 0, ...row } as JsonBodyType });
  const save = (doctype: CrmType, data: Record<string, unknown>, name: string) => {
    const row: Row = { ...data, name, modified: version() };
    store.get(doctype)?.set(name, row);
    return record(doctype, row);
  };
  const find = (doctype: CrmType, params: Args['params']) =>
    store.get(doctype)?.get(String(params['name']));
  return [
    http.get('*/api/method/platform_core.api.meta.get_doctype', ({ request }) => {
      const doctype = new URL(request.url).searchParams.get('doctype');
      if (!isCrm(doctype)) return undefined;
      return guard(request, { write: false }) ?? message(meta(doctype) as JsonBodyType);
    }),
    http.get(
      '*/api/v2/document/:doctype',
      on(false, (doctype, { request }) => {
        const url = new URL(request.url);
        const fields = json(url, 'fields', '["name"]');
        const filters = json(url, 'filters', '[]');
        if (!Array.isArray(fields) || !Array.isArray(filters))
          return apiError(417, 'ValidationError');
        const start = Number(url.searchParams.get('start') ?? 0);
        const limit = Number(url.searchParams.get('limit') ?? 20);
        // Only the first `order_by` clause counts; the list adds `name asc` as a tie-breaker.
        const order = (url.searchParams.get('order_by') ?? 'modified desc').split(',')[0] ?? '';
        const [key = 'modified', direction = 'desc'] = order.trim().split(/\s+/);
        const sign = direction.toLowerCase() === 'asc' ? 1 : -1;
        const rows = [...(store.get(doctype)?.values() ?? [])]
          .filter((row) => matches(row, filters))
          .sort(
            (a, b) => sign * String(a[key]).localeCompare(String(b[key]), 'tr', { numeric: true }),
          );
        const data = rows
          .slice(start, start + limit)
          .map((row) => Object.fromEntries(fields.map((f) => [String(f), row[String(f)]])));
        const page = { data, has_next_page: rows.length > start + limit };
        return HttpResponse.json(page as JsonBodyType);
      }),
    ),
    http.get(
      '*/api/resource/:doctype/:name',
      on(false, (doctype, { params }) => {
        const row = find(doctype, params);
        return row ? record(doctype, row) : apiError(404, 'DoesNotExistError');
      }),
    ),
    http.put(
      '*/api/resource/:doctype/:name',
      on(true, async (doctype, { request, params }) => {
        const row = find(doctype, params);
        if (!row) return apiError(404, 'DoesNotExistError');
        const { body, data } = await readBody(doctype, request, row);
        if (body?.modified !== row.modified) return apiError(417, 'TimestampMismatchError');
        return data ? save(doctype, data, row.name) : apiError(417, 'MandatoryError');
      }),
    ),
    http.post(
      '*/api/resource/:doctype',
      on(true, async (doctype, { request }) => {
        const { data } = await readBody(doctype, request, { status: 'Open' });
        const name = nameOf(doctype, (store.get(doctype)?.size ?? 0) + 1);
        return data ? save(doctype, data, name) : apiError(417, 'MandatoryError');
      }),
    ),
  ];
}
