// CW-P83 parts 4 and 5: the "/approvals" page and its actions. The tests came before the code.
// The list endpoint is `platform_core.pending_approvals.list_pending_approvals` (CC-P410).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfigProvider, theme as antdTheme } from 'antd';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PendingApproval } from '@/api/approvals';
import type { DocumentRequest, DocumentResponse } from '@/api/client';
import { ApiError } from '@/api/errors';
import { LanguageProvider } from '@/app/locale';
import { buildAntdTheme } from '@/design';

import ApprovalsPage from './approvals/Page';
import { moduleRegistrations } from './registry';
import { ModuleProvider, type ModuleClient } from './runtime';

const item = (module: string, doctype: string, name: string): PendingApproval => ({
  module,
  reference_doctype: doctype,
  reference_name: name,
  step: 'Pending Approval',
  actions: ['Approve', 'Send Back'],
  requested_by: 'requester@example.test',
  requested_at: '2026-12-29 09:30:00',
  waiting_seconds: 3600,
});

const twoModules = [
  item('HR', 'Leave Application', 'HR-LAP-2026-00014'),
  item('Accounts', 'Purchase Invoice', 'ACC-PINV-2026-00021'),
];

const APPLY = '/api/method/frappe.model.workflow.apply_workflow';
const COMMENT = '/api/method/frappe.desk.form.utils.add_comment';
const ok = (message: unknown): DocumentResponse => ({
  ok: true,
  status: 200,
  etag: undefined,
  body: { message },
});
const fail = (kind: ApiError['kind'], status: number): DocumentResponse => ({
  ok: false,
  error: new ApiError({ kind, status }),
  body: undefined,
});
const approved = ok({ doctype: 'Leave Application', workflow_state: 'Approved' });

// GET reads the next list (the last one stays); POST takes the next reply.
let requestDocument = vi.fn();
function client(lists: PendingApproval[][], replies: DocumentResponse[] = []): ModuleClient {
  requestDocument = vi.fn((request: DocumentRequest) =>
    Promise.resolve(
      request.method === 'GET'
        ? ok({ approvals: lists.length > 1 ? lists.shift() : lists[0], next_cursor: null })
        : (replies.shift() ?? fail('network', 0)),
    ),
  );
  return { records: { requestDocument } };
}
const posts = (path: string) =>
  requestDocument.mock.calls
    .map(([request]) => request as DocumentRequest)
    .filter((request) => request.path === path);

const theme = buildAntdTheme('light');

function show(
  approvals: PendingApproval[] | PendingApproval[][],
  replies: DocumentResponse[] = [],
  appTheme = theme,
) {
  const lists = (Array.isArray(approvals[0]) ? approvals : [approvals]) as PendingApproval[][];
  return render(
    <LanguageProvider initialLanguage="en-GB">
      <ConfigProvider theme={appTheme}>
        <ModuleProvider
          value={{
            tenant: 'site.example.test',
            user: 'approver@example.test',
            mode: 'example',
            client: client(lists, replies),
          }}
        >
          <ApprovalsPage />
        </ModuleProvider>
      </ConfigProvider>
    </LanguageProvider>,
  );
}

afterEach(cleanup);

