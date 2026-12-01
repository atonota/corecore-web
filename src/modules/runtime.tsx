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
import type { DocTypeMeta } from '../api';
import { ModuleContext } from './context';
import type { ImportFailure, ImportPreview, ImportStatus } from './data-transfer/model';

export interface RequestOptions {
  signal?: AbortSignal;
}
/** Fields the new leave request form sends. */
export interface NewLeaveApplication {
  employee: string;
  leave_type: string;
  from_date: string;
  to_date: string;
  description: string;
}
/** Normalized, schema-checked results from the shared API client. No fetch or session logic lives here. */
export interface ModuleClient {
  getProfile?: (options: RequestOptions) => Promise<unknown>;
  listLeaveApplications?: (
    query: { limit_start: number; limit_page_length: number; order_by: 'modified desc, name asc' },
    options: RequestOptions,
  ) => Promise<unknown>;
  getLeaveApplication?: (name: string, options: RequestOptions) => Promise<unknown>;
  /** Defaults for a new leave request: the signed-in employee, name and balance with their sources. */
  getLeaveRequestContext?: (
    /** `leave_type` asks for the balance of that leave type. Without it the server picks the type. */
    query: { leave_type?: string },
    options: RequestOptions,
  ) => Promise<unknown>;
  /** Leave type names the user can choose. */
  listLeaveTypes?: (options: RequestOptions) => Promise<string[]>;
  /** Creates a leave request. The server checks permission and dates. */
  createLeaveApplication?: (body: NewLeaveApplication, options: RequestOptions) => Promise<unknown>;
  approveLeaveApplication?: (
    body: { name: string; version: string },
    options: RequestOptions,
  ) => Promise<unknown>;
  cancelLeaveApplication?: (
    body: { name: string; version: string },
    options: RequestOptions,
  ) => Promise<unknown>;
  explainPermission?: (
    query: {
      doctype: string;
      name: string;
      ptype: 'read' | 'write' | 'create' | 'delete' | 'submit' | 'cancel';
    },
    options: RequestOptions,
  ) => Promise<unknown>;
  /** G-62 ve G-98: rol, izin satırı, kullanıcı izni, erişim kuralı ve değişiklik kaydı uçları. */
  admin?: AdminClient;
  listProposals?: (
    query: { limit: number; start: number },
    options: RequestOptions,
  ) => Promise<unknown>;
  getProposal?: (id: string, options: RequestOptions) => Promise<unknown>;
  approveProposal?: (id: string, digest: string, options: RequestOptions) => Promise<unknown>;
  rejectProposal?: (id: string, options: RequestOptions) => Promise<unknown>;
  /**
   * AtonotA Login bağlı hesap istemcisini yükler (G-160). İstemci kodu ilk yüke girmez;
   * yalnız hesap sayfasının "Bağlı hesaplar" bölümü çağırınca iner.
   */
  linkedAccounts?: () => Promise<LinkedAccountsClient>;
  /**
   * Yapay zekâ sağlayıcı istemcisini yükler: katalog, bağlantı listesi, kayıt ve deneme.
   * İstemci kodu ilk yüke girmez; yalnız "Yapay zekâ sağlayıcıları" sayfası çağırınca iner.
   */
  aiProviders?: () => Promise<AiProviderClient>;
  /**
   * Kayıt formunun istek yolu (G-97). Ayar sayfaları formu `RecordView` ile türün şemasından çizer.
   * İstek oturumun ortak API istemcisinden geçer. Yetkiyi sunucu her istekte denetler.
   */
  records?: Pick<ApiClient, 'frappeDocument'>;
  /**
   * Bayi istemcisini yükler (G-169, G-170). İstemci kodu ilk yüke girmez;
   * yalnız "Müşteriler" sayfası çağırınca iner.
   */
  resellers?: () => Promise<ResellerClient>;
  /**
   * Kullanıcı yönetimi istemcisini yükler (G-98): kullanıcı listesi, davet ve rol profili.
   * İstemci kodu ilk yüke girmez; yalnız "Yönetim" sayfası çağırınca iner.
   */
  userAdmin?: () => Promise<UserAdminClient>;
  /**
   * Veri aktarımı istemcisini yükler (G-97 parça 3): içe aktarım, dışa aktarım ve KVKK talebi.
   * İstemci kodu ilk yüke girmez; yalnız "Veri aktarımı" sayfası çağırınca iner.
   */
  dataTransfer?: () => Promise<DataTransferClient>;
}
/**
 * Veri aktarımı uçları (G-97 parça 3). Yetkiyi her istekte sunucu denetler.
 * İçe aktarım Frappe'nin `Data Import` belgesiyle yapılır.
 */
