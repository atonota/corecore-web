// CW-P34-D: the invoices page behind the shell's permission gate.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/app/locale';

import { ShellAccessContext, type ShellAccess } from '../access';
import { ViewDataContext } from '../view-data/context';
import { ModuleBoundary } from './ModuleBoundary';

afterEach(cleanup);

const NOT_CONNECTED =
  'Invoices are not connected yet. The panel sends no request to the billing service.';
const DENIED = 'You do not have permission to open this page. Ask your administrator for access.';
const CHECKING = 'Checking your permission for this page.';

function open(path: string, billing: ShellAccess['billing'], retry?: () => void) {
  const modules = { tenant: 'site', user: 'user', mode: 'live', locale: 'en', client: {} } as const;
  render(
    <LanguageProvider initialLanguage="en">
      <ViewDataContext.Provider value={{ modules } as never}>
        <ShellAccessContext.Provider
          value={{
            ready: true,
            readable: new Set(),
            ...(billing ? { billing } : {}),
            ...(retry ? { retry } : {}),
          }}
        >
          <ModuleBoundary path={path} page={() => <p>page</p>} />
        </ShellAccessContext.Provider>
      </ViewDataContext.Provider>
    </LanguageProvider>,
  );
}

it('says that the invoices are not connected if the live setting is off', () => {
  open('/billing', 'off');
  expect(screen.getByRole('status')).toHaveTextContent(NOT_CONNECTED);
});

it('refuses a person without the billing permission', () => {
  open('/billing', 'known');
  expect(screen.getByRole('status')).toHaveTextContent(DENIED);
});

it('offers a retry and refuses nobody if the check did not finish', () => {
  const retry = vi.fn();
  open('/billing', 'failed', retry);
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not check your permission for this page.',
  );
  expect(screen.queryByText(DENIED)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledTimes(1);
});

it('holds only the invoices page while the billing service has not answered', () => {
  open('/billing', 'pending');
  expect(screen.getByRole('status')).toHaveTextContent(CHECKING);
  cleanup();
  open('/reports', 'pending');
  expect(screen.queryByText(CHECKING)).toBeNull();
});