describe('CW-P83 approvals page', () => {
  it('is registered at /approvals and its loader returns the page', async () => {
    const entry = moduleRegistrations.find((registration) => registration.path === '/approvals');
    expect(entry?.label.en).toBe('Approvals');
    expect((await entry?.load())?.default).toBe(ApprovalsPage);
  });

  it('lists pending items from two modules and opens the detail on tap', async () => {
    show(twoModules);
    expect(screen.getByRole('heading', { level: 1, name: 'Approvals' })).toBeVisible();
    const list = await screen.findByRole('list', { name: 'Pending approval records' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('HR')).toBeVisible();
    expect(within(rows[1] as HTMLElement).getByText('Accounts')).toBeVisible();

    // The record name is in each item; a tap opens the shared bottom sheet with every field.
    expect(within(rows[1] as HTMLElement).getByText('ACC-PINV-2026-00021')).toBeVisible();
    fireEvent.click(
      within(rows[1] as HTMLElement).getByRole('button', { name: 'Purchase Invoice' }),
    );
    const detail = await screen.findByRole('dialog', { name: 'Purchase Invoice' });
    expect(within(detail).getByText('ACC-PINV-2026-00021')).toBeVisible();
    expect(within(detail).getByText('Accounts')).toBeVisible();
    expect(within(detail).getByText('Pending Approval')).toBeVisible();
    expect(within(detail).getByText('requester@example.test')).toBeVisible();
    fireEvent.click(within(detail).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('CW-P83-C says clearly that nothing is waiting', async () => {
    show([]);
    expect(await screen.findByText('Nothing is waiting for your approval.')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Pending approval records' })).toBeNull();
  });

  it('uses Outfit, 14 px or larger text and theme tokens at 320 px', async () => {
    window.innerWidth = 320;
    window.dispatchEvent(new Event('resize'));
    const token = antdTheme.getDesignToken(theme);
    show(twoModules);
    const list = await screen.findByRole('list', { name: 'Pending approval records' });
    const style = getComputedStyle(list.closest('.collection') as HTMLElement);
    // The browser drops the quotes around family names.
    const families = (value: string) =>
      value.split(',').map((name) => name.trim().replace(/'/g, ''));
    expect(families(style.fontFamily)).toEqual(families(token.fontFamily));
    expect(families(style.fontFamily)[0]).toBe('Outfit Variable');
    expect(parseFloat(style.fontSize)).toBeGreaterThanOrEqual(14);
    expect(style.fontSize).toBe(`${token.fontSize}px`);
    // Colours and spacing are the shared list's token variables.
    expect(style.getPropertyValue('--collection-surface')).toBe(token.colorBgContainer);
    expect(style.getPropertyValue('--collection-text')).toBe(token.colorText);
  });

  async function openSheet(index: number) {
    const list = await screen.findByRole('list', { name: 'Pending approval records' });
    const row = within(list).getAllByRole('listitem')[index] as HTMLElement;
    fireEvent.click(within(row).getAllByRole('button')[0] as HTMLElement);
    return screen.findByRole('dialog');
  }
  const listItems = () =>
    within(screen.getByRole('list', { name: 'Pending approval records' })).getAllByRole('listitem');

  it('CW-P83-A approving removes the item from the list and shows the result', async () => {
    show([twoModules, twoModules.slice(1)], [approved]);
    const sheet = await openSheet(0);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('HR-LAP-2026-00014 is approved.')).toBeVisible();
    await waitFor(() => expect(listItems()).toHaveLength(1));
    expect(screen.queryByText('HR-LAP-2026-00014')).toBeNull();
    expect(posts(APPLY)).toHaveLength(1);
    expect(posts(APPLY)[0]?.body).toEqual({
      doc: { doctype: 'Leave Application', name: 'HR-LAP-2026-00014' },
      action: 'Approve',
    });
  });

  it('CW-P83-B shows the current state when someone else approved, with no second approval', async () => {
    const current = twoModules.slice(1);
    show([twoModules, current], [fail('invalid_request', 417)]);
    const sheet = await openSheet(0);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve' }));
    expect(
      await screen.findByText(
        'Someone else has already handled HR-LAP-2026-00014. The list shows the current state.',
      ),
    ).toBeVisible();
    // The list is read again from the server and the action is not sent twice.
    await waitFor(() => expect(listItems()).toHaveLength(1));
    expect(screen.queryByText(/is approved/)).toBeNull();
    expect(posts(APPLY)).toHaveLength(1);
  });

  it('send back opens a modal that requires a short reason; reduced motion stops the motion', async () => {
    const still = buildAntdTheme('light', { reducedMotion: true });
    const replies = [ok({ name: 'comment-1' }), ok({ workflow_state: 'Draft' })];
    show([twoModules, twoModules.slice(1)], replies, still);
    const sheet = await openSheet(0);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send back' }));
    const modal = await screen.findByRole('dialog', { name: 'Send back HR-LAP-2026-00014' });
    const submit = within(modal).getByRole('button', { name: 'Send back' });
    fireEvent.click(submit);
    expect(await within(modal).findByText('Enter a short reason.')).toBeVisible();
    // No enter or leave motion runs while prefers-reduced-motion is on.
    expect(document.querySelector('[class*="-appear"], [class*="-enter"]')).toBeNull();
    expect(posts(COMMENT)).toHaveLength(0);
    const reason = within(modal).getByRole('textbox', { name: 'Reason' });
    expect(reason).toHaveAttribute('maxlength', '140');
    fireEvent.change(reason, { target: { value: 'The dates are missing.' } });
    fireEvent.click(submit);
    expect(await screen.findByText('HR-LAP-2026-00014 is sent back.')).toBeVisible();
    expect(posts(COMMENT)[0]?.body).toMatchObject({ content: 'The dates are missing.' });
    expect(posts(APPLY)[0]?.body).toMatchObject({ action: 'Send Back' });
    await waitFor(() => expect(listItems()).toHaveLength(1));
  });

  it('an unknown result shows no success and keeps the item', async () => {
    show(twoModules, [fail('network', 0)]);
    const sheet = await openSheet(0);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve' }));
    expect(
      await screen.findByText(
        'The outcome is unknown. Read the record before sending another request.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/is approved/)).toBeNull();
    expect(listItems()).toHaveLength(2);
  });
});
