import type { CustomizationClient } from './customization/client';
import { Fragment, type ReactNode } from 'react';
import type {
  AiConnectionListing,
  ApiClient,
  ConnectionCheck,
  ConnectionInput,
  CustomerRequest,
  CustomerRequestInput,
  CustomerStatus,
  ResellerCustomer,
  LinkedAccounts,
  ProviderCatalog,
  SavedConnection,
} from '../api';
import type { DocTypeMeta, Realtime } from '../api';
import type { PersonNameOrder } from '@/app/locale';
import type { AppModulesClient } from './app-modules/model';
import type { BillingClient } from './billing/model';
import type { OperatorClient } from './operator/model';
import type { IdentityClient } from './identity/model';
import type { PlanMarketClient } from './site-plan/plan-market';
import type { SubscriptionClient } from './site-plan/subscription';
import type { ModuleSdk } from '../api/module-sdk';
import { ModuleContext } from './context';
import type { ImportFailure, ImportPreview, ImportStatus } from './data-transfer/model';

export interface RequestOptions {
  signal?: AbortSignal;
}
/** Normalized, schema-checked results from the shared API client. No fetch or session logic lives here. */
export interface ModuleClient {
  getGuardianConsent?: (options: RequestOptions) => Promise<unknown>;
  requestGuardianConsent?: (email: string, options: RequestOptions) => Promise<unknown>;
  getProfile?: (options: RequestOptions) => Promise<unknown>;
  explainPermission?: (
    query: {
      doctype: string;
      name: string;
      ptype: 'read' | 'write' | 'create' | 'delete' | 'submit' | 'cancel';
    },
    options: RequestOptions,
  ) => Promise<unknown>;
  /** G-62 and G-98: role, permission row, user permission, access rule and change log endpoints. */
  admin?: AdminClient;
  listProposals?: (
    query: { limit: number; start: number },
    options: RequestOptions,
  ) => Promise<unknown>;
  getProposal?: (id: string, options: RequestOptions) => Promise<unknown>;
  approveProposal?: (id: string, digest: string, options: RequestOptions) => Promise<unknown>;
  rejectProposal?: (id: string, options: RequestOptions) => Promise<unknown>;
  /**
   * Loads the AtonotA Login linked account client (G-160). Its code is not in the initial load;
   * it downloads only when the account page's "Linked accounts" section calls it.
   */
  linkedAccounts?: () => Promise<LinkedAccountsClient>;
  /**
   * Loads the AI provider client: catalogue, connection list, save and test.
   * The client code is not in the initial load;
   * it downloads only when the "AI providers" page calls it.
   */
  aiProviders?: () => Promise<AiProviderClient>;
  /**
   * Request path of the record form (G-97). Settings pages draw the form from the type's schema with `RecordView`.
   * The request goes through the session's shared API client. The server checks permission on every request.
   */
  consent?: ApiClient['consent'];
  records?: Pick<ApiClient, 'requestDocument'>;
  /**
   * Loads the reseller client (G-169, G-170). The client code is not in the initial load;
   * it downloads only when the "Customers" page calls it.
   */
  resellers?: () => Promise<ResellerClient>;
  /**
   * Loads the user admin client (G-98): user list, invitation and role profile.
   * The client code is not in the initial load; it downloads only when "Administration" calls it.
   */
  userAdmin?: () => Promise<UserAdminClient>;
  /**
   * Loads the customization client for adding and hiding fields, naming, and sidebar changes (G-97 part 2).
   * The customization page loads this client on demand.
   */
  customization?: () => Promise<CustomizationClient>;
  /**
   * Loads the data transfer client (G-97 part 3): import, export and KVKK request.
   * The client code is not in the first load; it downloads only when the data transfer page calls it.
   */
  dataTransfer?: () => Promise<DataTransferClient>;
  /**
   * Loads the billing client (AJA-1785, CW-P34). The client code is not in the first load;
   * it downloads only when the billing page calls it.
   * The live client is the Press invoice client (`billing/invoice-client.ts`). `createModuleClient` adds it
   * only when the live setting is on (`billing/live-config.ts`). Otherwise this entry is absent and
   * the page shows an information text.
   */
  billing?: () => Promise<BillingClient>;
  /**
   * Loads the read-only Press operator client (CW-P37). `createModuleClient` adds it only when the
   * live operator setting is on. Otherwise the page shows an information text.
   */
  operator?: () => Promise<OperatorClient>;
  /**
   * Loads the application module management client (CW-P33). The client code stays out of the first load;
   * it downloads only when the `/administration/modules` page opens.
   */
  appModules?: () => Promise<AppModulesClient>;
  /**
   * Loads the client of the "Identity" page: organizations, applications, invitations and usage.
   * The client code is not in the first load; it downloads only when the page calls it.
   */
  identity?: () => Promise<IdentityClient>;
  /**
   * Loads the payment method client of a market (CW-P29). The client code is not in the first load;
   * it downloads only when the plan screen calls it.
   */
  planMarket?: () => Promise<PlanMarketClient>;
  /**
   * Loads the plan and subscription client (CW-P35). `createModuleClient` adds it only when the
   * live setting is on (`site-plan/live-config.ts`). Otherwise this entry is absent, the plan screen
   * shows an information text and the panel sends no plan request.
   */
  subscription?: () => Promise<SubscriptionClient>;
}
/**
 * Data transfer endpoints (G-97 part 3). The server checks permission on every request.
 * Import is done with Frappe's `Data Import` document.
 */
