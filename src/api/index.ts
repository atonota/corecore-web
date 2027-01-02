// This folder is owned by the `api-client` task.
export { createApiClient } from './client';
export { appendUnique, createLatestRequest, scopedKey } from './request-order';
export type { LatestTicket } from './request-order';
export type {
  ApiClient,
  ApiClientDeps,
  DocTypeResult,
  DocumentRequest,
  DocumentResponse,
  JsonRpcRequest,
  RequestOptions,
  UploadedFile,
  UploadFileRequest,
} from './client';
export { readApiConfig, DEFAULT_IDP_REALM, DEFAULT_IDP_URL } from './config';
export type { ApiConfig, ApiEnv } from './config';
export { createCsrfStore, readCsrfFromDocument } from './csrf';
export type { CsrfStore } from './csrf';
export { ApiError, toApiError, userMessage } from './errors';
export {
  IDEMPOTENCY_HEADER,
  KEY_MAX_AGE_MS,
  createIdempotentRunner,
  createKeyStore,
  idempotencyKeyName,
  isNotOlder,
} from './idempotency';
export type { ActionOutcome, IdempotentRunner, KeyStore, StoredKey } from './idempotency';
export type { ApiErrorKind, MessageLocale } from './errors';
export type {
  ApprovalOutcome,
  Bootstrap,
  CompletionRequest,
  CompletionResult,
  ComponentHelp,
  DocTypeMeta,
  FieldHelp,
  LoginUrl,
  LogoutUrl,
  Proposal,
} from './guards';
export { createAgentRequest } from './ai-agent';
export type {
  AgentCallbacks,
  AgentDeps,
  AgentInput,
  AssistantReply,
  ChatMessage,
  ConfirmBlock,
  UiBlock,
} from './ai-agent';
export type { McpResult } from './client';
export type {
  ExplainPermissionQuery,
  FieldHelpQuery,
  PermissionLogQuery,
  RolePermissionChange,
} from './client';
export type { AccessScope, AccessSummary, PermissionExplanation, PermissionType } from './guards';
export { pressAccountDeletionUrl, readSiteManagerConfig } from './press';
export type { SiteManagerConfig, SiteManagerEnv } from './press';
export type { Installation, InstallationPage, Revoked } from './guards';
export type { TranslationReportAnswer, TranslationReportRequest } from './guards';
export { PROVIDER_ALIAS_PATTERN, isProviderAlias } from './guards';
export type { LinkedAccounts, LinkedProvider, LoginClient, LoginProvider } from './login-client';
export type {
  DocumentFilters,
  DocumentListQuery,
  DocumentPage,
  FilterOperator,
  FilterScalar,
} from './document-api';
export type { GroupSummary, GroupSummaryFilters, GroupSummaryQuery } from './group-summary';
export type {
  ConnectionCheck,
  ConnectionInput,
  ConnectionStatus,
  ProviderCatalog,
  ProviderDefinition,
  ProviderFieldDefinition,
  SavedConnection,
  AiConnectionListing,
  ProviderClient,
} from './provider-client';
// Reseller client types. The code is in a separate chunk: `reseller-client.ts` is downloaded only on the Customers page.
export type {
  CustomerRequest,
  CustomerRequestInput,
  CustomerStatus,
  ResellerCustomer,
} from './reseller-client';
export { VALIDATION_ERROR_TYPES, frappeErrorDetails, readServerMessages } from './frappe-errors';
export type { ErrorScreen, FrappeErrorDetails } from './frappe-errors';
export { createRealtime, realtimeOptions } from './realtime';
export type {
  AgentJobUpdate,
  DocUpdate,
  Realtime,
  RealtimeOptions,
  RealtimeSocket,
} from './realtime';
export { frappeKeys, keysToInvalidate } from './query-keys';
export type { InvalidationEvent, QueryScope } from './query-keys';
export {
  READY_BLOCK_SOURCES,
  createWorkspaceBlockClient,
  newLayoutBlock,
} from './workspace-blocks';
export type {
  LayoutBlock,
  ReadyBlock,
  ReadyBlockKind,
  WorkspaceBlockClient,
  WorkspaceLayout,
} from './workspace-blocks';
