import { foldCode } from '@/app/locale/code';

import { ApiError } from './errors';

/**
 * Idempotency key. Contract: `contracts/idempotency.md` in the `metafrappe/backend` repository (AJA-1749).
 *
 * The client creates one key for each user intent. The key lives in `localStorage`.
 * So a second tab sends the same key. The same key goes again after a network error or a timeout.
 * The key is removed once a definite result arrives.
 */
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

/** A key older than this age is not resent automatically (contract section 1, rule 8). */
export const KEY_MAX_AGE_MS = 23 * 60 * 60 * 1000;

const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The stored name combines the team, the action and the form. The name carries no personal data. */
export function idempotencyKeyName(team: string, action: string, form: string): string {
  return `idempotency-key:${team}:${action}:${form}`;
}

export interface StoredKey {
  key: string;
  createdAt: number;
}

export interface KeyStore {
  /** Returns the existing key or a new key. */
  obtain(name: string): Promise<StoredKey>;
  clear(name: string, key: string): Promise<void>;
  isStale(entry: StoredKey): boolean;
}

export interface KeyStoreDeps {
  storage?: Storage;
  withLock?: <T>(name: string, work: () => T) => Promise<T>;
  now?: () => number;
  uuid?: () => string;
}

function readEntry(raw: string | null): StoredKey | undefined {
  if (!raw) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === 'object' &&
      value !== null &&
      'key' in value &&
      'createdAt' in value &&
      typeof value.key === 'string' &&
      KEY_PATTERN.test(value.key) &&
      typeof value.createdAt === 'number' &&
      Number.isFinite(value.createdAt)
    ) {
      return { key: value.key, createdAt: value.createdAt };
    }
  } catch {
    // A corrupt entry is ignored. A new key is created.
  }
  return undefined;
}

export function createKeyStore({
  storage = globalThis.localStorage,
  withLock = (name, work) => navigator.locks.request(name, work),
  now = Date.now,
  uuid = () => globalThis.crypto.randomUUID(),
}: KeyStoreDeps = {}): KeyStore {
  return {
    obtain(name) {
      return withLock(name, () => {
        const existing = readEntry(storage.getItem(name));
        if (existing) return existing;
        const entry = { key: foldCode(uuid()), createdAt: now() };
        storage.setItem(name, JSON.stringify(entry));
        return entry;
      });
    },
    clear(name, key) {
      return withLock(name, () => {
        if (readEntry(storage.getItem(name))?.key === key) storage.removeItem(name);
      });
    },
    isStale(entry) {
      return now() - entry.createdAt > KEY_MAX_AGE_MS;
    },
  };
}

/**
 * The outcome of the action.
 * - `done`: the server did the work or returned the first result again.
 * - `conflict`: someone else changed the record. Every response of kind `conflict` lands here.
 * - `reused`: the same key went with different data (`IdempotencyKeyReusedError`).
 * - `uncertain`: no response arrived. The key stays stored. The next press sends the same key.
 * - `stale`: the key is older than 23 hours. The list is read again first.
 * - `unstored`: the browser storage could not keep the key. The request was never sent.
 * - `failed`: the server rejected the request. A definite rejection removes the key.
 *   A session, CSRF or rate limit rejection keeps the key. The next press sends the same key.
 *   A 403 response whose session check gave no result also keeps the key.
 */
export type ActionOutcome<T> =
  | { status: 'done'; value: T }
  | { status: 'conflict'; error: ApiError }
  | { status: 'reused'; error: ApiError }
  | { status: 'uncertain'; error: unknown }
  | { status: 'stale' }
  | { status: 'unstored'; error: unknown }
  | { status: 'failed'; error: unknown };

export interface RunnerDeps {
  store: KeyStore;
  sleep?: (ms: number) => Promise<void>;
  /** The maximum number of attempts after a network error or a timeout. */
  maxAttempts?: number;
  /** The maximum number of polls while the server answers "in progress". */
  maxInProgressPolls?: number;
}

const IN_PROGRESS = 'IdempotencyInProgressError';
const KEY_REUSED = 'IdempotencyKeyReusedError';
/** Older leave endpoints may return a plain `TimestampMismatchError` (417). Both are conflicts (contract section 7). */
const VERSION_CONFLICT = new Set(['VersionConflictError', 'TimestampMismatchError']);

/** A response that opens the conflict screen. A 409 without a code and the other conflict codes are also of kind `conflict`. */
function isConflict(error: ApiError): boolean {
  return (
    error.kind === 'conflict' || (error.code !== undefined && VERSION_CONFLICT.has(error.code))
  );
}