export interface DataTransferClient {
  /** Record types that can be imported or exported. Without list permission the server returns 403. */
  listDoctypes: (purpose: 'import' | 'export', options: RequestOptions) => Promise<string[]>;
  /** The definition the server filters per user. Only readable fields come. */
  getMeta: (doctype: string, options: RequestOptions) => Promise<DocTypeMeta>;
  listRows: (
    doctype: string,
    fields: string[],
    options: RequestOptions,
  ) => Promise<{ rows: Record<string, unknown>[]; truncated: boolean }>;
  /** Opens the import record, attaches the file and returns the Frappe preview. */
  prepareImport: (
    doctype: string,
    file: File,
    options: RequestOptions,
  ) => Promise<{ name: string; preview: ImportPreview }>;
  /** Saves the mapping and starts the import. The column order is the key; `null` means "do not import". */
  startImport: (
    name: string,
    map: Record<number, string | null>,
    options: RequestOptions,
  ) => Promise<void>;
  importResult: (
    name: string,
    options: RequestOptions,
  ) => Promise<{ status: ImportStatus; failures: ImportFailure[] }>;
  /**
   * Opens a KVKK personal data download request for the signed-in user.
   * The server reads the user from the session.
   */
  requestPersonalData: (options: RequestOptions) => Promise<{ name: string }>;
}
/**
 * Reseller endpoints. The shared client checks responses against the contract.
 * The server checks permission.
 */
export interface ResellerClient {
  listCustomers: (options: RequestOptions) => Promise<ResellerCustomer[]>;
  customerStatus: (tenant: string, options: RequestOptions) => Promise<CustomerStatus>;
  requestCustomer: (
    input: CustomerRequestInput,
    options: RequestOptions,
  ) => Promise<CustomerRequest>;
}
/** A user of the tenant. The name is the Frappe user ID (email). */
export interface TenantUser {
  name: string;
  fullName: string;
  enabled: boolean;
  lastLogin: string | null;
}
/** Profiles and roles are absent if the server hides them. An empty list means "no profile". */
export interface UserRecord extends TenantUser {
  roleProfiles?: string[];
  roles?: string[];
}
export interface InviteInput {
  email: string;
  firstName: string;
  lastName: string;
  /** How the name is read aloud (CC-P264). */
  pronunciation?: string | undefined;
  /** Name order resolved from the server country rule, sent as `name_order` (CC-P264). */
  nameOrder?: PersonNameOrder | undefined;
}
export interface InvitePreview {
  digest: string;
  operations: { operation: string; target?: string; destructive: boolean }[];
}
/** User admin endpoints. The server rechecks the role on every request. */
export interface UserAdminClient {
  listUsers: (
    query: { start: number },
    options?: RequestOptions,
  ) => Promise<{ users: TenantUser[]; hasNext: boolean }>;
  getUser: (name: string, options?: RequestOptions) => Promise<UserRecord>;
  listRoleProfiles: (options?: RequestOptions) => Promise<string[]>;
  getRoleProfile: (
    name: string,
    options?: RequestOptions,
  ) => Promise<{ name: string; roles: string[] }>;
  /** The preview only reads. The returned digest confirms the send request. */
  previewInvite: (input: InviteInput, options?: RequestOptions) => Promise<InvitePreview>;
  sendInvite: (input: InviteInput, digest: string, options?: RequestOptions) => Promise<void>;
  setRoleProfiles: (
    user: string,
    roleProfiles: string[],
    options?: RequestOptions,
  ) => Promise<{ roleProfiles: string[]; roles: string[] }>;
}
export type { AiConnectionListing };
/**
 * Role and permission endpoints of the administration page. The shared client unwraps the response.
 * The page checks fields with the `../contracts` parsers.
 * The server rechecks permission on every request.
 */
