/**
 * The English interface shows no Turkish shell text, and the Turkish interface keeps its text.
 * Every value from the data connection is English here, so each Turkish word comes from the shell.
 * The browser check is `src/shell/e2e/shell-language.spec.ts`. The source check is
 * `src/shell/shell-language.node.test.ts`.
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, MemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider, type AppLanguage, type SaveLanguage } from '@/app/locale';
import { ThemeModeSwitch } from '@/app/ThemeModeSwitch';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';
import type { CollectionDefinition, CollectionSource } from '@/views/collection';
import { createDefinition } from '@/views/collection';

import { collectTexts, TEXT_ATTRIBUTES, turkishWords } from '../../tests/setup/turkish-text';
import { PageHeader, type HeaderState } from './header/PageHeader';
import { HelpMarker } from './help';
import { AppShell } from './layout/AppShell';
import AssistantPage from './pages/AssistantPage';
import CollectionRoute from './pages/CollectionRoute';
import HomePage from './pages/HomePage';
import { ModuleBoundary } from './pages/ModuleBoundary';
import NotFoundPage from './pages/NotFoundPage';
import { RouteErrorPage } from './pages/RouteErrorPage';
import { ScreenShareProvider } from './screen-share/ScreenShareProvider';
import { createSupportSession } from './screen-share/session';
import { SidebarFooter } from './sidebar/SidebarFooter';
import { WorkspaceSwitcher } from './sidebar/WorkspaceSwitcher';
import type { TourDefinition } from './tour/model';
import { createMemoryTourStore } from './tour/store';
import { TourPanel, TourRestartButton } from './tour/TourPanel';
import { useTour } from './tour/useTour';
import { ViewDataProvider, type ShellViewData } from './view-data';
import { RailToggle } from './wide/RailToggle';

const original = window.matchMedia;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  window.matchMedia = original;
  localStorage.clear();
  vi.unstubAllGlobals();
});

function mockScreen(compact: boolean) {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('min-width') ? !compact : compact,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

/** All texts on the page. Open lists and dialogs render outside the root, so the body is read. */
const texts = () => collectTexts(document.body, TEXT_ATTRIBUTES);
const turkishOnScreen = () => texts().filter((text) => turkishWords(text).length > 0);

function expectEnglish(...expected: string[]) {
  const all = texts();
  for (const text of expected) expect(all).toContain(text);
  expect(turkishOnScreen()).toEqual([]);
}

