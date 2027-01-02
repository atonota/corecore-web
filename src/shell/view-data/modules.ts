import type { ApiClient } from '@/api';
import type { ModuleEnvironment } from '@/modules';
// The client is imported directly from its file. The `@/modules` entry also carries the registry list.
// The login screen does not download the registry list (initial load budget). Test: `src/modules/e2e/ilk-yuk.spec.ts`.
import { createModuleClient } from '@/modules/client';
import { moduleSdkFor } from '@/api/module-sdk';

export interface ShellModuleEnvironmentInput extends Omit<
  ModuleEnvironment,
  'client' | 'mode' | 'sdk'
> {
  /** The session's shared API client (`createPlatformSession().api`). */
  api: ApiClient;
  /** Defaults to `live`. Pass `example` for sample data. */
  mode?: ModuleEnvironment['mode'];
}

/**
 * Builds the module environment. The client comes from the shared API client via `createModuleClient`.
 * The `user` field is the Frappe user ID. This value is the `user.name` field in the boot data.
 */
export function createShellModuleEnvironment({
  api,
  mode = 'live',
  ...rest
}: ShellModuleEnvironmentInput): ModuleEnvironment {
  // A new environment cancels the previous account's pending module requests (CW-P82).
  const sdk = moduleSdkFor(api, { tenant: rest.tenant, user: rest.user });
  const env: ModuleEnvironment = { ...rest, mode, client: createModuleClient(api), sdk };
  return env;
}

/** Keeps the module links while the language changes. */
export function withModuleLocale(
  env: ModuleEnvironment,
  locale: NonNullable<ModuleEnvironment['locale']>,
): ModuleEnvironment {
  if (env.locale === locale) return env;
  const localized = { ...env, locale };
  return localized;
}
