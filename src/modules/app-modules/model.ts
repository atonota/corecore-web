import type { components } from '@/api/generated/platform_core-app-modules';
import { TOUR_ID_PATTERN, type TourDefinition, type TourStep } from '@/shell/tour/model';
import type { TourStore } from '@/shell/tour/store';

import type { RequestOptions } from '../runtime';
import type { CoverageMatrix } from './coverage';

export type AppModuleEntry = components['schemas']['Entry'];
export type AppModuleManifestItem = components['schemas']['AppModule'];
export type AppModuleManifest = components['schemas']['Manifest'];

export type ClosedAppReason = AppModuleManifest['closed_apps'][number]['reason'];

export interface ListedModule extends AppModuleManifestItem {
  enabled: boolean;
  closedReason?: ClosedAppReason;
}

export interface ModuleInstallCheck {
  module: string;
  core_version: string;
  supported_range: string | null;
  compatible: boolean;
  message?: string;
}

export interface ModuleApprovalCheck {
  module: string;
  version: string | null;
  approved_versions: string[] | null;
  approved: boolean;
  message?: string;
}

export interface ModuleStateResult {
  module: string;
  enabled: boolean;
}

export interface ModuleSetupStep {
  id: string;
  status: 'ran' | 'skipped';
}

export interface ModuleSetupResult {
  module: string;
  steps: ModuleSetupStep[];
}

export interface ModuleRemovalDoctype {
  doctype: string;
  records: number;
}

export interface ModuleRemovalPreview {
  module: string;
  enabled: boolean;
  read_only: true;
  doctype_count: number;
  record_count: number;
  doctypes: ModuleRemovalDoctype[];
}

export interface AppModulesClient {
  getManifest: (options?: RequestOptions) => Promise<AppModuleManifest>;
  checkInstall: (module: string, options?: RequestOptions) => Promise<ModuleInstallCheck>;
  checkApproval: (module: string, options?: RequestOptions) => Promise<ModuleApprovalCheck>;
  setState: (
    module: string,
    enabled: boolean,
    options?: RequestOptions,
  ) => Promise<ModuleStateResult>;
  runSetup: (module: string, options?: RequestOptions) => Promise<ModuleSetupResult>;
  previewRemoval: (module: string, options?: RequestOptions) => Promise<ModuleRemovalPreview>;
  /** Panel coverage matrix (CW-P157). Present only when the client can read boot data and DocTypes. */
  measureCoverage?: (options?: RequestOptions) => Promise<CoverageMatrix>;
  tourStore?: TourStore;
}

const fail = (): never => {
  throw new Error('invalid_response');
};
const object = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : fail();
const text = (v: unknown): string => (typeof v === 'string' ? v : fail());
const list = <T>(v: unknown, fn: (x: unknown) => T): T[] => (Array.isArray(v) ? v.map(fn) : fail());
const nonEmpty = (v: unknown) => text(v) || fail();
const optStr = (v: unknown) => (v === null ? null : typeof v === 'string' ? v : fail());
const bool = (v: unknown) => (typeof v === 'boolean' ? v : fail());
const uint = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : fail());
const checkedModule = (rec: Record<string, unknown>, expected: string) => {
  const m = nonEmpty(rec['module']);
  return m === expected ? m : fail();
};

const parseEntry = (v: unknown): AppModuleEntry => {
  const r = object(v);
  return { id: nonEmpty(r['id']), title: nonEmpty(r['title']) };
};

