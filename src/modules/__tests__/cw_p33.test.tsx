import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Suspense } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';
import { createShellViewData } from '@/app/view-data';
import {
  MENU_READABLE_DOCTYPES,
  SAMPLE_CSRF_TOKEN,
  sampleBootstrap,
  sampleDocTypeMeta,
} from '@/mocks/fixtures';
import { mockServer } from '@/mocks/node';
import AppModulesPage from '@/modules/app-modules/Page';
import { ModuleContext } from '@/modules/context';
import { collectionRoutes, lazyRoutes } from '@/shell/routes';
import { buildShellRoutes } from '@/shell/shellRoutes';
import { createShellModuleEnvironment, ViewDataProvider } from '@/shell/view-data';

const SITE = 'https://kiraci.example.test';
const originalMatchMedia = window.matchMedia;

interface TestModuleDef {
  name: string;
  enabled: boolean;
  compatible: boolean;
  supportedRange: string | null;
  incompatibleReason?: string;
  version: string;
  approvedVersions: string[];
  approved: boolean;
  unapprovedReason?: string;
  screens: { id: string; title: string }[];
  helpTopics: { id: string; title: string }[];
  tools: { name: string }[];
  doctypes: { doctype: string; records: number }[];
  setupSteps: { id: string; status: 'ran' | 'skipped' }[];
  sidebar?: {
    id: string;
    label: string;
    module: string;
    doctype: string;
    linkLabel: string;
  };
}

function defaultModules(): Map<string, TestModuleDef> {
  return new Map<string, TestModuleDef>([
    [
      'notes',
      {
        name: 'notes',
        enabled: true,
        compatible: true,
        supportedRange: '>=16.0.0,<17.0.0',
        version: '1.2.0',
        approvedVersions: ['1.2.0'],
        approved: true,
        screens: [{ id: 'overview', title: 'Not özeti' }],
        helpTopics: [{ id: 'start', title: 'Notlara başlangıç' }],
        tools: [{ name: 'notes_list' }],
        doctypes: [
          { doctype: 'Note', records: 4 },
          { doctype: 'Note Tag', records: 3 },
        ],
        setupSteps: [{ id: 'default-tags', status: 'ran' }],
        sidebar: {
          id: 'Notlar',
          label: 'Notlar',
          module: 'Notes',
          doctype: 'Note',
          linkLabel: 'Notlar',
        },
      },
    ],
    [
      'inventory',
      {
        name: 'inventory',
        enabled: true,
        compatible: true,
        supportedRange: '>=16.0.0,<17.0.0',
        version: '1.0.0',
        approvedVersions: ['1.0.0'],
        approved: true,
        screens: [{ id: 'stock', title: 'Stok' }],
        helpTopics: [],
        tools: [],
        doctypes: [{ doctype: 'Stock Entry', records: 2 }],
        setupSteps: [{ id: 'warehouse-defaults', status: 'skipped' }],
      },
    ],
    [
      'tasks',
      {
        name: 'tasks',
        enabled: false,
        compatible: true,
        supportedRange: '>=16.0.0,<17.0.0',
        version: '1.1.0',
        approvedVersions: ['1.1.0'],
        approved: true,
        screens: [{ id: 'board', title: 'Görev panosu' }],
        helpTopics: [{ id: 'first-task', title: 'İlk görev' }],
        tools: [{ name: 'tasks_create' }],
        doctypes: [{ doctype: 'Project Task', records: 5 }],
        setupSteps: [{ id: 'task-statuses', status: 'ran' }],
        sidebar: {
          id: 'Görevler',
          label: 'Görevler',
          module: 'Tasks',
          doctype: 'Project Task',
          linkLabel: 'Görevler',
        },
      },
    ],
    [
      'legacy_notes',
      {
        name: 'legacy_notes',
        enabled: false,
        compatible: false,
        supportedRange: '>=15.0.0,<16.0.0',
        incompatibleReason:
          'legacy_notes modülü yalnız >=15.0.0,<16.0.0 çekirdek sürümleriyle çalışır. Sitenin çekirdek sürümü 16.2.0.',
        version: '0.9.0',
        approvedVersions: ['0.9.0'],
        approved: true,
        screens: [],
        helpTopics: [],
        tools: [],
        doctypes: [{ doctype: 'Legacy Note', records: 1 }],
        setupSteps: [],
      },
    ],
    [
      'unapproved_notes',
      {
        name: 'unapproved_notes',
        enabled: false,
        compatible: true,
        supportedRange: '>=16.0.0,<17.0.0',
        version: '2.0.0',
        approvedVersions: ['1.0.0'],
        approved: false,
        unapprovedReason: 'unapproved_notes modülünün 2.0.0 sürümü onaylı listede yok.',
        screens: [],
        helpTopics: [],
        tools: [],
        doctypes: [],
        setupSteps: [],
      },
    ],
  ]);
}