export interface AdminClient {
  listRoles: (options: RequestOptions) => Promise<unknown>;
  listRolePermissions: (doctype: string, options: RequestOptions) => Promise<unknown>;
  setRolePermission: (
    body: {
      doctype: string;
      role: string;
      permlevel: number;
      permissions: Record<string, boolean>;
    },
    options: RequestOptions,
  ) => Promise<unknown>;
  listPermissionLogs: (
    query: { start: number; page_length: number },
    options: RequestOptions,
  ) => Promise<unknown>;
  listUserPermissions: (options: RequestOptions) => Promise<unknown>;
  createUserPermission: (
    values: Record<string, string | number>,
    options: RequestOptions,
  ) => Promise<unknown>;
  deleteUserPermission: (name: string, options: RequestOptions) => Promise<unknown>;
  listAccessRules: (options: RequestOptions) => Promise<unknown>;
  createAccessRule: (
    values: Record<string, string | number>,
    options: RequestOptions,
  ) => Promise<unknown>;
  /**
   * Frappe link search (`frappe.desk.search.search_link`, CW-P66). The server returns only the
   * records this account may read. It answers 403 when the account cannot read the type.
   * The page checks the rows with `parseLinkOptions`.
   */
  searchLink: (
    query: { doctype: string; txt: string },
    options: RequestOptions,
  ) => Promise<unknown>;
}
/** Linked account endpoints. The shared client checks responses against the contract. */
export interface LinkedAccountsClient {
  listLinkedAccounts: (options: RequestOptions) => Promise<LinkedAccounts>;
  /** Removes a platform link. On the last sign-in method it returns 409 `LastSignInMethod`. */
  unlinkAccount: (provider: string, options: RequestOptions) => Promise<LinkedAccounts>;
}
/** Provider endpoints used by the page. The shared client checks responses against the contract. */
export interface AiProviderClient {
  listProviderCatalog: (options: RequestOptions) => Promise<ProviderCatalog>;
  /** Rows are raw records. The page reads only known fields. The password field is not fetched. */
  listAiConnections: (options: RequestOptions) => Promise<AiConnectionListing>;
  saveProviderConnection: (
    input: ConnectionInput,
    options: RequestOptions,
  ) => Promise<SavedConnection>;
  checkProviderConnection: (api: string, options: RequestOptions) => Promise<ConnectionCheck>;
}
export interface ModuleEnvironment {
  tenant: string;
  user: string;
  mode: 'example' | 'live';
  locale?: 'en' | 'tr';
  /**
   * Full BCP 47 language tag of the active UI language (such as `de-DE` or `ru-RU`).
   * Without it the page uses the app's locale tag; `locale` above selects the module text catalogue.
   */
  languageTag?: string;
  client?: ModuleClient;
  /** Account-scoped shared client of the public entry `atonota-web/client` (CW-P82). */
  sdk?: ModuleSdk;
  profile?: { fullName: string; roles: readonly string[]; truncated?: boolean };
  /** Realm URL comes from validated auth configuration, never from an arbitrary query string. */
  identityRealmUrl?: string;
  accountSecurityUrl?: string;
  siteManagerOrigin?: string;
  /** Only a trusted server state, never a URL query or local success guess. */
  accountDeletionStatus?: unknown;
  /** Refreshes the shell navigation menu without reloading the browser page. */
  refreshNavigation?: () => void;
  /** Optional realtime channel for real server job events. */
  realtime?: Pick<Realtime, 'onAgentJob'>;
}
export function ModuleProvider({
  value,
  children,
}: {
  value: ModuleEnvironment;
  children: ReactNode;
}) {
  // Account changes discard all drafts, approvals and in-flight results together.
  return (
    <ModuleContext.Provider value={value}>
      <Fragment key={JSON.stringify([value.tenant, value.user, value.mode])}>{children}</Fragment>
    </ModuleContext.Provider>
  );
}
