import type { PhoneDisplayStyle, ServerNameOrder } from '@/app/locale/international';

export type RecordLocale = 'tr' | 'en';

/** DocType a prefilled value came from, for example `Employee`. */
export type PrefillSource = string;

/** A value a host can place in a new record field. Null leaves the field empty. */
export type PrefillValue = string | number | null;

/**
 * Defaults a host adapter supplies for a new record. The record view owns this shape. It is not
 * bound to any backend endpoint.
 */
export interface NewRecordContext {
  /** Field name to value. A listed field with a null value is cleared. */
  values: Readonly<Record<string, PrefillValue>>;
  /** Field name to source DocType. A value without a source is not filled. */
  sources: Readonly<Record<string, PrefillSource | null>>;
  /** Fields the user must not edit, for example a calculated balance. */
  readOnly?: readonly string[] | undefined;
}

export type Sensitivity = 'standard' | 'restricted';

export type ConditionScope = 'doc' | 'parent';

export type TruthConditionOperator = 'truthy' | 'falsy';

export type ScalarComparisonOperator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte';

export type ConditionOperator = TruthConditionOperator | ScalarComparisonOperator;

export type ScalarConditionValue = string | number | boolean | null;

export type FieldCondition =
  | {
      scope: ConditionScope;
      field: string;
      op: TruthConditionOperator;
    }
  | {
      scope: ConditionScope;
      field: string;
      op: ScalarComparisonOperator;
      value: ScalarConditionValue;
    };

export type UnsupportedConditionKind =
  'depends_on' | 'mandatory_depends_on' | 'read_only_depends_on' | 'collapsible_depends_on';

export interface SelectChoice {
  value: string;
  label: string;
}

export interface DocField {
  fieldname: string;
  link_filters?: LinkSearchParams['filters'];
  fieldtype: string;
  read_only: boolean;
  component: string | null;
  sensitivity: Sensitivity;
  label?: string | null | undefined;
  description?: string | null | undefined;
  options?: string | null | undefined;
  default?: string | null | undefined;
  reqd?: boolean | undefined;
  hidden?: boolean | undefined;
  permlevel?: number | null | undefined;
  depends_on?: FieldCondition | undefined;
  mandatory_depends_on?: FieldCondition | undefined;
  read_only_depends_on?: FieldCondition | undefined;
  fetch_from?: string | null | undefined;
  fetch_if_empty?: boolean | undefined;
  set_only_once?: boolean | undefined;
  unique?: boolean | undefined;
  in_list_view?: boolean | undefined;
  in_standard_filter?: boolean | undefined;
  precision?: string | null | undefined;
  length?: number | null | undefined;
  non_negative?: boolean | undefined;
  collapsible?: boolean | undefined;
  collapsible_depends_on?: FieldCondition | undefined;
  unsupported_conditions?: readonly UnsupportedConditionKind[] | undefined;
  choices?: readonly SelectChoice[] | undefined;
}

/**
 * Request to open the assistant panel. The form only emits this event. It does not change the
 * field value. Once the user approves, the suggestion is written to the field as a separate change.
 */
export interface RecordAssistRequest {
  doctype: string;
  fieldname: string;
  label: string;
  value: string;
}

export interface DocTypeSchema {
  name: string;
  module: string | null;
  fields: readonly DocField[];
  title_field: string | null;
  search_fields: string;
  sort_field: string | null;
  sensitivity: Sensitivity;
  /** Fields the DocType hides from a support share (CW-P41). Their values are never shared. */
  support_mask_fields?: readonly string[] | undefined;
  /** True when records of this type are submitted, cancelled and amended (docstatus). */
  is_submittable?: boolean | undefined;
}

export interface DocTypeMeta {
  schema: DocTypeSchema;
  meta_hash: string;
  perm_version: string;
  child_tables: Readonly<Record<string, DocTypeSchema>>;
  catalog_version: number;
  mobile_cache_allowed: boolean;
  truncated?: true | undefined;
}

export interface SiteFormatting {
  time_zone?: string | null | undefined;
  currency?: string | null | undefined;
  number_format?: string | null | undefined;
  rounding_method?: string | null | undefined;
  region?: string | null | undefined;
  country_code?: string | null | undefined;
  name_order?: ServerNameOrder | null | undefined;
  phone_format?: PhoneDisplayStyle | 'local' | null | undefined;
}

export interface RecordDocument {
  name: string;
  modified?: string | undefined;
  docstatus?: 0 | 1 | 2 | undefined;
  [key: string]: unknown;
}