export function parseManifest(value: unknown): AppModuleManifest {
  const r = object(value);
  if (r['version'] !== 1) return fail();
  return {
    version: 1,
    apps: list(r['apps'], (item) => {
      const a = object(item);
      return {
        name: nonEmpty(a['name']),
        screens: list(a['screens'], parseEntry),
        help_topics: list(a['help_topics'], parseEntry),
        tools: list(a['tools'], (t) => ({ name: nonEmpty(object(t)['name']) })),
      };
    }),
    closed_apps:
      r['closed_apps'] === undefined
        ? []
        : list(r['closed_apps'], (item) => {
            const c = object(item);
            const reason = c['reason'];
            if (
              reason !== 'closed_by_site' &&
              reason !== 'market_not_allowed' &&
              reason !== 'market_blocked' &&
              reason !== 'market_unknown'
            ) {
              return fail();
            }
            return { name: nonEmpty(c['name']), reason };
          }),
  };
}

export function parseInstallCheck(value: unknown, expected: string): ModuleInstallCheck {
  const r = object(value);
  const msg = typeof r['message'] === 'string' ? r['message'].trim() : '';
  return {
    module: checkedModule(r, expected),
    core_version: nonEmpty(r['core_version']),
    supported_range: optStr(r['supported_range']),
    compatible: bool(r['compatible']),
    ...(msg ? { message: msg } : {}),
  };
}

export function parseApprovalCheck(value: unknown, expected: string): ModuleApprovalCheck {
  const r = object(value);
  const raw = r['approved_versions'];
  const msg = typeof r['message'] === 'string' ? r['message'].trim() : '';
  return {
    module: checkedModule(r, expected),
    version: optStr(r['version']),
    approved_versions: raw === null ? null : list(raw, text),
    approved: bool(r['approved']),
    ...(msg ? { message: msg } : {}),
  };
}

export function parseStateResult(value: unknown, expected: string): ModuleStateResult {
  const r = object(value);
  return { module: checkedModule(r, expected), enabled: bool(r['enabled']) };
}

export function parseSetupResult(value: unknown, expected: string): ModuleSetupResult {
  const r = object(value);
  return {
    module: checkedModule(r, expected),
    steps: list(r['steps'], (row) => {
      const s = object(row);
      const st = s['status'];
      if (st !== 'ran' && st !== 'skipped') return fail();
      return { id: nonEmpty(s['id']), status: st };
    }),
  };
}

export function parseRemovalPreview(value: unknown, expected: string): ModuleRemovalPreview {
  const r = object(value);
  if (r['read_only'] !== true) return fail();
  return {
    module: checkedModule(r, expected),
    enabled: bool(r['enabled']),
    read_only: true,
    doctype_count: uint(r['doctype_count']),
    record_count: uint(r['record_count']),
    doctypes: list(r['doctypes'], (row) => {
      const d = object(row);
      return { doctype: nonEmpty(d['doctype']), records: uint(d['records']) };
    }),
  };
}

function toTourId(raw: string): string | null {
  const normalized = raw
    .trim()
    .replace(/[A-Z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 32))
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 72);
  return TOUR_ID_PATTERN.test(normalized) ? normalized : null;
}

export function moduleTourFor(
  item: Pick<ListedModule, 'name' | 'help_topics'>,
  tourBody: (module: string, topic: string) => string,
): TourDefinition | null {
  if (item.help_topics.length === 0) return null;
  const moduleId = toTourId(item.name);
  const tourId = moduleId ? `module-${moduleId}` : '';
  if (!tourId || !TOUR_ID_PATTERN.test(tourId)) return null;
  const steps: TourStep[] = [];
  const seen = new Set<string>();
  for (const topic of item.help_topics) {
    const stepId = toTourId(topic.id);
    if (!stepId || seen.has(stepId)) continue;
    seen.add(stepId);
    steps.push({ id: stepId, title: topic.title, body: tourBody(item.name, topic.title) });
  }
  return steps.length > 0 ? { id: tourId, version: 1, label: item.name, steps } : null;
}

export function realtimePercent(payload: unknown): number | null {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null;
  const rec = payload as Record<string, unknown>;
  const raw =
    typeof rec['percent'] === 'number'
      ? rec['percent']
      : typeof rec['progress'] === 'number'
        ? rec['progress']
        : null;
  return raw !== null && Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : null;
}
