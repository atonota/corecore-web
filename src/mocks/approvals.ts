// Mock pending approvals server (CW-P83 part 3).
// Contract: `contracts/openapi/platform_core-approvals.openapi.yaml` (CC-P410) for the list, and
// Frappe's built-in `apply_workflow` and `add_comment` for the actions. Frappe answers 417
// (WorkflowTransitionError) when the action is no longer a transition of the current state.
import { http, type JsonBodyType } from 'msw';

import type { PendingApproval } from '@/api/approvals';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
type Message = (body: JsonBodyType) => Response;
type ApiError = (status: number, excType: string) => Response;

const LIST = '*/api/method/platform_core.pending_approvals.list_pending_approvals';
const APPLY = '*/api/method/frappe.model.workflow.apply_workflow';
const COMMENT = '*/api/method/frappe.desk.form.utils.add_comment';
const PAGE_LENGTH = 2;

function item(
  module: string,
  reference_doctype: string,
  reference_name: string,
  requested_at: string,
): PendingApproval {
  return {
    module,
    reference_doctype,
    reference_name,
    step: 'Pending Approval',
    actions: ['Approve', 'Send Back'],
    requested_by: 'requester@example.test',
    requested_at,
    waiting_seconds: 3600,
  };
}

/** Pending items from two modules, oldest first. The expense claim was approved by someone else. */
const samplePending = (): PendingApproval[] => [
  item('HR', 'Expense Claim', 'HR-EXP-2026-00003', '2026-12-28 08:15:00'),
  item('HR', 'Leave Application', 'HR-LAP-2026-00014', '2026-12-29 09:30:00'),
  item('Accounts', 'Purchase Invoice', 'ACC-PINV-2026-00021', '2026-12-30 14:05:00'),
];

export const approvalsMockState = {
  pending: samplePending(),
  /** Records another user approved after the list was read. They are still on the stale list. */
  approvedElsewhere: new Set(['HR-EXP-2026-00003']),
  applied: [] as { doctype: string; name: string; action: string }[],
  comments: [] as { reference_name: string; content: string }[],
};

export function resetApprovalsState(pending = samplePending()): void {
  approvalsMockState.pending = pending;
  approvalsMockState.approvedElsewhere = new Set(['HR-EXP-2026-00003']);
  approvalsMockState.applied = [];
  approvalsMockState.comments = [];
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function readDoc(value: unknown): { doctype: string; name: string } {
  // Frappe accepts the document as an object or as a JSON string.
  let doc: unknown = value;
  if (typeof value === 'string') {
    try {
      doc = JSON.parse(value);
    } catch {
      doc = undefined;
    }
  }
  const record = (doc ?? {}) as Record<string, unknown>;
  return { doctype: text(record.doctype), name: text(record.name) };
}

export function approvalsHandlers({
  guard,
  message,
  apiError,
}: {
  guard: Guard;
  message: Message;
  apiError: ApiError;
}) {
  return [
    http.get(LIST, ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const cursor = new URL(request.url).searchParams.get('cursor');
      const start = cursor === null ? 0 : Number(cursor);
      if (!Number.isInteger(start) || start < 0) return apiError(417, 'ValidationError');
      const end = start + PAGE_LENGTH;
      const more = end < approvalsMockState.pending.length;
      return message({
        approvals: approvalsMockState.pending.slice(start, end) as unknown as JsonBodyType,
        start: 0,
        page_length: PAGE_LENGTH,
        has_more: more,
        next_cursor: more ? String(end) : null,
      });
    }),
    http.post(APPLY, async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = ((await request.json()) ?? {}) as Record<string, unknown>;
      const { doctype, name } = readDoc(body.doc);
      const action = text(body.action);
      const state = approvalsMockState;
      if (state.approvedElsewhere.has(name)) {
        // The record moved on: it leaves the list and no second approval is applied.
        state.pending = state.pending.filter((entry) => entry.reference_name !== name);
        return apiError(417, 'WorkflowTransitionError');
      }
      const found = state.pending.find(
        (entry) => entry.reference_doctype === doctype && entry.reference_name === name,
      );
      if (!found) return apiError(404, 'DoesNotExistError');
      if (!found.actions.includes(action)) return apiError(417, 'WorkflowTransitionError');
      state.pending = state.pending.filter((entry) => entry !== found);
      state.applied.push({ doctype, name, action });
      const workflow_state = action === 'Approve' ? 'Approved' : 'Draft';
      return message({ doctype, name, workflow_state });
    }),
    http.post(COMMENT, async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = ((await request.json()) ?? {}) as Record<string, unknown>;
      const reference_name = text(body.reference_name);
      const content = text(body.content).trim();
      if (!text(body.reference_doctype) || !reference_name || !content) {
        return apiError(417, 'ValidationError');
      }
      approvalsMockState.comments.push({ reference_name, content });
      return message({ doctype: 'Comment', comment_type: 'Comment', reference_name, content });
    }),
  ];
}