function setViewportMode(compact: boolean) {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('shell') ? (compact ? 320 : 1280) : 0;
  });
  window.matchMedia = (query: string) => {
    const matches =
      query === '(prefers-reduced-motion: reduce)'
        ? true
        : query.includes('max-width: 767px')
          ? compact
          : query.includes('min-width:')
            ? !compact
            : false;
    return {
      matches,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as MediaQueryList;
  };
}

function installModuleMocks(modules: Map<string, TestModuleDef>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const tours = new Map<string, unknown>();

  mockServer.use(
    http.get('*/api/method/platform_core.api.shell.get_bootstrap', () => {
      const sidebars = [...modules.values()]
        .filter((mod) => mod.enabled && mod.sidebar)
        .map((mod) => ({
          name: mod.sidebar!.id,
          data: {
            app: mod.name,
            label: mod.sidebar!.label,
            module: mod.sidebar!.module,
            items: [
              {
                label: mod.sidebar!.linkLabel,
                link_type: 'DocType',
                link_to: mod.sidebar!.doctype,
              },
            ],
          },
        }));
      return HttpResponse.json({
        message: {
          ...sampleBootstrap,
          user: { ...sampleBootstrap.user, roles: ['System Manager', 'Tenant Admin'] },
          installed_apps: [...sampleBootstrap.installed_apps, ...modules.keys()],
          sidebars,
        },
      });
    }),
    http.get('*/api/method/platform_core.api.meta.get_doctype', ({ request }) => {
      const doctype = new URL(request.url).searchParams.get('doctype') ?? '';
      const moduleDoctypes = [...modules.values()]
        .filter((mod) => mod.enabled && mod.sidebar)
        .map((mod) => mod.sidebar!.doctype);
      if (MENU_READABLE_DOCTYPES.includes(doctype) || moduleDoctypes.includes(doctype)) {
        return HttpResponse.json({
          message: {
            ...sampleDocTypeMeta,
            schema: { ...sampleDocTypeMeta.schema, name: doctype },
          },
        });
      }
      return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
    }),
    http.get('*/api/method/platform_core.api.app_modules.get_manifest', () => {
      calls.push({ method: 'GET', path: 'get_manifest' });
      const apps = [...modules.values()]
        .filter((mod) => mod.enabled)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((mod) => ({
          name: mod.name,
          screens: mod.screens,
          help_topics: mod.helpTopics,
          tools: mod.tools,
        }));
      const closed_apps = [...modules.values()]
        .filter((mod) => !mod.enabled)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((mod) => ({ name: mod.name, reason: 'closed_by_site' as const }));
      return HttpResponse.json({ message: { version: 1, apps, closed_apps } });
    }),
    http.get('*/api/method/platform_core.api.app_modules.check_module_install', ({ request }) => {
      const name = new URL(request.url).searchParams.get('module') ?? '';
      calls.push({ method: 'GET', path: `check_module_install:${name}` });
      const mod = modules.get(name);
      if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
      return HttpResponse.json({
        message: {
          module: mod.name,
          core_version: '16.2.0',
          supported_range: mod.supportedRange,
          compatible: mod.compatible,
          ...(!mod.compatible && mod.incompatibleReason ? { message: mod.incompatibleReason } : {}),
        },
      });
    }),
    http.get('*/api/method/platform_core.api.app_modules.check_module_approval', ({ request }) => {
      const name = new URL(request.url).searchParams.get('module') ?? '';
      calls.push({ method: 'GET', path: `check_module_approval:${name}` });
      const mod = modules.get(name);
      if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
      return HttpResponse.json({
        message: {
          module: mod.name,
          version: mod.version,
          approved_versions: mod.approvedVersions,
          approved: mod.approved,
          ...(!mod.approved && mod.unapprovedReason ? { message: mod.unapprovedReason } : {}),
        },
      });
    }),
    http.post(
      '*/api/method/platform_core.api.app_modules.set_module_state',
      async ({ request }) => {
        const body = (await request.json()) as { module: string; enabled: boolean };
        calls.push({ method: 'POST', path: 'set_module_state', body });
        const mod = modules.get(body.module);
        if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
        mod.enabled = body.enabled;
        return HttpResponse.json({ message: { module: mod.name, enabled: mod.enabled } });
      },
    ),
    http.post(
      '*/api/method/platform_core.api.app_modules.run_module_setup',
      async ({ request }) => {
        const body = (await request.json()) as { module: string };
        calls.push({ method: 'POST', path: 'run_module_setup', body });
        const mod = modules.get(body.module);
        if (!mod || !mod.enabled) {
          return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
        }
        return HttpResponse.json({ message: { module: mod.name, steps: mod.setupSteps } });
      },
    ),
    http.get('*/api/method/platform_core.api.app_modules.preview_module_removal', ({ request }) => {
      const name = new URL(request.url).searchParams.get('module') ?? '';
      calls.push({ method: 'GET', path: `preview_module_removal:${name}` });
      const mod = modules.get(name);
      if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
      const recordCount = mod.doctypes.reduce((sum, row) => sum + row.records, 0);
      return HttpResponse.json({
        message: {
          module: mod.name,
          enabled: mod.enabled,
          read_only: true,
          doctype_count: mod.doctypes.length,
          record_count: recordCount,
          doctypes: mod.doctypes,
        },
      });
    }),
    http.get('*/api/method/platform_core.api.tour.get_tour_progress', ({ request }) => {
      const tourId = new URL(request.url).searchParams.get('tour_id') ?? '';
      return HttpResponse.json({ message: tours.get(tourId) ?? null });
    }),
    http.post('*/api/method/platform_core.api.tour.save_tour_progress', async ({ request }) => {
      const body = (await request.json()) as {
        tour_id: string;
        version: number;
        status: string;
        current_step: string | null;
        seen_steps: string[];
      };
      const saved = {
        tour_id: body.tour_id,
        version: body.version,
        status: body.status,
        current_step: body.current_step,
        seen_steps: body.seen_steps,
      };
      tours.set(body.tour_id, saved);
      return HttpResponse.json({ message: saved });
    }),
  );

  return { calls };
}

