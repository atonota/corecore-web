import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';

import { AppShell } from './AppShell';
import { PanelMeasurement } from './PanelMeasurement';

/** Shell layout. While a page loads, only the content area waits. */
export function ShellLayout() {
  return (
    <AppShell>
      <PanelMeasurement />
      <Suspense fallback={<div className="shell-page" aria-busy="true" />}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
}