/**
 * Record type for a doctype. No browser contract publishes document schemas today, so every
 * doctype uses runtime metadata properties.
 */
export type DocumentFor<_D extends string> = RecordDocument;

export interface LinkOption {
  value: string;
  label?: string | undefined;
  description?: string | undefined;
}

export interface LinkSearchParams {
  doctype: string;
  txt: string;
  pageLength?: number | undefined;
  referenceDoctype?: string | undefined;
  linkFieldname?: string | undefined;
  filters?: Readonly<Record<string, unknown>> | readonly (readonly unknown[])[] | undefined;
  signal?: AbortSignal | undefined;
}

export type RecordErrorCode =
  | 'unauthorized'
  | 'session_expired'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'rate_limited'
  | 'truncated_meta'
  | 'network'
  | 'invalid_response'
  | 'server_error';

/**
 * Discriminated union for single-record screen state (TS-7, RE-6).
 */
export type RecordScreenState =
  | { status: 'loading' }
  | { status: 'empty'; reason?: 'no_record' | 'not_found' | undefined }
  | { status: 'unauthorized'; reason: 'permission_denied' | 'session_expired' }
  | { status: 'error'; message: string; code: RecordErrorCode }
  | {
      status: 'ready';
      meta: DocTypeMeta;
      record: RecordDocument;
      prefillSources?: Readonly<Record<string, PrefillSource>> | undefined;
    };

export interface RecordConflictInfo {
  message: string;
  attemptedModified: string;
  latestRecord?: RecordDocument | undefined;
}

export interface RecordNavigatorProps {
  currentIndex: number;
  totalCount: number;
  locale?: RecordLocale | undefined;
  disabled?: boolean | undefined;
  hasUnsavedChanges?: boolean | undefined;
  onNavigate?: ((nextIndex: number) => void) | undefined;
}

export interface GetDocTypeMetaParams {
  doctype: string;
  language?: string | undefined;
  etag?: string | undefined;
  signal?: AbortSignal | undefined;
}

export interface GetRecordParams {
  doctype: string;
  name: string;
  signal?: AbortSignal | undefined;
}

export interface SaveRecordParams {
  doctype: string;
  name?: string | undefined;
  modified?: string | undefined;
  data: Readonly<Record<string, unknown>>;
  signal?: AbortSignal | undefined;
}

export interface SubmitRecordParams {
  doctype: string;
  /** The saved record as last read. The server checks its `modified` value first. */
  record: RecordDocument;
  signal?: AbortSignal | undefined;
}

export interface CancelRecordParams {
  doctype: string;
  /** The submitted record as last read. The server checks its `modified` value first. */
  record: RecordDocument;
  signal?: AbortSignal | undefined;
}

export interface RunDocActionParams {
  doctype: string;
  name: string;
  action: string;
  modified: string;
  signal?: AbortSignal | undefined;
}

/** A permitted module action from the server notice (CW-P188). `run` reads the notice again first. */
export interface RecordModuleAction {
  module: string;
  name: string;
  title: string;
  run: (names: readonly string[], options?: { signal?: AbortSignal }) => Promise<unknown>;
}

export interface RecordDataAdapter {
  /** Optional. Permitted module actions for a saved record. Without it the record menu is hidden. */
  listRecordActions?:
    | ((
        doctype: string,
        placement: 'record',
        options: { signal: AbortSignal },
      ) => Promise<readonly RecordModuleAction[]>)
    | undefined;
  /** Optional. A host adapter may supply defaults for a new record of any doctype. */
  getNewRecordContext?:
    | ((params: {
        doctype: string;
        signal?: AbortSignal | undefined;
      }) => Promise<NewRecordContext | undefined>)
    | undefined;
  getDocTypeMeta: (params: GetDocTypeMetaParams) => Promise<DocTypeMeta>;
  getRecord: (params: GetRecordParams) => Promise<RecordDocument>;
  saveRecord: (params: SaveRecordParams) => Promise<RecordDocument>;
  searchLink: (params: LinkSearchParams) => Promise<readonly LinkOption[]>;
  runDocAction?: ((params: RunDocActionParams) => Promise<RecordDocument | undefined>) | undefined;
  uploadFile?:
    ((params: { file: File; doctype: string; fieldname: string }) => Promise<string>) | undefined;
  /** Submits a saved draft (docstatus 0 to 1). */
  submitRecord?: ((params: SubmitRecordParams) => Promise<RecordDocument>) | undefined;
  /** Cancels a submitted record (docstatus 1 to 2). */
  cancelRecord?: ((params: CancelRecordParams) => Promise<RecordDocument>) | undefined;
}
