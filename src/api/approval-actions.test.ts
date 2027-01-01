// CW-P208: approve and send-back through Frappe's built-in apply_workflow and add_comment.
import { describe, expect, it, vi } from 'vitest';

import { approvePending, sendBackPending, type PendingApproval } from './approvals';
import type { DocumentRequest, DocumentResponse } from './client';
import { ApiError } from './errors';

const APPLY = '/api/method/frappe.model.workflow.apply_workflow';
const COMMENT = '/api/method/frappe.desk.form.utils.add_comment';
const AUTHOR = { email: 'approver@example.test', name: 'Örnek Kişi' };

const leave: PendingApproval = {
  module: 'HR',
  reference_doctype: 'Leave Application',
  reference_name: 'HR-LAP-0001',
  step: 'Pending',
  actions: ['Approve', 'Send Back'],
  requested_by: 'requester@example.test',
  requested_at: '2026-12-28 09:00:00',
  waiting_seconds: 60,
};

const ok = (body: unknown): DocumentResponse => ({ ok: true, status: 200, etag: undefined, body });
const fail = (kind: ApiError['kind'], status: number): DocumentResponse => ({
  ok: false,
  error: new ApiError({ kind, status }),
  body: undefined,
});

function fakeApi(...replies: (DocumentResponse | Error)[]) {
  const requestDocument = vi.fn((request: DocumentRequest): Promise<DocumentResponse> => {
    void request;
    const reply = replies.shift();
    if (reply === undefined) throw new Error('unexpected request');
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  });
  return { requestDocument };
}

const approvedDoc = { message: { doctype: 'Leave Application', workflow_state: 'Approved' } };

describe('approvePending', () => {
  it('calls apply_workflow with the record and action and reports done', async () => {
    const api = fakeApi(ok(approvedDoc));
    await expect(approvePending(api, leave, 'Approve')).resolves.toEqual({ kind: 'done' });
    expect(api.requestDocument).toHaveBeenCalledTimes(1);
    expect(api.requestDocument.mock.calls[0]?.[0]).toMatchObject({
      method: 'POST',
      path: APPLY,
      body: { doc: { doctype: 'Leave Application', name: 'HR-LAP-0001' }, action: 'Approve' },
    });
  });

  it('417 returns a state changed result', async () => {
    const api = fakeApi(fail('invalid_request', 417));
    await expect(approvePending(api, leave, 'Approve')).resolves.toEqual({
      kind: 'state_changed',
    });
  });

  it.each([
    ['network error', new ApiError({ kind: 'network', status: 0 })],
    ['timeout', new ApiError({ kind: 'timeout', status: 0 })],
    ['500', fail('unknown', 500)],
    ['503', fail('unavailable', 503)],
    ['200 without a document', ok({ message: null })],
  ])('%s returns unknown and never done', async (_label, reply) => {
    const api = fakeApi(reply);
    const result = await approvePending(api, leave, 'Approve');
    expect(result).toEqual({ kind: 'unknown' });
    expect(result.kind).not.toBe('done');
  });

  it('403 returns refused with the error', async () => {
    const api = fakeApi(fail('forbidden', 403));
    await expect(approvePending(api, leave, 'Approve')).resolves.toMatchObject({
      kind: 'refused',
      error: { kind: 'forbidden' },
    });
  });
});

describe('sendBackPending', () => {
  it.each(['', '   '])('sends no request without a reason (%j)', async (reason) => {
    const api = fakeApi();
    await expect(sendBackPending(api, leave, 'Send Back', reason, AUTHOR)).resolves.toEqual({
      kind: 'reason_required',
    });
    expect(api.requestDocument).not.toHaveBeenCalled();
  });

  it('saves the reason with add_comment before apply_workflow', async () => {
    const api = fakeApi(ok({ message: { name: 'c1' } }), ok(approvedDoc));
    await expect(
      sendBackPending(api, leave, 'Send Back', '  Missing dates  ', AUTHOR),
    ).resolves.toEqual({ kind: 'done' });
    const [first, second] = api.requestDocument.mock.calls.map(([request]) => request);
    expect(first).toMatchObject({
      method: 'POST',
      path: COMMENT,
      body: {
        reference_doctype: 'Leave Application',
        reference_name: 'HR-LAP-0001',
        content: 'Missing dates',
        comment_email: AUTHOR.email,
        comment_by: AUTHOR.name,
      },
    });
    expect(second).toMatchObject({ method: 'POST', path: APPLY, body: { action: 'Send Back' } });
  });

  it('does not apply the workflow when the comment result is unknown', async () => {
    const api = fakeApi(fail('unknown', 502));
    await expect(
      sendBackPending(api, leave, 'Send Back', 'Missing dates', AUTHOR),
    ).resolves.toEqual({ kind: 'unknown' });
    expect(api.requestDocument).toHaveBeenCalledTimes(1);
  });

  it('417 on apply_workflow after the comment returns state changed', async () => {
    const api = fakeApi(ok({ message: { name: 'c1' } }), fail('invalid_request', 417));
    await expect(
      sendBackPending(api, leave, 'Send Back', 'Missing dates', AUTHOR),
    ).resolves.toEqual({ kind: 'state_changed' });
  });
});
