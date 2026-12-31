// G-62 and G-98 mock endpoints: role list, permission rows, user permissions, access rules and
// Permission Log. The shape comes from `contracts/openapi/platform_core-access.openapi.yaml`.
// The data is rebuilt on every page load. Person names are sample labels.
import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import { SAMPLE_COLLECTION_DOCTYPE } from './fixtures';
import { userAdminState } from './user-admin';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
interface Helpers {
  guard: Guard;
  message: (body: JsonBodyType) => Response;
  apiError: (status: number, excType: string) => Response;
  roles: () => readonly string[];
}

const RIGHTS = ['read', 'write', 'create', 'delete', 'submit', 'cancel', 'amend'] as const;
type Row = { role: string; permlevel: number; if_owner: 0 | 1 } & Record<string, number | string>;

/** Roles the server answers with 403 (`tenant_admin.CLOSED_ROLES`). */
const CLOSED_ROLES = new Set([
  'Administrator',
  'System Manager',
  'Script Manager',
  'All',
  'Guest',
  'Tenant Admin',
]);

/** Types the server answers with 403 (`tenant_admin.grantable_type`). */
const CLOSED_DOCTYPES = new Set(['Reseller Customer Link', 'User', 'DocType']);

/** A type that is not on the server. The server answers with 404 (AJA-3762). */
const MISSING_DOCTYPES = ['Olmayan Kayıt Türü'];

/**
 * Types the role permission endpoint answers with 404. A scenario can add a type (AJA-3947).
 * The 404 check runs before the 403 check. `resetMockState` restores the list.
 */
export const adminMockState = {
  missingDoctypes: new Set(MISSING_DOCTYPES),
  /** Delay (ms) of each role permission write. A scenario sets it (CW-P70). */
  roleWriteDelayMs: 0,
  /** Types whose first role permission write answers with 503. A scenario sets them (CW-P70). */
  failFirstWrite: new Set<string>(),
  /** Support report approvals (CC-P361). `status` answers the next write with this HTTP status. */
  supportReport: {
    approvals: [] as Record<string, JsonBodyType>[],
    status: 0,
    listStatus: 0,
    delayMs: 0,
  },
};

export function resetAdminMockState(): void {
  adminMockState.missingDoctypes = new Set(MISSING_DOCTYPES);
  adminMockState.roleWriteDelayMs = 0;
  adminMockState.failFirstWrite = new Set();
  adminMockState.supportReport = { approvals: [], status: 0, listStatus: 0, delayMs: 0 };
}

/** An approval as the server sends it. Times are Unix seconds. */
export function sampleReportApproval(reason: string, seconds: number) {
  const now = Date.now() / 1000;
  return {
    approval_id: `SUP-${String(Math.round(now * 1000))}`,
    organization: 'ornek-sirket',
    site: 'ornek.example.test',
    operator: 'destek@example.test',
    reason,
    scope: [{ doctype: 'Access Audit Report', record_name: 'kvkk' }],
    requested_at: now,
    expires_at: now + seconds,
    status: 'Active',
    approved_by: 'ornek.yonetici@example.invalid',
    approved_at: now,
    revoked_by: null,
    revoked_at: null,
  };
}

/** CW-P66: a sample type with two branches of the same title. Only the technical name differs. */
export const SAMPLE_BRANCH_DOCTYPE = 'Örnek Şube';
const BRANCHES = [
  { value: 'SUBE-0001', label: SAMPLE_BRANCH_DOCTYPE, description: 'İstanbul' },
  { value: 'SUBE-0002', label: SAMPLE_BRANCH_DOCTYPE, description: 'Ankara' },
];
/**
 * Types the link search lists for "DocType" (`frappe.desk.search.search_link`). "Customer" has no
 * readable records here: its own search answers 403, so the form asks for the name by hand.
 */
const SEARCHABLE_DOCTYPES = [
  SAMPLE_BRANCH_DOCTYPE,
  SAMPLE_COLLECTION_DOCTYPE,
  'Custom Field',
  'Customer',
];

interface LinkRow {
  value: string;
  label?: string;
  description?: string;
}
/** Rows of the link search for the types this file serves. Other types go to the next handler. */
function linkRows(doctype: string): LinkRow[] | undefined {
  if (doctype === 'DocType') return SEARCHABLE_DOCTYPES.map((value) => ({ value }));
  if (doctype === 'User')
    return [...userAdminState.users.values()].map((user) => ({
      value: user.name,
      label: user.full_name,
    }));
  if (doctype === SAMPLE_BRANCH_DOCTYPE) return BRANCHES;
  return undefined;
}

function row(role: string, permlevel: number, rights: string[]): Row {
  return {
    role,
    permlevel,
    if_owner: 0,
    ...Object.fromEntries(RIGHTS.map((right) => [right, rights.includes(right) ? 1 : 0])),
  };
}

