// CW-P40: the support access client. Paths come from
// `contracts/openapi/press_tr-support.openapi.yaml`.
//
// Press is a separate origin (SZ-7). The browser sends the Press session cookie only with
// `credentials: 'include'`. Every call is a POST and carries the Frappe CSRF header.
// The live client is loaded only while the `VITE_SUPPORT_ACCESS` setting is on (`config.ts`).

import { APPROVAL_HOURS, parseSupportRequestPage, type SupportRequestPage } from './model';

export const SUPPORT_ACCESS_PATHS = {
  list: '/api/method/press_tr.api.support_requests.list_open_requests',
  approve: '/api/method/press_tr.api.support.approve_access',
  revoke: '/api/method/press_tr.api.support.revoke_access',
} as const;

/** The three calls the band and the indicator make. */
export interface SupportAccessClient {
  /** Reads the open requests of the signed-in team owner. Contract: rejects on any non-2xx. */
  listOpen(signal?: AbortSignal): Promise<SupportRequestPage>;
  /** Approves one pending request for the shortest allowed duration. Rejects on any non-2xx. */
  approve(name: string): Promise<void>;
  /** Revokes one accepted request. Rejects on any non-2xx. */
  revoke(name: string): Promise<void>;
}

export interface SupportAccessClientOptions {
  /** Press origin, for example `https://press.example.test`. */
  origin: string;
  /** The Frappe CSRF token of the Press session. `undefined` sends an empty header. */
  csrfToken: () => string | undefined;
  /** Tests pass a stand-in. The product uses the browser's `fetch`. */
  fetch?: typeof fetch;
}

/** A non-2xx answer. `status` is the HTTP status. */
export class SupportAccessError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
  ) {
    super(`The support service answered ${status} for ${path}.`);
    this.name = 'SupportAccessError';
  }
}

export function createSupportAccessClient({
  origin,
  csrfToken,
  fetch: send = (...args) => globalThis.fetch(...args),
}: SupportAccessClientOptions): SupportAccessClient {
  async function call(path: string, body: object, signal?: AbortSignal): Promise<unknown> {
    const response = await send(`${origin}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Frappe-CSRF-Token': csrfToken() ?? '',
      },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw new SupportAccessError(path, response.status);
    const data: unknown = await response.json();
    return typeof data === 'object' && data !== null && 'message' in data ? data.message : data;
  }
  return {
    listOpen: async (signal) =>
      parseSupportRequestPage(await call(SUPPORT_ACCESS_PATHS.list, { limit: 20 }, signal)),
    approve: async (name) => {
      await call(SUPPORT_ACCESS_PATHS.approve, { name, allowed_for: APPROVAL_HOURS });
    },
    revoke: async (name) => {
      await call(SUPPORT_ACCESS_PATHS.revoke, { name });
    },
  };
}
