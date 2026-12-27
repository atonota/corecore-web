import type { ApiClient } from '../api';
import { buildBillingLiveConfig, type BillingLiveConfig } from './billing/live-config';
import type { AdminClient, ModuleClient } from './runtime';

export const USER_PERMISSION_DOCTYPE = 'User Permission';
export const ACCESS_RULE_DOCTYPE = 'PLT Access Rule';
export const LEAVE_APPLICATION_DOCTYPE = 'Leave Application';
export const LEAVE_TYPE_DOCTYPE = 'Leave Type';
const resource = (doctype: string, name?: string) =>
  `/api/resource/${encodeURIComponent(doctype)}${name === undefined ? '' : `/${encodeURIComponent(name)}`}`;

/** Unwraps the document endpoint response. Errors use the shared client's error type. */
async function documentData(
  api: ApiClient,
  request: Parameters<ApiClient['requestDocument']>[0],
): Promise<unknown> {
  const response = await api.requestDocument(request);
  if (!response.ok) throw response.error;
  const body = response.body;
  return typeof body === 'object' && body !== null && 'data' in body ? body.data : body;
}

function createAdminClient(api: ApiClient): AdminClient {
  return {
    listRoles: (options) =>
      api.listDocuments(
        'Role',
        { fields: ['name', 'desk_access', 'disabled'], orderBy: 'name asc', limit: 100 },
        options,
      ),
    listRolePermissions: (doctype, options) => api.listRolePermissions(doctype, options),
    setRolePermission: (body, options) => api.setRolePermission(body, options),
    listPermissionLogs: (query, options) => api.listPermissionLogs(query, options),
    listUserPermissions: (options) =>
      api.listDocuments(
        USER_PERMISSION_DOCTYPE,
        {
          fields: ['name', 'user', 'allow', 'for_value', 'apply_to_all_doctypes', 'applicable_for'],
          orderBy: 'modified desc',
          limit: 100,
        },
        options,
      ),
    createUserPermission: (values, options) =>
      documentData(api, {
        method: 'POST',
        path: resource(USER_PERMISSION_DOCTYPE),
        body: values,
        signal: options.signal,
      }),
    deleteUserPermission: (name, options) =>
      documentData(api, {
        method: 'DELETE',
        path: resource(USER_PERMISSION_DOCTYPE, name),
        signal: options.signal,
      }),
    listAccessRules: (options) =>
      api.listDocuments(
        ACCESS_RULE_DOCTYPE,
        {
          fields: ['name', 'title', 'document_type', 'role', 'scope', 'is_active'],
          orderBy: 'modified desc',
          limit: 100,
        },
        options,
      ),
    createAccessRule: (values, options) =>
      documentData(api, {
        method: 'POST',
        path: resource(ACCESS_RULE_DOCTYPE),
        body: values,
        signal: options.signal,
      }),
  };
}

/** The shared client owns transport, CSRF, authentication, validation and error translation. */
export interface ModuleClientOptions {
  /**
   * Live invoice setting (CW-P34). Without it the client has no `billing` entry and the panel sends
   * no request to Press. The default reads the build's environment.
   */
  billing?: BillingLiveConfig | undefined;
  /** Tests pass a stand-in for Press. The product uses the browser's `fetch`. */
  fetch?: typeof fetch;
}

export function createModuleClient(
  api: ApiClient,
  options: ModuleClientOptions = { billing: buildBillingLiveConfig() },
): ModuleClient {
  const billing = options.billing;
  return {
    getProfile: async (options) => {
      const { user, truncated } = await api.getBootstrap(options);
      return { name: user.name, fullName: user.full_name, roles: user.roles, truncated };
    },
    listLeaveApplications: (query, options) =>
      api.listLeaveApplications(
        {
          fields: [
            'name',
            'employee_name',
            'leave_type',
            'from_date',
            'to_date',
            'status',
            'docstatus',
            'modified',
            'total_leave_days',
          ],
          ...(query.status ? { filters: { status: query.status } } : {}),
          start: query.limit_start,
          pageLength: query.limit_page_length,
          orderBy: query.order_by,
        },
        options,
      ),
    getLeaveApplication: (name, options) => api.getLeaveApplication(name, options),
    getLeaveRequestContext: (query, options) =>
      documentData(api, {
        method: 'GET',
        path: '/api/method/hrms_tr.api.get_leave_request_context',
        ...(query.leave_type ? { query: { leave_type: query.leave_type } } : {}),
        signal: options.signal,
      }),
    listLeaveTypes: async (options) => {
      const page = await api.listDocuments(
        LEAVE_TYPE_DOCTYPE,
        { fields: ['name'], orderBy: 'name asc', limit: 100 },
        options,
      );
      return page.data.flatMap((row) => (typeof row['name'] === 'string' ? [row['name']] : []));
    },
    createLeaveApplication: (body, options) =>
      documentData(api, {
        method: 'POST',
        path: resource(LEAVE_APPLICATION_DOCTYPE),
        body,
        signal: options.signal,
      }),
    approveLeaveApplication: (body, options) => api.approveLeave(body.name, body.version, options),
    cancelLeaveApplication: (body, options) => api.cancelLeave(body.name, body.version, options),
    explainPermission: (query, options) => api.explainPermission(query, options),
    admin: createAdminClient(api),
    listProposals: (query, options) => api.listProposals(query, options),
    getProposal: (id, options) => api.getProposal(id, options),
    approveProposal: (id, digest, options) => api.approveProposal(id, digest, options),
    rejectProposal: (id, options) => api.rejectProposal(id, options),
    // The linked account client is a separate chunk. It loads only when the account page opens.
    linkedAccounts: () => import('../api/login-client').then((m) => m.createLoginClient(api)),
    // The record form of the settings pages uses the shared client (G-97).
    records: api,
    // The provider client is a separate chunk. It loads only when the page opens (load budget).
    aiProviders: () => import('../api/provider-client').then((m) => m.createProviderClient(api)),
    // The reseller client is a separate chunk. It loads only when the "Customers" page opens.
    resellers: () => import('../api/reseller-client').then((m) => m.createResellerClient(api)),
    // The user admin client is a separate chunk. It loads only when the "Administration" page opens.
    userAdmin: () =>
      import('./administration/users-client').then((m) => m.createUserAdminClient(api)),
    // The data transfer client is a separate chunk. It loads only when the data transfer page opens.
    dataTransfer: () =>
      import('./data-transfer/client').then((m) => m.createDataTransferClient(api)),
    // The live invoice client (CW-P34) is a separate chunk. It exists only when the live setting is on.
    ...(billing
      ? {
          billing: () =>
            import('./billing/press-client').then((m) =>
              m.createPressBillingClient({
                origin: billing.origin,
                ...(options.fetch ? { fetch: options.fetch } : {}),
              }),
            ),
        }
      : {}),
  };
}