export interface DataTransferClient {
  /** İçe ya da dışa aktarılabilecek kayıt türleri. Liste yetkisi yoksa sunucu 403 döner. */
  listDoctypes: (purpose: 'import' | 'export', options: RequestOptions) => Promise<string[]>;
  /** Sunucunun kullanıcıya göre süzdüğü tanım. Yalnız okunabilir alanlar gelir. */
  getMeta: (doctype: string, options: RequestOptions) => Promise<DocTypeMeta>;
  listRows: (
    doctype: string,
    fields: string[],
    options: RequestOptions,
  ) => Promise<{ rows: Record<string, unknown>[]; truncated: boolean }>;
  /** Aktarım kaydını açar, dosyayı ekler ve Frappe önizlemesini döner. */
  prepareImport: (
    doctype: string,
    file: File,
    options: RequestOptions,
  ) => Promise<{ name: string; preview: ImportPreview }>;
  /** Eşlemeyi kaydeder ve aktarımı başlatır. Sütun sırası anahtardır; `null` "aktarma" demektir. */
  startImport: (
    name: string,
    map: Record<number, string | null>,
    options: RequestOptions,
  ) => Promise<void>;
  importResult: (
    name: string,
    options: RequestOptions,
  ) => Promise<{ status: ImportStatus; failures: ImportFailure[] }>;
  /** Oturumdaki kullanıcı için KVKK kişisel veri indirme talebi açar. */
  requestPersonalData: (user: string, options: RequestOptions) => Promise<{ name: string }>;
}
/** Bayi uçları. Ortak istemci yanıtları sözleşmeyle denetler. Yetkiyi sunucu denetler. */
export interface ResellerClient {
  listCustomers: (options: RequestOptions) => Promise<ResellerCustomer[]>;
  customerStatus: (tenant: string, options: RequestOptions) => Promise<CustomerStatus>;
  requestCustomer: (
    input: CustomerRequestInput,
    options: RequestOptions,
  ) => Promise<CustomerRequest>;
}
/** Kiracının bir kullanıcısı. Ad, Frappe kullanıcı kimliğidir (e-posta). */
export interface TenantUser {
  name: string;
  fullName: string;
  enabled: boolean;
  lastLogin: string | null;
}
/** Rol profili ve roller sunucu bu alanları gizlerse yoktur. Boş liste "profil yok" demektir. */
export interface UserRecord extends TenantUser {
  roleProfiles?: string[];
  roles?: string[];
}
export interface InviteInput {
  email: string;
  firstName: string;
  lastName: string;
}
export interface InvitePreview {
  digest: string;
  operations: { operation: string; target?: string; destructive: boolean }[];
}
/** Kullanıcı yönetimi uçları. Sunucu her istekte rolü yeniden denetler. */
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
  /** Önizleme yalnız okur. Dönen özet, gönderme isteğinin onayıdır. */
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
 * Yönetim sayfasının rol ve yetki uçları. Ortak istemci yanıtı açar. Sayfa alanları
 * `../contracts` ayrıştırıcılarıyla denetler. Sunucu her istekte yetkiyi yeniden denetler.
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
}
/** Bağlı hesap uçları. Ortak istemci yanıtları sözleşmeyle denetler. */
export interface LinkedAccountsClient {
  listLinkedAccounts: (options: RequestOptions) => Promise<LinkedAccounts>;
  /** Bir platform bağını kaldırır. Son giriş yolunda sunucu 409 `LastSignInMethod` döner. */
  unlinkAccount: (provider: string, options: RequestOptions) => Promise<LinkedAccounts>;
}
/** Sayfanın kullandığı sağlayıcı uçları. Ortak istemci yanıtları sözleşmeyle denetler. */
export interface AiProviderClient {
  listProviderCatalog: (options: RequestOptions) => Promise<ProviderCatalog>;
  /** Satırlar ham kayıttır. Sayfa yalnız bilinen alanları okur. Parola alanı istenmez. */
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
  client?: ModuleClient;
  profile?: { fullName: string; roles: readonly string[]; truncated?: boolean };
  /** Realm URL comes from validated auth configuration, never from an arbitrary query string. */
  identityRealmUrl?: string;
  accountSecurityUrl?: string;
  pressOrigin?: string;
  /** Only a trusted server state, never a URL query or local success guess. */
  accountDeletionStatus?: unknown;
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
