// CW-P80 (1/4): the shell reads the versioned module manifest (CC-P404) and adds module screens to the menu.
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { createShellViewData } from '@/app/view-data';
import { LanguageProvider } from '@/app/locale';

import { useShellNav } from './layout/useShellNav';
import type { NavEntry } from './sampleData';
import { ViewDataProvider, type ShellNavigationData } from './view-data';

const SHA = 'a'.repeat(64);
const REPORTS = {
  id: 'reports',
  title: 'Reports',
  route: '/panel/sample/reports',
  file: '/assets/sample/screens/reports.js',
  version: '1.2.0',
  sha256: SHA,
  permission: 'sample.read',
};

const manifest = (screens: unknown[], rejected?: unknown[]) => ({
  version: 1,
  apps: [
    {
      name: 'sample',
      screens,
      ...(rejected ? { rejected_screens: rejected } : {}),
      help_topics: [],
      tools: [],
    },
  ],
  closed_apps: [],
});

function navigationFor(message: unknown) {
  const requestDocument = vi.fn().mockResolvedValue({ ok: true, status: 200, body: { message } });
  const data = createShellViewData({ requestDocument } as never, undefined, { billing: undefined });
  return { requestDocument, navigation: data.navigation! };
}

function menuWith(navigation: ShellNavigationData) {
  const nav: ShellNavigationData = {
    loadSidebars: async () => [],
    ...(navigation.loadModuleScreens ? { loadModuleScreens: navigation.loadModuleScreens } : {}),
  };
  return renderHook(() => useShellNav(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LanguageProvider initialLanguage="en">
        <ViewDataProvider value={{ navigation: nav } as never}>
          <MemoryRouter>{children}</MemoryRouter>
        </ViewDataProvider>
      </LanguageProvider>
    ),
  }).result;
}

const links = (nav: readonly NavEntry[]) =>
  nav.flatMap((e) => (e.kind === 'link' ? [e] : e.children)).map((l) => [l.label, l.to]);

describe('CW-P80 module screens in the menu', () => {
  it('CW-P80-A reads manifest version 1 and adds the declared screen to the menu', async () => {
    const { requestDocument, navigation } = navigationFor(manifest([REPORTS]));
    const result = menuWith(navigation);
    await waitFor(() =>
      expect(links(result.current.nav)).toContainEqual(['Reports', REPORTS.route]),
    );
    expect(requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        path: '/api/method/platform_core.api.app_modules.get_manifest',
        query: { version: '1' },
      }),
    );
  });

  it('keeps the old screen form valid; an entry without a route is not a menu link', async () => {
    const { navigation } = navigationFor(
      manifest([{ id: 'overview', title: 'Overview' }, REPORTS]),
    );
    const screens = await navigation.loadModuleScreens!(new AbortController().signal);
    expect(screens.map((s) => s.route)).toEqual([REPORTS.route]);
    expect(screens[0]).toMatchObject({ app: 'sample', file: REPORTS.file, sha256: SHA });
  });

  it('leaves a rejected screen out of the menu and refuses a malformed screen', async () => {
    const { navigation } = navigationFor(manifest([], [{ id: 'remote', reason: 'external_file' }]));
    const signal = new AbortController().signal;
    await expect(navigation.loadModuleScreens!(signal)).resolves.toEqual([]);
    const bad = navigationFor(manifest([{ ...REPORTS, sha256: 'not-a-digest' }]));
    await expect(bad.navigation.loadModuleScreens!(signal)).rejects.toMatchObject({
      kind: 'invalid_response',
    });
    const odd = navigationFor(manifest([], [{ id: 'x', reason: 'unknown' }]));
    await expect(odd.navigation.loadModuleScreens!(signal)).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('does not let a module screen replace a panel route', async () => {
    const { navigation } = navigationFor(manifest([{ ...REPORTS, route: '/account' }]));
    const result = menuWith(navigation);
    await waitFor(() => expect(result.current.nav.length).toBeGreaterThan(0));
    expect(links(result.current.nav).filter(([, to]) => to === '/account')).toEqual([
      ['Hesap', '/account'],
    ]);
  });
});