function mountShellAtModules(compact = false, language: 'tr' | 'en' = 'tr') {
  setViewportMode(compact);
  const csrf = createCsrfStore(SAMPLE_CSRF_TOKEN);
  const api = createApiClient({
    config: readApiConfig({ VITE_SITE_URL: SITE }, SITE),
    csrf,
  });
  const base = createShellViewData(api);
  const modulesEnv = createShellModuleEnvironment({
    api,
    tenant: 'kiraci.example.test',
    user: sampleBootstrap.user.name,
    locale: language,
    mode: 'example',
  });
  const router = createMemoryRouter(buildShellRoutes(lazyRoutes, collectionRoutes), {
    initialEntries: ['/administration/modules'],
  });
  render(
    <LanguageProvider initialLanguage={language}>
      <ThemeModeProvider initialChoice="light">
        <ViewDataProvider value={{ ...base, modules: modulesEnv }}>
          <Suspense fallback={null}>
            <RouterProvider router={router} />
          </Suspense>
        </ViewDataProvider>
      </ThemeModeProvider>
    </LanguageProvider>,
  );
  return { router };
}

beforeAll(() => {
  configure({ asyncUtilTimeout: 5_000 });
  mockServer.listen({ onUnhandledFrame: 'error' });
});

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
  cleanup();
  mockServer.resetHandlers();
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(() => {
  mockServer.close();
});