function initialState() {
  const permissions = new Map<string, Row[]>([
    [
      'Custom Field',
      [
        row('Örnek Satış Rolü', 0, ['read', 'write', 'create']),
        row('Örnek Satış Rolü', 1, ['read']),
        row('Employee', 0, ['read', 'create']),
      ],
    ],
  ]);
  const logs: Record<string, unknown>[] = Array.from({ length: 25 }, (_, index) => ({
    name: `PL-${String(index + 1).padStart(4, '0')}`,
    changed_at: `2026-11-${String(24 - Math.floor(index / 5)).padStart(2, '0')} 14:${String(30 - index).padStart(2, '0')}:00`,
    changed_by: index === 0 ? 'ornek.yonetici@example.invalid' : null,
    for_doctype: index === 0 ? 'Role Profile' : 'User',
    for_document: index === 0 ? 'Örnek Profil' : `ornek.kisi.${index}@example.invalid`,
    reference_type: null,
    reference: null,
    status: index === 0 ? 'Updated' : 'Added',
    changes: index === 0 ? { roles: { from: 'Employee', to: 'Employee, Örnek Satış Rolü' } } : {},
  }));
  return {
    roles: ['Administrator', 'System Manager', 'Employee', 'Tenant Admin', 'Örnek Satış Rolü'],
    permissions,
    userPermissions: [] as Record<string, unknown>[],
    accessRules: [] as Record<string, unknown>[],
    logs,
    counter: 0,
  };
}

/** CC-P361: the three endpoints of the support report permission. Only a “Tenant Admin” calls them. */
function supportReportHandlers({ guard, message, apiError, roles }: Helpers) {
  const path = '*/api/method/platform_core.api.support_consent.';
  const refused = (request: Request, write: boolean) =>
    guard(request, { write }) ??
    (roles().includes('Tenant Admin') ? undefined : apiError(403, 'PermissionError'));
  /** Ended approvals leave the list, as on the server. */
  const active = () =>
    adminMockState.supportReport.approvals.filter(
      (item) => Number(item['expires_at']) > Date.now() / 1000,
    );
  /** Unlike the error of a write, the error of the list stays. */
  const unreadable = () => {
    const { listStatus } = adminMockState.supportReport;
    return listStatus ? apiError(listStatus, 'PermissionError') : undefined;
  };
  async function fault() {
    const state = adminMockState.supportReport;
    if (state.delayMs > 0) await delay(state.delayMs);
    const { status } = state;
    state.status = 0;
    if (status === 400) return apiError(400, 'InvalidSupportConsentError');
    if (status === 403) return apiError(403, 'PermissionError');
    return status ? apiError(status, 'SupportConsentNotSavedError') : undefined;
  }
  return [
    http.get(
      `${path}list_operator_audit_report_approvals`,
      ({ request }) => refused(request, false) ?? unreadable() ?? message(active()),
    ),
    http.post(`${path}allow_operator_audit_report`, async ({ request }) => {
      const denied = refused(request, true) ?? (await fault());
      if (denied) return denied;
      const { reason, hours = 1 } = (await request.json()) as { reason?: string; hours?: number };
      if (!reason?.trim() || !Number.isInteger(hours) || hours < 1 || hours > 24)
        return apiError(400, 'InvalidSupportConsentError');
      const approval = sampleReportApproval(reason.trim(), hours * 3600);
      adminMockState.supportReport.approvals = [approval];
      return message(approval);
    }),
    http.post(`${path}revoke_operator_audit_report`, async ({ request }) => {
      const denied = refused(request, true) ?? (await fault());
      if (denied) return denied;
      const revoked = active().map((item) => ({ ...item, status: 'Revoked' }));
      adminMockState.supportReport.approvals = [];
      return message(revoked);
    }),
  ];
}

