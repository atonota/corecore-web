import type { ApiClient } from '../api';
import type { createAppModulesClient } from './app-modules/client';
import { buildBillingLiveConfig, type BillingLiveConfig } from './billing/live-config';
import { buildPlanLiveConfig, type PlanLiveConfig } from './site-plan/live-config';
import type { AdminClient, ModuleClient } from './runtime';

export const USER_PERMISSION_DOCTYPE = 'User Permission';
export const ACCESS_RULE_DOCTYPE = 'PLT Access Rule';
/** Number of link search results the permission forms show at once (CW-P66). */
const LINK_PAGE = 20;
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

// CC-P325 uses the signed-in account. Never send the child's identity or age.
async function guardianConsent(api: ApiClient, signal: AbortSignal | undefined, email?: string) {
  const root = '/api/method/platform_core.api.identity.';
  const result = await api.requestDocument(
    email === undefined
      ? { method: 'GET', path: root + 'get_guardian_consent', signal }
      : {
          method: 'POST',
          path: root + 'request_guardian_consent',
          body: { guardian_email: email },
          signal,
        },
  );
  if (!result.ok) throw result.error;
  const body = result.body;
  if (!body || typeof body !== 'object' || !('message' in body))
    throw new Error('invalid_response');
  return body.message;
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
    searchLink: async ({ doctype, txt }, options) => {
      const response = await api.requestDocument({
        method: 'GET',
        path: '/api/method/frappe.desk.search.search_link',
        query: { doctype, txt, page_length: String(LINK_PAGE) },
        signal: options.signal,
      });
      if (!response.ok) throw response.error;
      return response.body;
    },
  };
}

/** The shared client owns transport, CSRF, authentication, validation and error translation. */
export interface ModuleClientOptions {
  /**
   * Live invoice setting (CW-P34). Without it the client has no invoice calls and the panel sends
   * no request to Press. The default reads the build's environment.
   */
  billing?: BillingLiveConfig | undefined;
  /** Live plan setting (CW-P35). Without it the client has no plan calls. */
  plans?: PlanLiveConfig | undefined;
  /** Tests pass a stand-in for Press. The product uses the browser's `fetch`. */
  fetch?: typeof fetch;
  /**
   * AI contract (CW-P37): callers may disable reads. Only the build can enable them.
   * The static guard lets Vite omit the live client when the access path is undecided.
   */
  operator?: boolean | undefined;
}

export function createModuleClient(
  api: ApiClient,
  options: ModuleClientOptions = {
    billing: buildBillingLiveConfig(),
    plans: buildPlanLiveConfig(),
  },
): Omit<ModuleClient, 'appModules'> & {
  appModules: () => Promise<ReturnType<typeof createAppModulesClient>>;
} {
  const billing = options.billing;
  // Without an access path the production bundle carries no plan client (`site-plan/live-config.ts`).
  const plans = import.meta.env.MODE === 'production' ? undefined : options.plans;
  return {
    getGuardianConsent: ({ signal }) => guardianConsent(api, signal),
    requestGuardianConsent: (email, { signal }) => guardianConsent(api, signal, email),
    getProfile: async (options) => {
      const { user, truncated } = await api.getBootstrap(options);
      return { name: user.name, fullName: user.full_name, roles: user.roles, truncated };
    },
    explainPermission: (query, options) => api.explainPermission(query, options),
    admin: createAdminClient(api),
    listProposals: (query, options) => api.listProposals(query, options),
    getProposal: (id, options) => api.getProposal(id, options),
    approveProposal: (id, digest, options) => api.approveProposal(id, digest, options),
    rejectProposal: (id, options) => api.rejectProposal(id, options),
    // The linked account client is a separate chunk. It loads only when the account page opens.
    linkedAccounts: () => import('../api/login-client').then((m) => m.createLoginClient(api)),
    // The record form of the settings pages uses the shared client (G-97).
    consent: api.consent,
    // Only the request call: the module must not reach `refreshCsrfToken` (CW-P82).
    records: { requestDocument: api.requestDocument },
    // The provider client is a separate chunk. It loads only when the page opens (load budget).
    aiProviders: () => import('../api/provider-client').then((m) => m.createProviderClient(api)),
    // The reseller client is a separate chunk. It loads only when the "Customers" page opens.
    resellers: () => import('../api/reseller-client').then((m) => m.createResellerClient(api)),
    // The user admin client is a separate chunk. It loads only when the "Administration" page opens.
    userAdmin: () =>
      import('./administration/users-client').then((m) => m.createUserAdminClient(api)),
    // Load the customization client only when the customization page opens.
    customization: () =>
      import('./customization/client').then((m) => m.createCustomizationClient(api)),
    // The data transfer client is a separate chunk. It loads only when the data transfer page opens.
    dataTransfer: () =>
      import('./data-transfer/client').then((m) => m.createDataTransferClient(api)),
    // The module management client loads only when `/administration/modules` opens.
    appModules: () => import('./app-modules/client').then((m) => m.createAppModulesClient(api)),
    // The billing clients are separate chunks. They load only when the billing page opens.
    // The live invoice calls (CW-P34) join the details calls only when the live setting is on.
    billing: async () => {
      const [details, invoices] = await Promise.all([
        import('./billing/client').then((m) => m.createBillingClient(api)),
        billing
          ? import('./billing/invoice-client').then((m) =>
              m.createInvoiceClient({
                origin: billing.origin,
                ...(options.fetch ? { fetch: options.fetch } : {}),
              }),
            )
          : undefined,
      ]);
      return { ...details, ...invoices };
    },
    // The identity client is a separate chunk. It loads only when the "Identity" page opens.
    identity: () => import('./identity/client').then((m) => m.createIdentityClient(api)),
    // The payment method client is a separate chunk. It loads only when the plan screen asks for methods.
    planMarket: () =>
      import('./site-plan/payment-methods-client').then((m) => m.createPlanMarketClient(api)),
    // CW-P35: the plan client is a separate chunk and exists only when the live setting is on.
    ...(plans
      ? {
          subscription: () =>
            import('./site-plan/subscription-client').then((m) =>
              m.createSubscriptionClient({
                ...plans,
                ...(options.fetch ? { fetch: options.fetch } : {}),
              }),
            ),
        }
      : {}),
    // CW-P37: the operator client is a separate chunk. It exists only when the live setting is on.
    ...(import.meta.env.VITE_OPERATOR_LIVE === 'on' && options.operator !== false
      ? {
          operator: () => import('./operator/ops-client').then((m) => m.createOperatorClient(api)),
        }
      : {}),
  };
}
