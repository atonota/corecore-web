// Application module management client (CW-P33).
//
// Loaded in its own chunk when `/administration/modules` opens, keeping initial load untouched.
// All requests flow through the shared `ApiClient` (cookie session, CSRF header, timeout, errors).
import { ApiError, type ApiClient } from '@/api';
import { createTourClient } from '@/api/tour-client';

import type { RequestOptions } from '../runtime';
import { measureCoverage, menuDoctypes, PANEL_PACKAGE_SURFACES, type TypeAnswer } from './coverage';
import {
  parseApprovalCheck,
  parseInstallCheck,
  actionReader,
  callMethod,
  parseManifest,
  parseRemovalPreview,
  parseSetupResult,
  parseStateResult,
  type AppModulesClient,
} from './model';

/** At most this many permission probes run at once. This respects the server's rate limit. */
const PROBE_BATCH = 5;

/**
 * Asks the definition endpoint about each menu DocType, like the menu filter (G-94).
 * 403 and 404 mean refused. Any other failure leaves the DocType unanswered (`untested`).
 * The measurement fails when the session ended or when no question got an answer.
 */
async function readPermissions(
  api: Pick<ApiClient, 'getDocType'>,
  doctypes: readonly string[],
  signal: AbortSignal | undefined,
): Promise<Map<string, TypeAnswer>> {
  const answers = new Map<string, TypeAnswer>();
  let failure: unknown;
  for (let i = 0; i < doctypes.length; i += PROBE_BATCH) {
    const batch = doctypes.slice(i, i + PROBE_BATCH);
    const results = await Promise.allSettled(
      batch.map((d) => api.getDocType(d, undefined, signal ? { signal } : {})),
    );
    if (signal?.aborted) throw signal.reason;
    batch.forEach((doctype, index) => {
      const result = results[index];
      if (result?.status === 'fulfilled') {
        const { value } = result;
        answers.set(doctype, value.status === 'fresh' && value.meta.truncated ? 'cut' : true);
      } else if (
        result?.reason instanceof ApiError &&
        (result.reason.kind === 'forbidden' || result.reason.kind === 'not_found')
      )
        answers.set(doctype, false);
      else failure = result?.reason;
      if (failure instanceof ApiError && failure.kind === 'session_expired') throw failure;
    });
  }
  if (failure !== undefined && answers.size === 0) throw failure;
  return answers;
}

export function createAppModulesClient(
  api: Pick<ApiClient, 'requestDocument'> & Partial<Pick<ApiClient, 'getBootstrap' | 'getDocType'>>,
): AppModulesClient & { listActions: ReturnType<typeof actionReader> } {
  const getManifest = (options?: RequestOptions) =>
    callMethod(api, { method: 'GET', endpoint: 'get_manifest', options }, parseManifest);
  const { getBootstrap, getDocType } = api;
  return {
    getManifest,
    listActions: actionReader(api),
    ...(getBootstrap && getDocType
      ? {
          async measureCoverage(options?: RequestOptions) {
            // The manifest comes first: when the server refuses it, there is no matrix and no probe.
            const manifest = await getManifest(options);
            const { sidebars, installed_apps, workspaces, truncated } = await getBootstrap(
              options ?? {},
            );
            const permissions = await readPermissions(
              { getDocType },
              menuDoctypes(sidebars),
              options?.signal,
            );
            return measureCoverage({
              manifest,
              sidebars,
              installedApps: installed_apps ?? [],
              workspaces,
              menuCut: truncated === true,
              permissions,
              surfaces: PANEL_PACKAGE_SURFACES,
            });
          },
        }
      : {}),

    checkInstall(module, options) {
      return callMethod(
        api,
        { method: 'GET', endpoint: 'check_module_install', query: { module }, options },
        (msg) => parseInstallCheck(msg, module),
      );
    },

    checkApproval(module, options) {
      return callMethod(
        api,
        { method: 'GET', endpoint: 'check_module_approval', query: { module }, options },
        (msg) => parseApprovalCheck(msg, module),
      );
    },

    setState(module, enabled, options) {
      return callMethod(
        api,
        {
          method: 'POST',
          endpoint: 'set_module_state',
          body: { module, enabled },
          options,
        },
        (msg) => parseStateResult(msg, module),
      );
    },

    runSetup(module, options) {
      return callMethod(
        api,
        { method: 'POST', endpoint: 'run_module_setup', body: { module }, options },
        (msg) => parseSetupResult(msg, module),
      );
    },

    previewRemoval(module, options) {
      return callMethod(
        api,
        { method: 'GET', endpoint: 'preview_module_removal', query: { module }, options },
        (msg) => parseRemovalPreview(msg, module),
      );
    },

    tourStore: createTourClient(api),
  };
}