/**
 * The server mostly returns these rejections before it checks the idempotency key.
 * The server may never have seen the key. An earlier attempt may also have done the work.
 * So the key stays stored. A new key would create the same record a second time.
 */
const KEY_KEEPING_REJECTIONS = new Set<ApiError['kind']>([
  'session_expired',
  'csrf',
  'rate_limited',
]);

/**
 * Is this a rejection that keeps the key?
 * On an ambiguous 403 response the client checks the session. If the check gives no result, `needsSessionCheck` stays true.
 * The session may have ended. So the key stays stored. A definite 403 response removes the key.
 */
function keepsKey(error: ApiError): boolean {
  return (
    KEY_KEEPING_REJECTIONS.has(error.kind) ||
    (error.kind === 'forbidden' && error.needsSessionCheck)
  );
}

/** The minimum wait after an "in progress" response. `Retry-After: 0` does not cause back-to-back requests. */
export const MIN_IN_PROGRESS_WAIT_MS = 1000;
const DEFAULT_IN_PROGRESS_WAIT_MS = 2000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createIdempotentRunner({
  store,
  sleep = defaultSleep,
  maxAttempts = 3,
  maxInProgressPolls = 30,
}: RunnerDeps) {
  const inFlight = new Map<string, Promise<ActionOutcome<unknown>>>();

  async function execute<T>(
    name: string,
    send: (key: string) => Promise<T>,
  ): Promise<ActionOutcome<T>> {
    // The storage may be full or disabled. A removal error does not change the outcome.
    const clear = async () => {
      try {
        await store.clear(name, entry.key);
      } catch {
        // The key stays in storage. The server returns the first result again for the same key.
      }
    };
    let entry: StoredKey;
    try {
      entry = await store.obtain(name);
    } catch (error) {
      // The key could not be stored. No request goes with an unstored key, because a retry could not find the same key.
      return { status: 'unstored', error };
    }
    if (store.isStale(entry)) {
      await clear();
      return { status: 'stale' };
    }
    let attempts = 0;
    let polls = 0;
    for (;;) {
      try {
        const value = await send(entry.key);
        await clear();
        return { status: 'done', value };
      } catch (error) {
        if (!(error instanceof ApiError)) return { status: 'uncertain', error };
        if (error.code === IN_PROGRESS) {
          polls += 1;
          if (polls > maxInProgressPolls) return { status: 'uncertain', error };
          const waitMs =
            error.retryAfterSeconds === undefined
              ? DEFAULT_IN_PROGRESS_WAIT_MS
              : error.retryAfterSeconds * 1000;
          await sleep(Math.max(MIN_IN_PROGRESS_WAIT_MS, waitMs));
          continue;
        }
        if (error.kind === 'network' || error.kind === 'timeout') {
          attempts += 1;
          if (attempts >= maxAttempts) return { status: 'uncertain', error };
          await sleep(attempts * 1000);
          continue;
        }
        if (error.code === KEY_REUSED) {
          await clear();
          return { status: 'reused', error };
        }
        if (isConflict(error)) {
          await clear();
          return { status: 'conflict', error };
        }
        // A server error and a malformed response are not definite. The key stays stored.
        if (
          error.kind === 'unavailable' ||
          error.kind === 'unknown' ||
          error.kind === 'invalid_response'
        ) {
          return { status: 'uncertain', error };
        }
        if (!keepsKey(error)) await clear();
        return { status: 'failed', error };
      }
    }
  }

  return {
    /**
     * Runs the action. If a request is already in flight for the same name, no new request goes.
     * The second press waits for the result of the first request.
     */
    run<T>(name: string, send: (key: string) => Promise<T>): Promise<ActionOutcome<T>> {
      const pending = inFlight.get(name);
      if (pending) return pending as Promise<ActionOutcome<T>>;
      const started = execute(name, send).finally(() => inFlight.delete(name));
      inFlight.set(name, started);
      return started;
    },
  };
}

export type IdempotentRunner = ReturnType<typeof createIdempotentRunner>;

/**
 * Filter for late responses. The version is the `modified` value of the record.
 * Frappe writes this value in a fixed format (`YYYY-MM-DD HH:MM:SS.ffffff`). So a string comparison gives the order.
 */
export function isNotOlder(candidate: string, current: string | undefined): boolean {
  return current === undefined || candidate >= current;
}
