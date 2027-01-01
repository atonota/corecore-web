/**
 * CW-P83 part 3: the mock approval server. The product client (`@/api/approvals`) calls it
 * through the real API client, so the tests cover the path the approvals page will use.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';
import { approvePending, listPendingApprovals, sendBackPending } from '@/api/approvals';

import { approvalsMockState } from './approvals';
import { SAMPLE_CSRF_TOKEN } from './fixtures';
import { resetMockState } from './handlers';
import { mockServer } from './node';
import { applyMockScenario } from './scenarios';

const AUTHOR = { email: 'approver@example.test', name: 'Örnek Kişi' };

function client() {
  const csrf = createCsrfStore();
  csrf.set(SAMPLE_CSRF_TOKEN);
  return createApiClient({ config: readApiConfig({}, 'https://kiraci.example.test'), csrf });
}

async function pending() {
  const api = client();
  const items = await listPendingApprovals(api);
  const find = (name: string) => {
    const item = items.find((entry) => entry.reference_name === name);
    if (!item) throw new Error(`missing ${name}`);
    return item;
  };
  return { api, items, find };
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('mock approvals server (CW-P83)', () => {
  it('lists pending approvals from two modules across pages, oldest first', async () => {
    const { items } = await pending();
    expect(new Set(items.map((item) => item.module)).size).toBe(2);
    expect(items.length).toBeGreaterThan(2);
    const times = items.map((item) => item.requested_at);
    expect(times).toEqual([...times].sort());
  });

  it('approve applies the workflow once and removes the item from the list', async () => {
    const { api, find } = await pending();
    const leave = find('HR-LAP-2026-00014');
    await expect(approvePending(api, leave, 'Approve')).resolves.toEqual({ kind: 'done' });
    expect(approvalsMockState.applied).toEqual([
      { doctype: 'Leave Application', name: 'HR-LAP-2026-00014', action: 'Approve' },
    ]);
    const after = await listPendingApprovals(api);
    expect(after.map((item) => item.reference_name)).not.toContain('HR-LAP-2026-00014');
  });

  it('answers 417 for an item another user approved and drops it from the next list', async () => {
    const { api, find } = await pending();
    const claim = find('HR-EXP-2026-00003');
    await expect(approvePending(api, claim, 'Approve')).resolves.toEqual({
      kind: 'state_changed',
    });
    expect(approvalsMockState.applied).toEqual([]);
    const after = await listPendingApprovals(api);
    expect(after.map((item) => item.reference_name)).not.toContain('HR-EXP-2026-00003');
    await expect(approvePending(api, claim, 'Approve')).resolves.toEqual({
      kind: 'state_changed',
    });
    expect(approvalsMockState.applied).toEqual([]);
  });

  it('refuses an action that is not a transition of the item with 417', async () => {
    const { api, find } = await pending();
    const invoice = find('ACC-PINV-2026-00021');
    await expect(approvePending(api, invoice, 'Cancel')).resolves.toEqual({
      kind: 'state_changed',
    });
    expect(approvalsMockState.applied).toEqual([]);
  });

  it('send back saves the reason as a comment before the workflow action', async () => {
    const { api, find } = await pending();
    const invoice = find('ACC-PINV-2026-00021');
    await expect(
      sendBackPending(api, invoice, 'Send Back', '  Tutar eksik.  ', AUTHOR),
    ).resolves.toEqual({ kind: 'done' });
    expect(approvalsMockState.comments).toEqual([
      { reference_name: 'ACC-PINV-2026-00021', content: 'Tutar eksik.' },
    ]);
    expect(approvalsMockState.applied).toEqual([
      { doctype: 'Purchase Invoice', name: 'ACC-PINV-2026-00021', action: 'Send Back' },
    ]);
  });

  it('rejects a workflow action without the CSRF token', async () => {
    const response = await fetch(
      'https://kiraci.example.test/api/method/frappe.model.workflow.apply_workflow',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc: { doctype: 'Leave Application', name: 'HR-LAP-2026-00014' },
          action: 'Approve',
        }),
      },
    );
    expect(response.status).toBe(400);
    expect(approvalsMockState.applied).toEqual([]);
  });

  it('the onay-yok scenario returns an empty list', async () => {
    expect(applyMockScenario('onay-yok')).toBe(true);
    await expect(listPendingApprovals(client())).resolves.toEqual([]);
  });
});
