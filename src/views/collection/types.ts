export type ViewType = 'table' | 'kanban' | 'pivot' | 'report' | 'gantt' | 'timesheet' | 'calendar';
export type Scalar = string | number | boolean | null;
export interface CollectionRow {
  name: string;
  [field: string]: Scalar;
}
export type Sensitivity = 'standard' | 'restricted';
export interface CollectionField {
  sensitivity: Sensitivity;
  fieldname: string;
  fieldtype: string;
  label: string;
  component: string | null;
  choices: { value: string; label: string }[];
  filterable: boolean;
  /** The value is the name of a record type or a role. The cell shows its display name. */
  nameOf?: 'DocType' | 'Role';
  /** Frappe permission level. A field above level 0 is masked in a support share (CW-P41). */
  permlevel?: number;
}
/** Effective view declarations supplied by the module for this record type. */
type CollectionViews = Partial<
  Record<
    ViewType,
    {
      providerAvailable?: boolean;
      allowed?: boolean;
    }
  >
>;
export interface CollectionDefinition {
  label: string;
  sensitivity: Sensitivity;
  doctype: string;
  columns: CollectionField[];
  titleField: string;
  /** Fields the DocType hides from a support share (`support_mask_fields`, CW-P41). */
  supportMaskFields?: readonly string[];
  groupField?: string;
  startField?: string;
  endField?: string;
  durationField?: string;
  /** Effective module view declarations, or views the readable schema can fill (`withSchemaViews`). */
  views?: CollectionViews | readonly ViewType[];
}
export interface ViewRoles {
  views?: CollectionViews;
  label?: string;
  groupField?: string;
  startField?: string;
  endField?: string;
  durationField?: string;
}
export interface CollectionQuery {
  view: ViewType;
  page: number;
  size: number;
  search: string;
  sort: string;
  direction: 'asc' | 'desc';
  filter: string;
  value: string;
  /** The id of the selected saved view. If there is no selection, it is an empty string. */
  saved: string;
  /** Date range on the start field (`YYYY-MM-DD`). `readQuery` always sets it. */
  from?: string;
  to?: string;
}
/** A saved view selects the list's filter and sort together. */
export interface SavedView {
  id: string;
  label: string;
  query: Partial<Pick<CollectionQuery, 'search' | 'sort' | 'direction' | 'filter' | 'value'>>;
}
export interface ListRequest {
  doctype: string;
  fields: string[];
  filters: [string, '=' | 'like' | '>=' | '<=', string][];
  order_by: string;
  limit_start: number;
  limit_page_length: number;
}
/** Frappe gives no total count. Only `hasNextPage` tells whether a next page exists. */
export interface CollectionPage {
  data: CollectionRow[];
  hasNextPage: boolean;
}
/** List source. In production, `createApiSource` connects to the shared `listDocuments` client. */
export interface CollectionSource {
  list: (request: ListRequest, signal: AbortSignal) => Promise<unknown>;
  /**
   * Deletes one record on the server. The server checks the delete permission.
   * If missing, the list offers no delete action.
   */
  remove?: (doctype: string, name: string, signal: AbortSignal) => Promise<void>;
}
/** The `platform_core.api.collection.group_summary` request. It has no page limit. */
export interface GroupSummaryRequest {
  doctype: string;
  groupBy: string;
  filters: ListRequest['filters'];
  aggregate?: { op: 'sum' | 'avg'; field: string };
  limit: number;
}
export interface GroupSummaryGroup {
  value: Scalar;
  count: number;
  aggregate?: number | null;
}
export interface GroupSummary {
  groups: GroupSummaryGroup[];
  /** The count of all readable records that match the filter. */
  totalCount: number;
  /** True if groups were dropped because of the group limit. */
  truncated: boolean;
}
/** Summary source. It will use the typed `group_summary` client once that reaches `main`. */
export interface CollectionSummarySource {
  groupSummary: (request: GroupSummaryRequest, signal: AbortSignal) => Promise<unknown>;
}
export type SummaryState =
  | { status: 'off' | 'loading' | 'error' | 'unauthorized' }
  | { status: 'ready'; summary: GroupSummary };
export interface ViewProps {
  definition: CollectionDefinition;
  /** Title shown instead of `definition.label`. */
  title?: string | undefined;
  rows: CollectionRow[];
  summary?: SummaryState;
}
export class CollectionError extends Error {
  constructor(
    public readonly kind: 'error' | 'unauthorized',
    message: string,
  ) {
    super(message);
    this.name = 'CollectionError';
  }
}
