import type { components } from '@/api/generated/platform_core-app-modules';
import type { MessageKey, MessageValues } from '@/app/locale/messages';
import { TOUR_ID_PATTERN, type TourDefinition, type TourStep } from '@/shell/tour/model';
import type { TourStore } from '@/shell/tour/store';

import type { RequestOptions } from '../runtime';

export type AppModuleEntry = components['schemas']['Entry'];
export type AppModuleManifestItem = components['schemas']['AppModule'];
export type AppModuleManifest = components['schemas']['Manifest'];

export interface ListedModule extends AppModuleManifestItem {
  enabled: boolean;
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
  listInstalledApps?: (options?: RequestOptions) => Promise<string[]>;
  checkInstall: (module: string, options?: RequestOptions) => Promise<ModuleInstallCheck>;
  checkApproval: (module: string, options?: RequestOptions) => Promise<ModuleApprovalCheck>;
  setState: (
    module: string,
    enabled: boolean,
    options?: RequestOptions,
  ) => Promise<ModuleStateResult>;
  runSetup: (module: string, options?: RequestOptions) => Promise<ModuleSetupResult>;
  previewRemoval: (module: string, options?: RequestOptions) => Promise<ModuleRemovalPreview>;
  tourStore?: TourStore;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function fail(): never {
  throw new Error('invalid_response');
}

function nonEmptyString(value: unknown): string {
  return typeof value === 'string' && value.length > 0 ? value : fail();
}

function nullableString(value: unknown): string | null {
  if (value === null) return null;
  return typeof value === 'string' ? value : fail();
}

function nonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fail();
}

function parseEntry(value: unknown): AppModuleEntry {
  if (!isRecord(value)) return fail();
  return {
    id: nonEmptyString(value['id']),
    title: nonEmptyString(value['title']),
  };
}

function parseManifestApp(value: unknown): AppModuleManifestItem {
  if (!isRecord(value)) return fail();
  const screens = Array.isArray(value['screens']) ? value['screens'].map(parseEntry) : fail();
  const helpTopics = Array.isArray(value['help_topics'])
    ? value['help_topics'].map(parseEntry)
    : fail();
  const tools = Array.isArray(value['tools'])
    ? value['tools'].map((tool) => {
        if (!isRecord(tool)) return fail();
        return { name: nonEmptyString(tool['name']) };
      })
    : fail();
  return {
    name: nonEmptyString(value['name']),
    screens,
    help_topics: helpTopics,
    tools,
  };
}

export function parseManifest(value: unknown): AppModuleManifest {
  if (!isRecord(value) || value['version'] !== 1 || !Array.isArray(value['apps'])) return fail();
  return {
    version: 1,
    apps: value['apps'].map(parseManifestApp),
  };
}

export function parseInstallCheck(value: unknown, expectedModule: string): ModuleInstallCheck {
  if (!isRecord(value) || typeof value['compatible'] !== 'boolean') return fail();
  const module = nonEmptyString(value['module']);
  if (module !== expectedModule) return fail();
  const message = typeof value['message'] === 'string' ? value['message'].trim() : undefined;
  return {
    module,
    core_version: nonEmptyString(value['core_version']),
    supported_range: nullableString(value['supported_range']),
    compatible: value['compatible'],
    ...(message ? { message } : {}),
  };
}

export function parseApprovalCheck(value: unknown, expectedModule: string): ModuleApprovalCheck {
  if (!isRecord(value) || typeof value['approved'] !== 'boolean') return fail();
  const module = nonEmptyString(value['module']);
  if (module !== expectedModule) return fail();
  const rawList = value['approved_versions'];
  let approvedVersions: string[] | null;
  if (rawList === null) {
    approvedVersions = null;
  } else if (Array.isArray(rawList) && rawList.every((item) => typeof item === 'string')) {
    approvedVersions = [...rawList];
  } else {
    return fail();
  }
  const message = typeof value['message'] === 'string' ? value['message'].trim() : undefined;
  return {
    module,
    version: nullableString(value['version']),
    approved_versions: approvedVersions,
    approved: value['approved'],
    ...(message ? { message } : {}),
  };
}

export function parseStateResult(value: unknown, expectedModule: string): ModuleStateResult {
  if (!isRecord(value) || typeof value['enabled'] !== 'boolean') return fail();
  const module = nonEmptyString(value['module']);
  if (module !== expectedModule) return fail();
  return { module, enabled: value['enabled'] };
}

export function parseSetupResult(value: unknown, expectedModule: string): ModuleSetupResult {
  if (!isRecord(value) || !Array.isArray(value['steps'])) return fail();
  const module = nonEmptyString(value['module']);
  if (module !== expectedModule) return fail();
  const steps: ModuleSetupStep[] = value['steps'].map((row) => {
    if (!isRecord(row)) return fail();
    const status = row['status'];
    if (status !== 'ran' && status !== 'skipped') return fail();
    return { id: nonEmptyString(row['id']), status };
  });
  return { module, steps };
}

export function parseRemovalPreview(value: unknown, expectedModule: string): ModuleRemovalPreview {
  if (
    !isRecord(value) ||
    typeof value['enabled'] !== 'boolean' ||
    value['read_only'] !== true ||
    !Array.isArray(value['doctypes'])
  ) {
    return fail();
  }
  const module = nonEmptyString(value['module']);
  if (module !== expectedModule) return fail();
  const doctypes: ModuleRemovalDoctype[] = value['doctypes'].map((row) => {
    if (!isRecord(row)) return fail();
    return {
      doctype: nonEmptyString(row['doctype']),
      records: nonNegativeInt(row['records']),
    };
  });
  return {
    module,
    enabled: value['enabled'],
    read_only: true,
    doctype_count: nonNegativeInt(value['doctype_count']),
    record_count: nonNegativeInt(value['record_count']),
    doctypes,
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

/**
 * Builds a tour definition for an installed module when it declares help topics.
 * A module without help topics has no tour and opens no tour panel after setup.
 */
export function moduleTourFor(
  item: Pick<ListedModule, 'name' | 'help_topics'>,
  m: (key: MessageKey, values?: MessageValues) => string,
): TourDefinition | null {
  if (item.help_topics.length === 0) return null;
  const moduleId = toTourId(item.name);
  if (!moduleId) return null;
  const tourId = `module-${moduleId}`;
  if (!TOUR_ID_PATTERN.test(tourId)) return null;
  const steps: TourStep[] = [];
  const seen = new Set<string>();
  for (const topic of item.help_topics) {
    const stepId = toTourId(topic.id);
    if (!stepId || seen.has(stepId)) continue;
    seen.add(stepId);
    steps.push({
      id: stepId,
      title: topic.title,
      body: m('mod.tour', { module: item.name, topic: topic.title }),
    });
  }
  if (steps.length === 0) return null;
  return {
    id: tourId,
    version: 1,
    label: item.name,
    steps,
  };
}

/** Extracts a real numeric percentage (0..100) from a realtime job update, or `null` if absent. */
export function realtimePercent(payload: unknown): number | null {
  if (!isRecord(payload)) return null;
  const raw =
    typeof payload['percent'] === 'number'
      ? payload['percent']
      : typeof payload['progress'] === 'number'
        ? payload['progress']
        : null;
  if (raw === null || !Number.isFinite(raw)) return null;
  return Math.max(0, Math.min(100, Math.round(raw)));
}