function show(node: ReactNode, language: AppLanguage = 'en', viewData: ShellViewData | null = {}) {
  return render(
    <LanguageProvider initialLanguage={language}>
      <MemoryRouter>
        <ViewDataProvider value={viewData}>{node}</ViewDataProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

const answer = { title: null, content: null, tour_url: null, doc_url: null, support_url: null };
const shellData = (extra: ShellViewData = {}): ShellViewData => ({
  account: { user: 'user@example.test', fullName: 'Sample User' },
  workspaces: { current: 'one', items: [{ id: 'one', name: 'Sample Company' }] },
  credit: { load: () => Promise.resolve({ used: 250, total: 1000 }) },
  navigation: {
    loadSidebars: () => Promise.resolve([]),
    loadReadable: (names) => Promise.resolve(new Set(names)),
    loadAccountKind: () => Promise.resolve('tenant'),
  },
  search: { search: () => Promise.resolve([]) },
  notifications: { loadUnreadCount: () => Promise.resolve(2) },
  signOut: () => Promise.reject(new Error('offline')),
  help: {
    loadField: () =>
      Promise.resolve({
        ...answer,
        tour_url: '/tours/a',
        doc_url: '/docs/a',
        support_url: '/support/a',
        requestHelp: true,
      }),
    loadComponent: () => Promise.reject(new Error('offline')),
  },
  ...extra,
});

const markers = (
  <>
    <HelpMarker
      target={{ kind: 'field', label: 'Subject', fieldname: 'subject', doctype: 'Issue' }}
    />
    <HelpMarker target={{ kind: 'component', label: 'Record form', componentId: 'record-form' }} />
  </>
);

describe('the detector', () => {
  it.each(['Kip', 'Ara', 'Sor', 'Asistan', 'Geri', 'Ortam', 'Kayıt', 'Yardım', 'Menüyü aç'])(
    'finds "%s"',
    (text) => expect(turkishWords(text)).not.toEqual([]),
  );
  it.each(['Mode', 'Search', 'Ask', 'Assistant', 'Back', 'Environment', 'Record', 'Pending'])(
    'accepts "%s"',
    (text) => expect(turkishWords(text)).toEqual([]),
  );
});

describe('English shell', () => {
  it('writes the wide shell, its menu and its credit ring in English', async () => {
    mockScreen(false);
    show(<AppShell>content</AppShell>, 'en', shellData());
    await screen.findByText('AI credit');
    await screen.findByRole('link', { name: 'General settings' });
    expectEnglish('Main navigation', 'Workspace identity', 'Mode', 'Ask', 'Assistant', 'Help');
  });

  it('writes the phone menu, the command field and the bottom bar in English', async () => {
    mockScreen(true);
    show(<AppShell>content</AppShell>, 'en', shellData());
    const user = userEvent.setup();
    const bar = screen.getByRole('navigation', { name: 'Bottom menu' });
    for (const name of ['Search', 'Menu'])
      expect(within(bar).getByRole('button', { name })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getByRole('region', { name: 'Command field' })).toBeInTheDocument();
    await user.click(within(drawer).getByText('Search', { selector: '.ant-segmented-item-label' }));
    expectEnglish('Close menu', 'Ask something or type /');
  });

  it('writes the assistant panel in English', async () => {
    mockScreen(false);
    show(<AppShell>content</AppShell>, 'en', shellData());
    await userEvent.click(screen.getByRole('button', { name: 'Assistant' }));
    expect(screen.getByRole('list', { name: 'Steps of the sample flow' })).toBeVisible();
    expectEnglish('Close assistant', 'Intent', 'Take action', 'Undo proposal');
  });

  it('writes the help panel, its markers and its errors in English', async () => {
    mockScreen(false);
    show(<AppShell>{markers}</AppShell>, 'en', shellData());
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Help' }));
    await user.click(await screen.findByRole('switch', { name: 'Self-service support mode' }));
    expectEnglish('Close help', 'Page help', 'Help for this page');
    await user.click(screen.getByRole('button', { name: 'Help for the Subject field' }));
    expect(await screen.findByRole('button', { name: 'Request help' })).toBeVisible();
    expectEnglish('No help text for this field.', 'Tour', 'Document', 'Support request');
    await user.click(screen.getByRole('button', { name: 'Help for the Record form component' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Help could not be loaded.');
    expectEnglish();
  });

  it('writes the tour in English', async () => {
    const definition: TourDefinition = {
      id: 'sample',
      version: 1,
      label: 'Leave request',
      steps: [
        { id: 'one', title: 'Welcome', body: 'First.' },
        { id: 'two', title: 'Reason', body: 'Second.' },
      ],
    };
    const store = createMemoryTourStore();
    function Page() {
      const tour = useTour({ definition, store });
      return (
        <>
          <TourRestartButton tour={tour} />
          <TourPanel tour={tour} />
        </>
      );
    }
    show(<Page />);
    const dialog = await screen.findByRole('dialog', { name: 'Tour: Leave request' });
    expectEnglish('Step 1 of 2', 'Step 1 of 2: Welcome', 'Back', 'Next', 'Later', 'Skip tour');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    expectEnglish('Finish', 'Restart tour');
  });

  it('writes every state of the screen share in English', async () => {
    const session = createSupportSession();
    let presence: (value: { x: number; y: number } | null) => void = () => undefined;
    show(
      <ScreenShareProvider
        enabled
        session={session}
        openChannel={() => ({
          write: () => undefined,
          close: () => undefined,
          onOperator: (listener) => {
            presence = listener;
            return () => undefined;
          },
        })}
      />,
    );
    const user = userEvent.setup();
    act(() => session.request());
    expect(screen.getByRole('region', { name: 'Support session' })).toBeVisible();
    expectEnglish('Decline');
    await user.click(screen.getByRole('button', { name: 'Approve sharing' }));
    act(() => presence({ x: 0.5, y: 0.5 }));
    expectEnglish('Support agent’s cursor', 'Support');
    await user.click(screen.getByRole('button', { name: 'Stop sharing' }));
    expectEnglish('OK', 'Sharing has ended. The support team can no longer see your screen.');
    act(() => session.request());
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expectEnglish('You declined the request. Your screen was not shared.');
  });

  const noop = () => undefined;
  const states: HeaderState[] = [
    { kind: 'normal', syncedAt: '10:42' },
    { kind: 'live', secondsAgo: 3 },
    { kind: 'loading' },
    { kind: 'empty' },
    { kind: 'error', message: 'Offline.', onRetry: noop },
    { kind: 'selection', count: 1, onClear: noop },
    { kind: 'dirty', changes: 1, onDiscard: noop, onSave: noop },
  ];
  it.each(states)('writes the page header in English: $kind', (state) => {
    for (const view of ['table', 'form'] as const)
      show(
        <PageHeader
          title="Offers"
          crumbs={[{ label: 'Sales' }]}
          view={view}
          onViewChange={noop}
          state={state}
          record={{ index: 1, total: 2 }}
          savedViews={[{ value: 'all', label: 'All' }]}
          filters={[{ key: 'a', label: 'Open' }]}
          secondaryActions={[{ label: 'Print', onClick: noop }]}
        />,
      );
    expectEnglish('Table', 'Report', 'Form', 'Remove the Open filter', 'Next record');
    if (state.kind === 'selection') expectEnglish('1 record selected');
    if (state.kind === 'dirty') expectEnglish('1 unsaved change');
  });

  it('writes the sidebar footer, the rail and the workspace list in English', async () => {
    show(
      <>
        <SidebarFooter rail credit={{ used: 25, total: 100 }} />
        <SidebarFooter rail={false} credit={{ used: 25, total: 100 }} />
        <RailToggle rail onToggle={noop} />
        <RailToggle rail={false} onToggle={noop} />
        <WorkspaceSwitcher
          rail
          data={{
            current: 'a',
            items: [
              { id: 'a', name: 'First' },
              { id: 'b', name: 'Second' },
            ],
          }}
        />
      </>,
      'en',
      shellData(),
    );
    const user = userEvent.setup();
    for (const button of screen.getAllByRole('button', { name: 'Sign out' }))
      await user.click(button);
    expect(await screen.findAllByRole('alert')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Workspace: First' }));
    expectEnglish('25% of the credit is used', '25 of 100 used');
  });

  it.each([
    ['home', <HomePage />, 'Pending'],
    ['assistant', <AssistantPage />, 'Assistant'],
    ['not found', <NotFoundPage />, 'Page not found'],
    ['module without a connection', <ModuleBoundary page={() => null} />, null],
    ['list without a connection', <CollectionRoute />, null],
    [
      'theme choice',
      <ThemeModeProvider>
        <ThemeModeSwitch />
      </ThemeModeProvider>,
      'System',
    ],
  ])('writes the page in English: %s', (_name, page, expected) => {
    mockScreen(false);
    show(page);
    expect(texts().length).toBeGreaterThan(0);
    expectEnglish(...(expected ? [expected] : []));
  });

  it('writes the route error page in English', async () => {
    vi.spyOn(console, 'error').mockImplementation(noop);
    const router = createMemoryRouter([
      {
        path: '/',
        loader: () => {
          throw new Error('offline');
        },
        element: null,
        errorElement: <RouteErrorPage />,
      },
    ]);
    render(
      <LanguageProvider initialLanguage="en">
        <RouterProvider router={router} />
      </LanguageProvider>,
    );
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
    expectEnglish('The page could not be loaded');
    vi.restoreAllMocks();
  });
});

const definition: CollectionDefinition = createDefinition(
  {
    catalog_version: 1,
    schema: {
      name: 'Offer',
      sensitivity: 'standard',
      title_field: 'subject',
      fields: [
        {
          fieldname: 'subject',
          fieldtype: 'Data',
          label: 'Subject',
          in_list_view: true,
          sensitivity: 'standard',
        },
      ],
    },
  },
  { label: 'Offer' },
);
const source: CollectionSource = {
  list: () => Promise.resolve({ data: [{ name: 'A-1', subject: 'First' }], hasNextPage: false }),
};

function showList(language: AppLanguage, data: ShellViewData) {
  return render(
    <LanguageProvider initialLanguage={language}>
      <MemoryRouter initialEntries={['/sales/offer']}>
        <ViewDataProvider value={data}>
          <Routes>
            <Route path="/:module/:doctype" element={<CollectionRoute />} />
          </Routes>
        </ViewDataProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
}

describe('record list', () => {
  // Without a measurement the list keeps the wide layout: a table with column names.
  beforeEach(() => vi.stubGlobal('ResizeObserver', undefined));

  it.each([
    ['en', 'Record'],
    ['tr', 'Kayıt'],
  ] as const)('names the record column in the open language: %s', async (language, label) => {
    showList(language, {
      collection: { loadDefinition: () => Promise.resolve(definition), source },
    });
    expect(await screen.findByRole('columnheader', { name: label })).toBeVisible();
    // The sort list offers the same column name.
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('combobox', { name: language === 'en' ? 'Sort field' : 'Sıralama alanı' }),
    );
    expect(await screen.findAllByTitle(label)).not.toHaveLength(0);
    if (language === 'en') expectEnglish();
  });

  it('writes the failed list definition in English', async () => {
    showList('en', {
      collection: { loadDefinition: () => Promise.reject(new Error('x')), source },
    });
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
    expectEnglish();
  });
});

describe('language change without a reload', () => {
  /** Changes the language the way the profile list does. */
  async function choose(name: string) {
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /^(?:Dil|Language)$/ }));
    await user.click(
      await screen.findByText(name, { selector: '.ant-select-item-option-content span' }),
    );
  }

  it('changes the shell texts, both ways, and keeps the open panel', async () => {
    mockScreen(false);
    const saveLanguage: SaveLanguage = () => Promise.resolve();
    show(
      <AppShell>{markers}</AppShell>,
      'tr',
      shellData({ saveLanguage, languageCodes: ['en', 'tr'] }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Asistan' }));
    expect(screen.getByRole('dialog', { name: 'Asistan' })).toBeVisible();
    expect(screen.getByRole('banner', { name: 'Kimlik şeridi' })).toHaveTextContent('KipSor');

    await choose('English (UK)');
    expect(await screen.findByRole('dialog', { name: 'Assistant' })).toBeVisible();
    expect(screen.getByRole('banner', { name: 'Workspace identity' })).toHaveTextContent('ModeAsk');
    expect(turkishOnScreen()).toEqual([]);

    await choose('Türkçe');
    expect(await screen.findByRole('dialog', { name: 'Asistan' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Yardım' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Ana gezinme' })).toBeVisible();
  });
});
