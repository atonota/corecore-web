import { ApiError, type ApiClient } from '@/api';
import type { components, operations } from '@/api/generated/platform_core-app-modules';
import { TOUR_ID_PATTERN, type TourDefinition, type TourStep } from '@/shell/tour/model';
import type { TourStore } from '@/shell/tour/store';

import type { RequestOptions } from '../runtime';
import type { CoverageMatrix } from './coverage';

export type AppModuleEntry = components['schemas']['Entry'];
export type VersionedScreen = components['schemas']['VersionedScreen'];
export type RejectedScreen = components['schemas']['RejectedScreen'];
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

const REJECT_REASONS: ReadonlySet<string> = new Set<RejectedScreen['reason']>([
  'external_file',
  'foreign_app_file',
  'file_outside_app',
  'invalid_file',
  'missing_file',
  'file_too_large',
  'digest_mismatch',
  'invalid_route',
  'invalid_version',
  'invalid_digest',
  'invalid_permission',
]);
const match = (v: unknown, pattern: RegExp) => (pattern.test(text(v)) ? (v as string) : fail());

/** A screen keeps the old `{ id, title }` form unless it declares a file (CC-P404). */
const parseScreen = (v: unknown): AppModuleEntry | VersionedScreen => {
  const r = object(v);
  const entry = parseEntry(r);
  if (r['route'] === undefined && r['file'] === undefined) return entry;
  return {
    ...entry,
    route: match(r['route'], /^\/[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)*$/),
    file: match(
      r['file'],
      /^\/assets\/[^/]+\/([A-Za-z0-9][A-Za-z0-9._-]*\/)*[A-Za-z0-9][A-Za-z0-9._-]*\.m?js$/,
    ),
    version: match(r['version'], /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/),
    sha256: match(r['sha256'], /^[0-9a-f]{64}$/),
    permission: optStr(r['permission'] ?? null),
  };
};

const parseRejected = (v: unknown): RejectedScreen => {
  const r = object(v);
  const reason = text(r['reason']);
  if (!REJECT_REASONS.has(reason)) return fail();
  return { id: nonEmpty(r['id']), reason: reason as RejectedScreen['reason'] };
};

export const isVersionedScreen = (s: AppModuleEntry | VersionedScreen): s is VersionedScreen =>
  'route' in s;

export function parseManifest(value: unknown): AppModuleManifest {
  const r = object(value);
  if (r['version'] !== 1) return fail();
  return {
    version: 1,
    apps: list(r['apps'], (item) => {
      const a = object(item);
      return {
        name: nonEmpty(a['name']),
        screens: list(a['screens'], parseScreen),
        ...(a['rejected_screens'] === undefined
          ? {}
          : { rejected_screens: list(a['rejected_screens'], parseRejected) }),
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

// The fixed module endpoint and the permitted action reader live here, not in `client.ts` (CW-P188).
// The shell already loads this file, so the record screen reads actions without the management
// client and its extra chunks (total JS size budget).
const ROOT = '/api/method/platform_core.api.app_modules.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export async function callMethod<T>(
  api: Pick<ApiClient, 'requestDocument'>,
  request: {
    method: 'GET' | 'POST';
    endpoint: string;
    query?: Record<string, string>;
    body?: Record<string, unknown>;
    options?: RequestOptions | undefined;
  },
  parse: (message: unknown) => T,
): Promise<T> {
  const response = await api.requestDocument({
    method: request.method,
    path: `${ROOT}${request.endpoint}`,
    ...(request.query ? { query: request.query } : {}),
    ...(request.body ? { body: request.body } : {}),
    ...(request.options?.signal ? { signal: request.options.signal } : {}),
  });
  if (!response.ok) throw response.error;
  const message = isRecord(response.body) ? response.body['message'] : undefined;
  try {
    return parse(message);
  } catch {
    throw new ApiError({ kind: 'invalid_response', status: response.status });
  }
}

type Placement = 'record' | 'selection';
type CallBody = operations['callAppModule']['requestBody']['content']['application/json'];

function permittedActions(raw: unknown, doctype: string, placement: Placement) {
  const { apps, closed_apps } = parseManifest(raw);
  if (!isRecord(raw) || !Array.isArray(raw.apps) || !Array.isArray(raw.closed_apps))
    throw new Error('invalid_response');
  const seen = new Set<string>();
  const result: { module: string; name: string; title: string }[] = [];
  const identifier = /^[a-zA-Z][a-zA-Z0-9_]*$/;
  for (const [index, { name: module }] of apps.entries()) {
    if (seen.has(module)) throw new Error('invalid_response');
    seen.add(module);
    const entry: unknown = raw.apps[index];
    if (!isRecord(entry) || entry.actions === undefined) continue;
    if (!identifier.test(module) || !Array.isArray(entry.actions))
      throw new Error('invalid_response');
    const names = new Set<string>();
    for (const item of entry.actions) {
      if (!isRecord(item)) throw new Error('invalid_response');
      const { name, title, allowed } = item;
      if (
        typeof name !== 'string' ||
        !identifier.test(name) ||
        typeof title !== 'string' ||
        !title.trim() ||
        typeof allowed !== 'boolean' ||
        typeof item.doctype !== 'string' ||
        !item.doctype.trim() ||
        (item.placement !== 'record' && item.placement !== 'selection')
      )
        throw new Error('invalid_response');
      if (item.doctype !== doctype || item.placement !== placement) continue;
      if (names.has(name)) throw new Error('invalid_response');
      names.add(name);
      if (allowed && !closed_apps.some((app) => app.name === module))
        result.push({ module, name, title });
    }
  }
  return result;
}

export function actionReader(api: Pick<ApiClient, 'requestDocument'>) {
  return async (doctype: string, placement: Placement, options?: RequestOptions) => {
    const read = (options?: RequestOptions) =>
      callMethod(api, { method: 'GET', endpoint: 'get_manifest', options }, (raw) =>
        permittedActions(raw, doctype, placement),
      );
    return (await read(options)).map(({ module, name, title }) => ({
      module,
      name,
      title,
      async run(names: readonly string[], options?: RequestOptions) {
        const ids = [...names];
        if (
          !ids.length ||
          (placement === 'record' && ids.length !== 1) ||
          ids.some((id) => typeof id !== 'string' || !id.trim()) ||
          new Set(ids).size !== ids.length
        )
          throw new Error('invalid_selection');
        const current = await read(options);
        if (!current.some((a) => a.module === module && a.name === name && a.title === title))
          throw new ApiError({ kind: 'forbidden', status: 403 });
        const params = placement === 'record' ? { doctype, name: ids[0] } : { doctype, names: ids };
        const body: CallBody = { module, action: name, params };
        return callMethod(
          api,
          { method: 'POST', endpoint: 'call', body, options },
          (message) => message,
        );
      },
    }));
  };
}
