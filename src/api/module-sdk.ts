// Account-scoped client for module screens (CW-P82). Public entry: `atonota-web/client`.
//
// The module gets only `request` and `runOnce`. Transport, the session cookie, the CSRF token,
// session expiry and error translation stay in the shared API client. The module never sees a token.
import type { ApiClient, DocumentRequest } from './client';
// Bundle placement only: the errors file then shares a chunk with the API client. Without it the
// bundler splits the errors into their own file and the total JS size budget fails.
import './client';
import {
  createIdempotentRunner,
  createKeyStore,
  idempotencyKeyName,
  type ActionOutcome,
  type KeyStoreDeps,
} from './idempotency';

export interface ModuleAccount {
  tenant: string;
  user: string;
}

export type ModuleRequest = Omit<DocumentRequest, 'idempotencyKey'>;

export interface ModuleSdk {
  readonly account: ModuleAccount;
  /** Sends the request and returns the JSON body. A server error is thrown as the panel's `ApiError`. */
  request(request: ModuleRequest): Promise<unknown>;
  /**
   * Sends a writing request with one idempotency key per user intent. A retry after a lost
   * response reuses the key. The key name carries the tenant, so accounts never share a key.
   */
  runOnce(action: string, form: string, request: ModuleRequest): Promise<ActionOutcome<unknown>>;
}

/** `forAccount` returns the account's client and cancels the previous account's pending requests. */
export function createModuleSdkHost(api: ApiClient, keys: KeyStoreDeps = {}) {
  let runner: ReturnType<typeof createIdempotentRunner> | undefined;
  let current: AbortController | undefined;

  return {
    forAccount({ tenant, user }: ModuleAccount): ModuleSdk {
      current?.abort(new DOMException('The account changed.', 'AbortError'));
      const scope = new AbortController();
      current = scope;
      const { signal } = scope;

      async function send(input: DocumentRequest): Promise<unknown> {
        const own = new AbortController();
        const stop = () => own.abort(signal.aborted ? signal.reason : input.signal?.reason);
        signal.addEventListener('abort', stop);
        input.signal?.addEventListener('abort', stop);
        if (input.signal?.aborted) stop();
        try {
          signal.throwIfAborted();
          const response = await api.requestDocument({ ...input, signal: own.signal });
          // A late response of the previous account never reaches the screen.
          signal.throwIfAborted();
          if (!response.ok) throw response.error;
          return response.body;
        } finally {
          signal.removeEventListener('abort', stop);
          input.signal?.removeEventListener('abort', stop);
        }
      }

      return {
        account: { tenant, user },
        request: (input) => send(input),
        runOnce(action, form, input) {
          runner ??= createIdempotentRunner({ store: createKeyStore(keys) });
          return runner.run(idempotencyKeyName(tenant, action, form), (key) =>
            send({ ...input, idempotencyKey: key }),
          );
        },
      };
    },
  };
}

const hosts = new WeakMap<ApiClient, ReturnType<typeof createModuleSdkHost>>();

/** One host per session client, so a new account environment cancels the old one's requests. */
export function moduleSdkFor(api: ApiClient, account: ModuleAccount): ModuleSdk {
  const host = hosts.get(api) ?? createModuleSdkHost(api);
  hosts.set(api, host);
  return host.forAccount(account);
}