export function adminHandlers({ guard, message, apiError, roles }: Helpers) {
  const state = initialState();
  const nextName = (prefix: string) => `${prefix}-${String(++state.counter).padStart(5, '0')}`;
  const page = (rows: Record<string, unknown>[]) =>
    HttpResponse.json({ data: rows as JsonBodyType, has_next_page: false });

  return [
    ...supportReportHandlers({ guard, message, apiError, roles }),
    // CW-P66: link search for the permission forms. The sample record type and every other type
    // stay with the shared handler in `handlers.ts`.
    http.get('*/api/method/frappe.desk.search.search_link', ({ request }) => {
      const url = new URL(request.url);
      const rows = linkRows(url.searchParams.get('doctype') ?? '');
      // No return value: MSW moves on to the next handler for this address.
      if (!rows) return undefined;
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const txt = (url.searchParams.get('txt') ?? '').trim().toLocaleLowerCase('tr');
      const length = Math.min(Math.max(Number(url.searchParams.get('page_length')) || 10, 1), 50);
      return message(
        rows
          .filter((item) =>
            `${item.value} ${item.label ?? ''}`.toLocaleLowerCase('tr').includes(txt),
          )
          .slice(0, length),
      );
    }),
    http.get('*/api/v2/document/Role', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      return page(
        state.roles.map((name) => ({
          name,
          desk_access: name === 'System Manager' || name === 'Administrator' ? 1 : 0,
          disabled: 0,
        })),
      );
    }),

    http.get('*/api/method/platform_core.api.access.list_role_permissions', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const doctype = new URL(request.url).searchParams.get('doctype') ?? '';
      if (!doctype) return apiError(417, 'ValidationError');
      if (adminMockState.missingDoctypes.has(doctype)) return apiError(404, 'DoesNotExistError');
      // The server closes some types to the tenant admin (`tenant_admin.grantable_type`).
      if (CLOSED_DOCTYPES.has(doctype) || doctype.startsWith('PLT '))
        return apiError(403, 'PermissionError');
      const rows = state.permissions.get(doctype) ?? [];
      return message({ doctype, stored: state.permissions.has(doctype), rows });
    }),

    http.post('*/api/method/platform_core.api.access.set_role_permission', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json().catch(() => null)) as {
        doctype?: string;
        role?: string;
        permlevel?: number;
        permissions?: Record<string, boolean>;
      } | null;
      if (!body?.doctype || !body.role || !body.permissions)
        return apiError(417, 'ValidationError');
      if (CLOSED_ROLES.has(body.role)) {
        return apiError(403, 'PermissionError');
      }
      if (adminMockState.roleWriteDelayMs > 0) await delay(adminMockState.roleWriteDelayMs);
      if (adminMockState.failFirstWrite.delete(body.doctype))
        return apiError(503, 'ServiceUnavailable');
      const level = body.permlevel ?? 0;
      const rows = state.permissions.get(body.doctype) ?? [];
      let target = rows.find((item) => item.role === body.role && item.permlevel === level);
      if (!target) {
        target = row(body.role, level, []);
        rows.push(target);
      }
      for (const [right, value] of Object.entries(body.permissions)) target[right] = value ? 1 : 0;
      state.permissions.set(body.doctype, rows);
      state.logs.unshift({
        name: `PL-Y${++state.counter}`,
        changed_at: '2026-11-25 10:00:00',
        changed_by: 'ornek.yonetici@example.invalid',
        for_doctype: 'DocType',
        for_document: body.doctype,
        reference_type: 'Custom DocPerm',
        reference: null,
        status: 'Updated',
        changes: {},
      });
      return message({ doctype: body.doctype, ...target });
    }),

    http.get('*/api/method/platform_core.api.access.list_permission_logs', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const url = new URL(request.url);
      const start = Number(url.searchParams.get('start') ?? 0);
      const length = Number(url.searchParams.get('page_length') ?? 20);
      const logs = state.logs.slice(start, start + length);
      return message({
        logs: logs as JsonBodyType,
        start,
        page_length: length,
        has_more: state.logs.length > start + length,
      });
    }),

    http.get('*/api/v2/document/User%20Permission', ({ request }) => {
      const denied = guard(request, { write: false });
      return denied ?? page(state.userPermissions);
    }),
    http.post('*/api/resource/User%20Permission', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body?.['user'] || !body['allow'] || !body['for_value']) {
        return apiError(417, 'MandatoryError');
      }
      // Frappe refuses a second copy of the same permission (`DuplicateEntryError`, 409).
      const same = (item: Record<string, unknown>) =>
        ['user', 'allow', 'for_value', 'applicable_for'].every(
          (key) => (item[key] ?? '') === (body[key] ?? ''),
        );
      if (state.userPermissions.some(same)) return apiError(409, 'DuplicateEntryError');
      const record = { ...body, name: nextName('UP') };
      state.userPermissions.unshift(record);
      return HttpResponse.json({ data: record as JsonBodyType });
    }),
    http.delete('*/api/resource/User%20Permission/:name', ({ request, params }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const index = state.userPermissions.findIndex((item) => item['name'] === params['name']);
      if (index < 0) return apiError(404, 'DoesNotExistError');
      state.userPermissions.splice(index, 1);
      return HttpResponse.json({ data: 'ok' });
    }),

    http.get('*/api/v2/document/PLT%20Access%20Rule', ({ request }) => {
      const denied = guard(request, { write: false });
      return denied ?? page(state.accessRules);
    }),
    http.post('*/api/resource/PLT%20Access%20Rule', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body?.['title'] || !body['document_type'] || !body['role'] || !body['scope']) {
        return apiError(417, 'MandatoryError');
      }
      const record = { ...body, name: nextName('AR') };
      state.accessRules.unshift(record);
      return HttpResponse.json({ data: record as JsonBodyType });
    }),
  ];
}
