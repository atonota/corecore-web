// Mock endpoints for application module management (CW-P33) and tour progress (G-139).
// Shapes conform strictly to `contracts/openapi/platform_core-app-modules.openapi.yaml`
// and `contracts/openapi/platform_core-tour.openapi.yaml`.
import { http, type JsonBodyType } from 'msw';

import type { components as ShellComponents } from '@/api/generated/platform_core-shell';
import {
  isTourProgress,
  mergeProgress,
  TOUR_ID_PATTERN,
  type TourProgress,
} from '@/shell/tour/model';

import { sampleBootstrap } from './fixtures';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
interface Helpers {
  guard: Guard;
  message: (body: JsonBodyType) => Response;
  apiError: (status: number, excType: string) => Response;
  roles: () => readonly string[];
}

type BootstrapSidebar = ShellComponents['schemas']['Bootstrap']['sidebars'][number];

interface SampleModuleState {
  name: string;
  enabled: boolean;
  coreVersion: string;
  supportedRange: string | null;
  compatible: boolean;
  incompatibleMessage?: string;
  version: string | null;
  approvedVersions: string[] | null;
  approved: boolean;
  unapprovedMessage?: string;
  screens: { id: string; title: string }[];
  helpTopics: { id: string; title: string }[];
  tools: { name: string }[];
  doctypes: { doctype: string; records: number }[];
  setupSteps: { id: string; status: 'ran' | 'skipped' }[];
  sidebar?: BootstrapSidebar;
  sidebarDoctype?: string;
}

