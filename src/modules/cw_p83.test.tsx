// CW-P83 part 4: the "/approvals" page. The test was written before the page.
// The list endpoint is `platform_core.pending_approvals.list_pending_approvals` (CC-P410).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfigProvider, theme as antdTheme } from 'antd';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PendingApproval } from '@/api/approvals';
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

function client(approvals: PendingApproval[]): ModuleClient {
  return {
    records: {
      requestDocument: vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        body: { message: { approvals, next_cursor: null } },
      }),
    },
  };
}

const theme = buildAntdTheme('light');

function show(approvals: PendingApproval[], children: ReactNode = <ApprovalsPage />) {
  return render(
    <LanguageProvider initialLanguage="en-GB">
      <ConfigProvider theme={theme}>
        <ModuleProvider
          value={{
            tenant: 'site.example.test',
            user: 'approver@example.test',
            mode: 'example',
            client: client(approvals),
          }}
        >
          {children}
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
});
