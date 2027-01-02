// Public client entry of the versioned package: `import { useModuleSdk } from 'atonota-web/client'` (CW-P82).
// A module outside the panel imports only this file. Panel source paths are private.
import { version } from '../../package.json';
import type { ModuleSdk } from '../api/module-sdk';
import { useModule } from './context';

export { ApiError, userMessage } from '../api/errors';
export type { ApiErrorKind, MessageLocale } from '../api/errors';
export type { ActionOutcome } from '../api/idempotency';
export type { ModuleAccount, ModuleRequest, ModuleSdk } from '../api/module-sdk';

/** Version of the client entry. It follows the package version (SemVer). */
export const CLIENT_VERSION: string = version;

/** The client of the signed-in account. `undefined` outside a module page. */
export function useModuleSdk(): ModuleSdk | undefined {
  return useModule()?.sdk;
}