function initialModules(): Map<string, SampleModuleState> {
  return new Map<string, SampleModuleState>([
    [
      'notes',
      {
        name: 'notes',
        enabled: true,
        coreVersion: '16.2.0',
        supportedRange: '>=16.0.0,<17.0.0',
        compatible: true,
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
        sidebarDoctype: 'Note',
        sidebar: {
          name: 'Notlar',
          data: {
            app: 'notes',
            label: 'Notlar',
            module: 'Notes',
            items: [{ label: 'Notlar', link_type: 'DocType', link_to: 'Note' }],
          },
        },
      },
    ],
    [
      'tasks',
      {
        name: 'tasks',
        enabled: false,
        coreVersion: '16.2.0',
        supportedRange: '>=16.0.0,<17.0.0',
        compatible: true,
        version: '1.1.0',
        approvedVersions: ['1.1.0'],
        approved: true,
        screens: [{ id: 'board', title: 'Görev panosu' }],
        helpTopics: [{ id: 'first-task', title: 'İlk görev' }],
        tools: [{ name: 'tasks_create' }],
        doctypes: [{ doctype: 'Project Task', records: 5 }],
        setupSteps: [{ id: 'task-statuses', status: 'ran' }],
        sidebarDoctype: 'Project Task',
        sidebar: {
          name: 'Görevler',
          data: {
            app: 'tasks',
            label: 'Görevler',
            module: 'Tasks',
            items: [{ label: 'Görevler', link_type: 'DocType', link_to: 'Project Task' }],
          },
        },
      },
    ],
    [
      'legacy_notes',
      {
        name: 'legacy_notes',
        enabled: false,
        coreVersion: '16.2.0',
        supportedRange: '>=15.0.0,<16.0.0',
        compatible: false,
        incompatibleMessage:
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
  ]);
}

export const appModulesMockState = {
  modules: initialModules(),
  tours: new Map<string, TourProgress>(),
  exposeSidebars: false,
};

export function resetAppModulesState(): void {
  appModulesMockState.modules = initialModules();
  appModulesMockState.tours = new Map();
  appModulesMockState.exposeSidebars = false;
}

export function mockInstalledApps(): string[] {
  return [...sampleBootstrap.installed_apps, ...appModulesMockState.modules.keys()];
}

export function mockModuleSidebars(roles: readonly string[]): BootstrapSidebar[] {
  if (!appModulesMockState.exposeSidebars || roles.some((role) => role.startsWith('Reseller'))) {
    return [];
  }
  return [...appModulesMockState.modules.values()].flatMap((mod) =>
    mod.enabled && mod.sidebar ? [mod.sidebar] : [],
  );
}

export function isOpenModuleDoctype(doctype: string, roles: readonly string[]): boolean {
  if (roles.some((role) => role.startsWith('Reseller'))) return false;
  return [...appModulesMockState.modules.values()].some(
    (mod) => mod.enabled && mod.sidebarDoctype === doctype,
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function appModulesHandlers({ guard, message, apiError, roles }: Helpers) {
  const adminDenied = () => {
    const current = roles();
    const blocked = current.some(
      (role) => role === 'Tenant Admin Assistant' || role.startsWith('Reseller'),
    );
    return blocked ? apiError(403, 'PermissionError') : undefined;
  };

  return [
    http.get('*/api/method/platform_core.api.app_modules.get_manifest', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const apps = [...appModulesMockState.modules.values()]
        .filter((mod) => mod.enabled)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((mod) => ({
          name: mod.name,
          screens: mod.screens,
          help_topics: mod.helpTopics,
          tools: mod.tools,
        }));
      const closed_apps = [...appModulesMockState.modules.values()]
        .filter((mod) => !mod.enabled)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((mod) => ({ name: mod.name, reason: 'closed_by_site' as const }));
      return message({ version: 1, apps, closed_apps });
    }),

    http.get('*/api/method/platform_core.api.app_modules.check_module_install', ({ request }) => {
      const denied = guard(request, { write: false }) ?? adminDenied();
      if (denied) return denied;
      const name = new URL(request.url).searchParams.get('module') ?? '';
      const mod = appModulesMockState.modules.get(name);
      if (!mod) return apiError(403, 'PermissionError');
      return message({
        module: mod.name,
        core_version: mod.coreVersion,
        supported_range: mod.supportedRange,
        compatible: mod.compatible,
        ...(!mod.compatible && mod.incompatibleMessage ? { message: mod.incompatibleMessage } : {}),
      });
    }),

    http.get('*/api/method/platform_core.api.app_modules.check_module_approval', ({ request }) => {
      const denied = guard(request, { write: false }) ?? adminDenied();
      if (denied) return denied;
      const name = new URL(request.url).searchParams.get('module') ?? '';
      const mod = appModulesMockState.modules.get(name);
      if (!mod) return apiError(403, 'PermissionError');
      return message({
        module: mod.name,
        version: mod.version,
        approved_versions: mod.approvedVersions,
        approved: mod.approved,
        ...(!mod.approved && mod.unapprovedMessage ? { message: mod.unapprovedMessage } : {}),
      });
    }),

    http.post(
      '*/api/method/platform_core.api.app_modules.set_module_state',
      async ({ request }) => {
        const denied = guard(request, { write: true }) ?? adminDenied();
        if (denied) return denied;
        const body = await request.json().catch(() => null);
        if (!isRecord(body) || typeof body['module'] !== 'string') {
          return apiError(417, 'ValidationError');
        }
        if (typeof body['enabled'] !== 'boolean') return apiError(417, 'ValidationError');
        const mod = appModulesMockState.modules.get(body['module']);
        if (!mod) return apiError(403, 'PermissionError');
        appModulesMockState.exposeSidebars = true;
        mod.enabled = body['enabled'];
        return message({ module: mod.name, enabled: mod.enabled });
      },
    ),

    http.post(
      '*/api/method/platform_core.api.app_modules.run_module_setup',
      async ({ request }) => {
        const denied = guard(request, { write: true }) ?? adminDenied();
        if (denied) return denied;
        const body = await request.json().catch(() => null);
        const name = isRecord(body) && typeof body['module'] === 'string' ? body['module'] : '';
        const mod = appModulesMockState.modules.get(name);
        if (!mod || !mod.enabled) return apiError(403, 'PermissionError');
        const steps = mod.setupSteps.map((step) => ({ ...step }));
        mod.setupSteps = mod.setupSteps.map((step) => ({ ...step, status: 'skipped' }));
        return message({ module: mod.name, steps });
      },
    ),

    http.get('*/api/method/platform_core.api.app_modules.preview_module_removal', ({ request }) => {
      const denied = guard(request, { write: false }) ?? adminDenied();
      if (denied) return denied;
      const name = new URL(request.url).searchParams.get('module') ?? '';
      const mod = appModulesMockState.modules.get(name);
      if (!mod) return apiError(403, 'PermissionError');
      const recordCount = mod.doctypes.reduce((sum, row) => sum + row.records, 0);
      return message({
        module: mod.name,
        enabled: mod.enabled,
        read_only: true,
        doctype_count: mod.doctypes.length,
        record_count: recordCount,
        doctypes: mod.doctypes,
      });
    }),

    http.get('*/api/method/platform_core.api.tour.get_tour_progress', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const tourId = new URL(request.url).searchParams.get('tour_id') ?? '';
      if (!TOUR_ID_PATTERN.test(tourId)) return apiError(417, 'ValidationError');
      return message((appModulesMockState.tours.get(tourId) ?? null) as unknown as JsonBodyType);
    }),

    http.post('*/api/method/platform_core.api.tour.save_tour_progress', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = await request.json().catch(() => null);
      if (!isRecord(body)) return apiError(417, 'ValidationError');
      const { restart, ...candidate } = body;
      if (!isTourProgress(candidate)) return apiError(417, 'ValidationError');
      const merged = mergeProgress(
        appModulesMockState.tours.get(candidate.tour_id) ?? null,
        candidate,
        restart === true,
      );
      appModulesMockState.tours.set(candidate.tour_id, merged);
      return message(merged as unknown as JsonBodyType);
    }),
  ];
}