describe('CW-P33 module management page (/administration/modules)', { timeout: 15_000 }, () => {
  it('CW-P33-A: lists modules from get_manifest and disables Enable with the reason below for incompatible or unapproved versions', async () => {
    const modules = defaultModules();
    const { calls } = installModuleMocks(modules);
    mountShellAtModules(false);

    expect(await screen.findByRole('heading', { level: 1, name: 'Modüller' })).toBeInTheDocument();
    const table = await screen.findByRole('table');
    const legacyRow = (await within(table).findByText('legacy_notes')).closest('tr');
    expect(legacyRow).not.toBeNull();

    // B-05: Active modules also display real server check_module_install + check_module_approval results.
    const notesRow = within(table).getByText('notes').closest('tr');
    await waitFor(() => {
      expect(calls.some((c) => c.path === 'check_module_approval:notes')).toBe(true);
      expect(notesRow).toHaveTextContent('1.2.0');
    });

    await waitFor(() => {
      const enableBtn = within(legacyRow!).getByRole('button', { name: 'Etkinleştir' });
      expect(enableBtn).toBeDisabled();
      const describedBy = enableBtn.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      const reasonEl = document.getElementById(describedBy!);
      expect(reasonEl).not.toBeNull();
      expect(reasonEl?.textContent).toContain('>=15.0.0,<16.0.0');
      // B-07: Wide Checks cell states core incompatibility explicitly without duplicating blockReason verbatim.
      expect(legacyRow).toHaveTextContent('Çekirdek sürümü uyumsuz.');
    });

    const unapprovedRow = within(table).getByText('unapproved_notes').closest('tr');
    expect(unapprovedRow).not.toBeNull();
    await waitFor(() => {
      const enableBtn = within(unapprovedRow!).getByRole('button', { name: 'Etkinleştir' });
      expect(enableBtn).toBeDisabled();
      expect(unapprovedRow).toHaveTextContent('2.0.0');
    });
  });

  it('CW-P33-B: requires confirmation before set_module_state, removes a disabled module from the menu without reload, keeps records, and refreshes menu when re-enabled', async () => {
    const modules = defaultModules();
    const { calls } = installModuleMocks(modules);
    const user = userEvent.setup();
    mountShellAtModules(false);

    const nav = await screen.findByRole('navigation', { name: 'Ana gezinme' });
    expect(await within(nav).findByRole('link', { name: 'Modüller' })).toBeInTheDocument();
    expect(await within(nav).findByRole('link', { name: 'Notlar' })).toBeInTheDocument();

    const table = await screen.findByRole('table');
    const notesRow = (await within(table).findByText('notes')).closest('tr')!;
    await user.click(within(notesRow).getByRole('button', { name: 'Modülü kapat' }));

    // No write call before user confirmation.
    expect(calls.filter((c) => c.path === 'set_module_state')).toEqual([]);

    const confirmRegion = await screen.findByRole('region', { name: /notes modülünü kapatın/i });
    await user.click(within(confirmRegion).getByRole('button', { name: 'Vazgeç' }));
    expect(calls.filter((c) => c.path === 'set_module_state')).toEqual([]);
    expect(within(nav).getByRole('link', { name: 'Notlar' })).toBeInTheDocument();

    // Open again and confirm closing.
    await user.click(within(notesRow).getByRole('button', { name: 'Modülü kapat' }));
    const secondConfirm = await screen.findByRole('region', { name: /notes modülünü kapatın/i });
    await user.click(within(secondConfirm).getByRole('button', { name: 'Onayla ve kapat' }));

    await waitFor(() => {
      expect(within(nav).queryByRole('link', { name: 'Notlar' })).not.toBeInTheDocument();
    });
    // Focus stays on the row's primary action rather than dropping to document.body.
    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(calls.filter((c) => c.path === 'set_module_state')).toEqual([
      { method: 'POST', path: 'set_module_state', body: { module: 'notes', enabled: false } },
    ]);
    // Records on the site remain intact.
    expect(modules.get('notes')?.doctypes).toEqual([
      { doctype: 'Note', records: 4 },
      { doctype: 'Note Tag', records: 3 },
    ]);

    // Enable compatible closed module `tasks`: shows check_module_install and check_module_approval first.
    const tasksRow = (await within(await screen.findByRole('table')).findByText('tasks')).closest(
      'tr',
    )!;
    const enableTasks = await waitFor(() => {
      const btn = within(tasksRow).getByRole('button', { name: 'Etkinleştir' });
      expect(btn).toBeEnabled();
      return btn;
    });
    await user.click(enableTasks);
    const enableRegion = await screen.findByRole('region', {
      name: /tasks modülünü etkinleştirin/i,
    });
    expect(enableRegion).toHaveTextContent('16.2.0');
    expect(enableRegion).toHaveTextContent('1.1.0');
    expect(calls.filter((c) => c.path === 'set_module_state')).toHaveLength(1);

    await user.click(within(enableRegion).getByRole('button', { name: 'Onayla ve etkinleştir' }));
    await waitFor(() => {
      expect(within(nav).getByRole('link', { name: 'Görevler' })).toBeInTheDocument();
    });
  });

  it('CW-P33-C: shows record types and record counts from preview_module_removal and sends no unconfirmed write request', async () => {
    const modules = defaultModules();
    const { calls } = installModuleMocks(modules);
    const user = userEvent.setup();
    mountShellAtModules(false);

    const table = await screen.findByRole('table');
    const notesRow = (await within(table).findByText('notes')).closest('tr')!;
    const removeBtn = within(notesRow).getByRole('button', { name: 'Kaldır' });
    await user.click(removeBtn);

    const preview = await screen.findByRole('region', { name: /notes kaldırma önizlemesi/i });
    // The menu names `Note` as "Notlar". `Note Tag` has no display name.
    expect(await within(preview).findByText('Notlar')).toBeInTheDocument();
    expect(within(preview).getByText('Note Tag')).toBeInTheDocument();
    expect(preview).toHaveTextContent('2 kayıt türü');
    expect(preview).toHaveTextContent('7 kayıt');

    const confirmBtn = within(preview).getByRole('button', { name: 'Kaldırmayı onayla' });
    expect(confirmBtn).toBeDisabled();
    expect(calls.filter((c) => c.method === 'POST' || c.method === 'DELETE')).toEqual([]);

    // B-06: Acknowledging preview enables confirm and reports platform service ownership without mutating records.
    await user.click(within(preview).getByRole('checkbox', { name: 'Önizlemeyi okudum.' }));
    expect(confirmBtn).toBeEnabled();
    await user.click(confirmBtn);
    expect(within(preview).getByText(/platform hizmeti/i)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST' || c.method === 'DELETE')).toEqual([]);

    await user.click(within(preview).getByRole('button', { name: 'Vazgeç' }));
    expect(
      screen.queryByRole('region', { name: /notes kaldırma önizlemesi/i }),
    ).not.toBeInTheDocument();
    expect(removeBtn).toHaveFocus();
    expect(calls.filter((c) => c.method === 'POST' || c.method === 'DELETE')).toEqual([]);
  });

  it('runs setup steps with run_module_setup without a fake progress bar and opens the tour only when the module has one', async () => {
    const modules = defaultModules();
    installModuleMocks(modules);
    const user = userEvent.setup();
    mountShellAtModules(false);

    const table = await screen.findByRole('table');
    // `inventory` has no tour (`helpTopics: []`).
    const invRow = (await within(table).findByText('inventory')).closest('tr')!;
    const invSetupBtn = within(invRow).getByRole('button', { name: 'Kurulumu çalıştır' });
    await user.click(invSetupBtn);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(await screen.findByText(/warehouse-defaults/)).toBeInTheDocument();
    // B-03: Setup completion is announced inside a role="status" live region even while focus stays on the button.
    expect(
      screen
        .getAllByRole('status')
        .some((region) => region.textContent?.includes('warehouse-defaults')),
    ).toBe(true);
    expect(screen.queryByRole('dialog', { name: /Tur:/ })).not.toBeInTheDocument();
    expect(invSetupBtn).toHaveFocus();

    // Opening confirmation clears stale setup output.
    await user.click(within(invRow).getByRole('button', { name: 'Modülü kapat' }));
    expect(screen.queryByText(/warehouse-defaults/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }));

    // `notes` declares a non-empty `helpTopics` entry, so its tour opens after setup.
    const notesRow = within(table).getByText('notes').closest('tr')!;
    await user.click(within(notesRow).getByRole('button', { name: 'Kurulumu çalıştır' }));
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(await screen.findByText(/default-tags/)).toBeInTheDocument();
    const tourDialog = await screen.findByRole('dialog', { name: 'Tur: notes' });
    expect(within(tourDialog).getByText('Notlara başlangıç')).toBeInTheDocument();
    // B-07: Restart button stays hidden while the tour dialog is already open, then appears inside the setup box on finish.
    expect(screen.queryByRole('button', { name: 'Turu yeniden başlat' })).not.toBeInTheDocument();
    await user.click(within(tourDialog).getByRole('button', { name: 'Bitir' }));
    const restartBtn = await screen.findByRole('button', { name: 'Turu yeniden başlat' });
    expect(restartBtn).toHaveFocus();
  });

  it('CW-P33-D: renders a phone list on compact viewports, opens the 80% BottomSheet on row tap, and filters with branded antd Select', async () => {
    const modules = defaultModules();
    installModuleMocks(modules);
    const user = userEvent.setup();
    mountShellAtModules(true);

    expect(await screen.findByRole('heading', { level: 1, name: 'Modüller' })).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).queryByRole('table')).not.toBeInTheDocument();
    expect(document.querySelector('select')).toBeNull();

    const list = await within(main).findByRole('list', { name: 'Kurulu modüller' });
    const rowButton = await within(list).findByRole('button', { name: /^notes\b/i });
    await user.click(rowButton);

    const sheet = await screen.findByRole('dialog', { name: 'notes' });
    expect(sheet).toHaveClass('atonota-sheet');
    expect(within(sheet).getByRole('button', { name: 'Modülü kapat' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'notes' })).not.toBeInTheDocument();
    });
    expect(rowButton).toHaveFocus();

    // Filter with branded antd Select: choosing the disabled option hides active `notes` and shows `tasks`.
    const filterCombo = within(main).getByRole('combobox', { name: 'Modül durumu' });
    fireEvent.mouseDown(filterCombo);
    fireEvent.click(
      await screen.findByText('Kapalı', { selector: '.ant-select-item-option-content' }),
    );
    await waitFor(() => {
      expect(within(list).queryByRole('button', { name: /^notes\b/i })).not.toBeInTheDocument();
      expect(within(list).getByRole('button', { name: /^tasks\b/i })).toBeInTheDocument();
    });

    // B-03: Running setup from inside compact BottomSheet closes the modal sheet so the tour dialog is accessible on top.
    fireEvent.mouseDown(filterCombo);
    fireEvent.click(
      await screen.findByText('Tümü', { selector: '.ant-select-item-option-content' }),
    );
    const notesRowBtn = await within(list).findByRole('button', { name: /^notes\b/i });
    await user.click(notesRowBtn);
    const reopenedSheet = await screen.findByRole('dialog', { name: 'notes' });
    await user.click(within(reopenedSheet).getByRole('button', { name: 'Kurulumu çalıştır' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'notes' })).not.toBeInTheDocument();
    });
    const compactTour = await screen.findByRole('dialog', { name: 'Tur: notes' });
    expect(within(compactTour).getByText('Notlara başlangıç')).toBeInTheDocument();
  });

  it('recovers from a transient pre-enable check failure via retry and renders sheet notices inside BottomSheet', async () => {
    const modules = defaultModules();
    // Make `both_bad` fail both compatible & approved to verify real reasons appear instead of generic failed text.
    modules.set('both_bad', {
      name: 'both_bad',
      enabled: false,
      compatible: false,
      supportedRange: '>=15.0.0,<16.0.0',
      version: '9.9.9',
      approvedVersions: ['1.0.0'],
      approved: false,
      screens: [],
      helpTopics: [],
      tools: [],
      doctypes: [],
      setupSteps: [],
    });
    installModuleMocks(modules);
    let failTasksOnce = true;
    mockServer.use(
      http.get('*/api/method/platform_core.api.app_modules.check_module_install', ({ request }) => {
        const name = new URL(request.url).searchParams.get('module') ?? '';
        if (name === 'tasks' && failTasksOnce) {
          failTasksOnce = false;
          return HttpResponse.json({ exc_type: 'RateLimitExceededError' }, { status: 429 });
        }
        const mod = modules.get(name);
        if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
        return HttpResponse.json({
          message: {
            module: mod.name,
            core_version: '16.2.0',
            supported_range: mod.supportedRange,
            compatible: mod.compatible,
          },
        });
      }),
    );

    const user = userEvent.setup();
    mountShellAtModules(true);

    const list = await screen.findByRole('list', { name: 'Kurulu modüller' });
    await user.click(await within(list).findByRole('button', { name: /^tasks\b/i }));
    const tasksSheet = await screen.findByRole('dialog', { name: 'tasks' });

    const enableBtn = await within(tasksSheet).findByRole('button', { name: 'Etkinleştir' });
    await waitFor(() => {
      expect(enableBtn).toBeDisabled();
      expect(within(tasksSheet).getByText(/Denetim yapılamadı/i)).toBeInTheDocument();
    });

    await user.click(within(tasksSheet).getByRole('button', { name: 'Yeniden dene' }));
    await waitFor(() => {
      expect(within(tasksSheet).getByRole('button', { name: 'Etkinleştir' })).toBeEnabled();
    });

    // Enable `tasks` inside BottomSheet and verify the success status notice renders inside the open sheet and focus stays inside the sheet.
    await user.click(within(tasksSheet).getByRole('button', { name: 'Etkinleştir' }));
    const confirmRegion = await within(tasksSheet).findByRole('region', {
      name: /tasks modülünü etkinleştirin/i,
    });
    await user.click(within(confirmRegion).getByRole('button', { name: 'Onayla ve etkinleştir' }));
    await waitFor(() => {
      expect(within(tasksSheet).getByText(/tasks etkinleştirildi/i)).toBeInTheDocument();
    });
    expect(tasksSheet.contains(document.activeElement)).toBe(true);
  });

  it('waits for assistant role resolution without 403 probes, separates 403 checks from retryable errors, traps Tab during loading preview, and keeps fallback locale unified', async () => {
    const modules = defaultModules();
    const { calls } = installModuleMocks(modules);
    mockServer.use(
      http.get('*/api/method/platform_core.api.shell.get_bootstrap', () =>
        HttpResponse.json({
          message: {
            ...sampleBootstrap,
            user: { ...sampleBootstrap.user, roles: ['Tenant Admin Assistant'] },
            installed_apps: [...sampleBootstrap.installed_apps, ...modules.keys()],
            sidebars: [],
          },
        }),
      ),
    );

    // B-05 (1): Without synchronous `env.profile`, assistant roles wait for `getProfile` and never call admin-only probes.
    mountShellAtModules(false);
    expect(await screen.findByText(/Bu bölümü yalnız okuyabilirsiniz/i)).toBeInTheDocument();
    expect(await screen.findByText('notes')).toBeInTheDocument();
    expect(
      calls.filter(
        (c) => c.path.startsWith('check_module_') || c.path.startsWith('preview_module_removal'),
      ),
    ).toEqual([]);
    cleanup();
    mockServer.resetHandlers();

    // B-05 (2) & B-02: 403 check response shows forbidden without Retry, and Tab stays trapped in BottomSheet while removal preview loads.
    installModuleMocks(modules);
    let holdNotesPreview = false;
    let releasePreview: (() => void) | null = null;
    mockServer.use(
      http.get('*/api/method/platform_core.api.app_modules.check_module_install', ({ request }) => {
        const name = new URL(request.url).searchParams.get('module') ?? '';
        if (name === 'tasks') {
          return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
        }
        const mod = modules.get(name);
        if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
        return HttpResponse.json({
          message: {
            module: name,
            core_version: '16.2.0',
            supported_range: mod.supportedRange,
            compatible: mod.compatible,
          },
        });
      }),
      http.get(
        '*/api/method/platform_core.api.app_modules.preview_module_removal',
        async ({ request }) => {
          const name = new URL(request.url).searchParams.get('module') ?? '';
          const mod = modules.get(name);
          if (!mod) return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
          if (name === 'notes' && holdNotesPreview) {
            await new Promise<void>((resolve) => {
              releasePreview = resolve;
            });
          }
          return HttpResponse.json({
            message: {
              module: name,
              enabled: mod.enabled,
              read_only: true,
              doctype_count: mod.doctypes.length,
              record_count: 7,
              doctypes: mod.doctypes,
            },
          });
        },
      ),
    );

    const user = userEvent.setup();
    mountShellAtModules(true);
    const list = await screen.findByRole('list', { name: 'Kurulu modüller' });
    await user.click(await within(list).findByRole('button', { name: /^tasks\b/i }));
    const tasksSheet = await screen.findByRole('dialog', { name: 'tasks' });
    await waitFor(() => {
      expect(within(tasksSheet).getByRole('button', { name: 'Etkinleştir' })).toBeDisabled();
      expect(within(tasksSheet).getByText('Bu işlem için yetkiniz yok.')).toBeInTheDocument();
    });
    expect(within(tasksSheet).queryByRole('button', { name: 'Yeniden dene' })).toBeNull();
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    holdNotesPreview = true;
    await user.click(await within(list).findByRole('button', { name: /^notes\b/i }));
    const notesSheet = await screen.findByRole('dialog', { name: 'notes' });
    await user.click(within(notesSheet).getByRole('button', { name: 'Kaldır' }));
    const loadingHeading = await within(notesSheet).findByRole('heading', {
      name: /notes kaldırma önizlemesi/i,
    });
    expect(loadingHeading).toHaveFocus();
    fireEvent.keyDown(loadingHeading, { key: 'Tab' });
    expect(within(notesSheet).getByRole('button', { name: 'Ayrıntıyı kapat' })).toHaveFocus();
    await act(async () => {
      releasePreview?.();
    });
    cleanup();

    // B-08: Without `ModuleEnvironment.locale`, `<LanguageProvider initialLanguage="en">` keeps all labels in English.
    setViewportMode(false);
    render(
      <LanguageProvider initialLanguage="en">
        <ThemeModeProvider initialChoice="light">
          <ModuleContext.Provider
            value={{
              tenant: 'kiraci.example.test',
              user: 'admin@example.test',
              mode: 'example',
              client: {
                appModules: async () => ({
                  getManifest: async () => ({
                    version: 1,
                    apps: [{ name: 'notes', screens: [], help_topics: [], tools: [] }],
                    closed_apps: [],
                  }),
                  checkInstall: async () => ({
                    module: 'notes',
                    core_version: '16.2.0',
                    supported_range: '>=16.0.0,<17.0.0',
                    compatible: true,
                  }),
                  checkApproval: async () => ({
                    module: 'notes',
                    version: '1.2.0',
                    approved_versions: ['1.2.0'],
                    approved: true,
                  }),
                  setState: async () => ({ module: 'notes', enabled: true }),
                  runSetup: async () => ({ module: 'notes', steps: [] }),
                  previewRemoval: async () => ({
                    module: 'notes',
                    enabled: true,
                    read_only: true,
                    doctype_count: 0,
                    record_count: 0,
                    doctypes: [],
                  }),
                }),
              },
            }}
          >
            <AppModulesPage />
          </ModuleContext.Provider>
        </ThemeModeProvider>
      </LanguageProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Modules' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Action' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });
});
