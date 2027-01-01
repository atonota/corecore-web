// CW-P207: pending approvals client.
// Contract: atonota/corecore `contracts/platform_core-approvals.openapi.yaml` (CC-P410).
import { describe, expect, it, vi } from 'vitest';

import { listPendingApprovals, type PendingApproval } from './approvals';
import type { DocumentRequest, DocumentResponse } from './client';
import { ApiError } from './errors';

const PATH = '/api/method/platform_core.pending_approvals.list_pending_approvals';

function item(module: string, doctype: string, name: string): PendingApproval {
  return {
    module,
    reference_doctype: doctype,
    reference_name: name,
    step: 'Pending',
    actions: ['Approve', 'Reject'],
    requested_by: 'requester@example.test',
    requested_at: '2026-12-28 09:00:00',
    waiting_seconds: 60,
  };
}

function page(approvals: PendingApproval[], nextCursor: string | null) {
  return {
    message: {
      approvals,
      start: 0,
      page_length: 20,
      has_more: nextCursor !== null,
      next_cursor: nextCursor,
    },
  };
}

function fakeApi(bodies: unknown[]) {
  const requestDocument = vi.fn((request: DocumentRequest): Promise<DocumentResponse> => {
    void request;
    const body = bodies.shift();
    return Promise.resolve({ ok: true, status: 200, etag: undefined, body });
  });
  return { requestDocument };
}

describe('listPendingApprovals', () => {
  it('next_cursor ile iki sayfa okur ve iki modülün işlerini döner', async () => {
    const leave = item('HR', 'Leave Application', 'HR-LAP-0001');
    const order = item('Buying', 'Purchase Order', 'PUR-ORD-0001');
    const api = fakeApi([page([leave], 'cursor-2'), page([order], null)]);

    await expect(listPendingApprovals(api)).resolves.toEqual([leave, order]);

    const calls = api.requestDocument.mock.calls.map(([request]) => request);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ method: 'GET', path: PATH });
    expect(calls[0]?.query).toBeUndefined();
    expect(calls[1]).toMatchObject({ method: 'GET', path: PATH, query: { cursor: 'cursor-2' } });
    expect(new Set([leave, order].map((approval) => approval.module))).toEqual(
      new Set(['HR', 'Buying']),
    );
  });

  it('boş sayfada has_more doğruysa okumaya devam eder', async () => {
    const leave = item('HR', 'Leave Application', 'HR-LAP-0002');
    const api = fakeApi([page([], 'cursor-2'), page([leave], null)]);
    await expect(listPendingApprovals(api)).resolves.toEqual([leave]);
  });

  it('sunucu hatasını iletir', async () => {
    const error = new ApiError({ kind: 'forbidden', status: 403 });
    const requestDocument = vi.fn((): Promise<DocumentResponse> =>
      Promise.resolve({ ok: false, error, body: undefined }),
    );
    await expect(listPendingApprovals({ requestDocument })).rejects.toBe(error);
  });

  it('sözleşmeye uymayan yanıtı reddeder', async () => {
    const api = fakeApi([{ message: { approvals: [{ module: 'HR' }], next_cursor: null } }]);
    await expect(listPendingApprovals(api)).rejects.toMatchObject({ kind: 'invalid_response' });
  });
});
