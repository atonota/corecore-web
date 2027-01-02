// Pending approvals client (CW-P207).
//
// Contract: `contracts/openapi/platform_core-approvals.openapi.yaml` (atonota/corecore CC-P410).
// The server checks every item for the session user. The client only follows `next_cursor`
// until it is null and does not add to `start`, as the contract asks.
// ApiError comes through the package index like the other module clients. A direct import of
// './errors' split the shared error code into its own chunk and grew the build (CW-P210).
import { ApiError, type ApiClient } from './index';

const PATH = '/api/method/platform_core.pending_approvals.list_pending_approvals';

/** One record that the session user can approve now. */
export interface PendingApproval {
  module: string;
  reference_doctype: string;
  reference_name: string;
  step: string | null;
  actions: string[];
  requested_by: string;
  requested_at: string;
  waiting_seconds: number;
}

interface PendingApprovalPage {
  approvals: PendingApproval[];
  next_cursor: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isPendingApproval(value: unknown): value is PendingApproval {
  return (
    isRecord(value) &&
    typeof value.module === 'string' &&
    typeof value.reference_doctype === 'string' &&
    typeof value.reference_name === 'string' &&
    (value.step === null || typeof value.step === 'string') &&
    Array.isArray(value.actions) &&
    value.actions.every((action) => typeof action === 'string') &&
    typeof value.requested_by === 'string' &&
    typeof value.requested_at === 'string' &&
    typeof value.waiting_seconds === 'number'
  );
}

function isPage(value: unknown): value is PendingApprovalPage {
  return (
    isRecord(value) &&
    Array.isArray(value.approvals) &&
    value.approvals.every(isPendingApproval) &&
    (value.next_cursor === null || typeof value.next_cursor === 'string')
  );
}

/** Reads every page of pending approvals from all modules, oldest request first. */
export async function listPendingApprovals(
  api: Pick<ApiClient, 'requestDocument'>,
  signal?: AbortSignal,
): Promise<PendingApproval[]> {
  const items: PendingApproval[] = [];
  let cursor: string | null = null;
  do {
    const response = await api.requestDocument({
      method: 'GET',
      path: PATH,
      ...(cursor === null ? {} : { query: { cursor } }),
      signal,
    });
    if (!response.ok) throw response.error;
    const page = isRecord(response.body) ? response.body.message : undefined;
    if (!isPage(page)) throw new ApiError({ kind: 'invalid_response', status: response.status });
    items.push(...page.approvals);
    cursor = page.next_cursor;
  } while (cursor !== null);
  return items;
}

// Approve and send back (CW-P208). Both use Frappe's built-in whitelisted methods:
// `frappe.model.workflow.apply_workflow` and `frappe.desk.form.utils.add_comment`.
// Frappe reloads the record and throws WorkflowTransitionError (417) when the action
// is no longer a valid transition, so 417 means someone else changed the state.
const APPLY_WORKFLOW = '/api/method/frappe.model.workflow.apply_workflow';
const ADD_COMMENT = '/api/method/frappe.desk.form.utils.add_comment';

/** Outcome of a workflow action. Only `done` may be shown as success. */
export type WorkflowActionResult =
  | { kind: 'done' }
  | { kind: 'state_changed' }
  | { kind: 'refused'; error: ApiError }
  | { kind: 'reason_required' }
  | { kind: 'unknown' };

/** Author fields that Frappe's add_comment requires. */
export interface CommentAuthor {
  email: string;
  name: string;
}

type DocumentApi = Pick<ApiClient, 'requestDocument'>;

// The server result is unknown on a network error, a timeout or a 5xx response.
function toFailure(error: unknown): WorkflowActionResult {
  if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
    return { kind: 'unknown' };
  }
  if (error.status === 417) return { kind: 'state_changed' };
  return { kind: 'refused', error };
}

async function post(
  api: DocumentApi,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined,
): Promise<WorkflowActionResult> {
  try {
    const response = await api.requestDocument({ method: 'POST', path, body, signal });
    if (!response.ok) return toFailure(response.error);
    const message = isRecord(response.body) ? response.body.message : undefined;
    return isRecord(message) ? { kind: 'done' } : { kind: 'unknown' };
  } catch (error) {
    return toFailure(error);
  }
}

/** Applies a workflow action, for example `Approve`, to a pending record. */
export function approvePending(
  api: DocumentApi,
  item: PendingApproval,
  action: string,
  signal?: AbortSignal,
): Promise<WorkflowActionResult> {
  const doc = { doctype: item.reference_doctype, name: item.reference_name };
  return post(api, APPLY_WORKFLOW, { doc, action }, signal);
}

/**
 * Sends a record back. The reason is saved as a comment first. Without a reason,
 * or when the comment is not saved, no workflow action is applied.
 */
export async function sendBackPending(
  api: DocumentApi,
  item: PendingApproval,
  action: string,
  reason: string,
  author: CommentAuthor,
  signal?: AbortSignal,
): Promise<WorkflowActionResult> {
  const content = reason.trim();
  if (content === '') return { kind: 'reason_required' };
  const comment = await post(
    api,
    ADD_COMMENT,
    {
      reference_doctype: item.reference_doctype,
      reference_name: item.reference_name,
      content,
      comment_email: author.email,
      comment_by: author.name,
    },
    signal,
  );
  if (comment.kind !== 'done') return comment;
  return approvePending(api, item, action, signal);
}
