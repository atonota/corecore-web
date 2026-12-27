// Application module management client (CW-P33).
//
// Loaded in its own chunk when `/administration/modules` opens, keeping initial load untouched.
// All requests flow through the shared `ApiClient` (cookie session, CSRF header, timeout, errors).
import { ApiError, type ApiClient } from '@/api';
import { createTourClient } from '@/api/tour-client';

import type { RequestOptions } from '../runtime';
import {
  parseApprovalCheck,
  parseInstallCheck,
  parseManifest,
  parseRemovalPreview,
  parseSetupResult,
  parseStateResult,
  type AppModulesClient,
} from './model';

const ROOT = '/api/method/platform_core.api.app_modules.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

async function callMethod<T>(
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

export function createAppModulesClient(
  api: Pick<ApiClient, 'requestDocument' | 'getBootstrap'>,
): AppModulesClient {
  return {
    getManifest(options) {
      return callMethod(api, { method: 'GET', endpoint: 'get_manifest', options }, parseManifest);
    },

    async listInstalledApps(options) {
      try {
        const boot = await api.getBootstrap(options ?? {});
        return boot.installed_apps ?? [];
      } catch (error) {
        if (error instanceof ApiError && error.kind === 'forbidden') return [];
        throw error;
      }
    },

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
