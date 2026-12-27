import { describe, expect, it, vi } from 'vitest';

import { ApiError } from './errors';
import {
  IDEMPOTENCY_HEADER,
  KEY_MAX_AGE_MS,
  MIN_IN_PROGRESS_WAIT_MS,
  createIdempotentRunner,
  createKeyStore as createBrowserKeyStore,
  type KeyStoreDeps,
  idempotencyKeyName,
  isNotOlder,
} from './idempotency';

function createKeyStore(deps: KeyStoreDeps) {
  return createBrowserKeyStore({ withLock: async (_name, work) => work(), ...deps });
}

/** A fake in-memory `localStorage`. Two tabs share the same object. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

function sequentialUuid() {
  let n = 0;
  return () => {
    n += 1;
    return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const name = idempotencyKeyName('team-a', 'support-create', 'new');
const noSleep = () => Promise.resolve();

describe('idempotency key store', () => {
  it('builds the storage name from team, action and form', () => {
    expect(name).toBe('idempotency-key:team-a:support-create:new');
    expect(IDEMPOTENCY_HEADER).toBe('Idempotency-Key');
  });

  it('waits for the named lock before reading, creating or clearing a key', async () => {
    const gate = deferred<undefined>();
    const requested = vi.fn();
    async function withLock<T>(lockName: string, work: () => T) {
      requested(lockName);
      expect(lockName).toBe(name);
      await gate.promise;
      return work();
    }
    const storage = memoryStorage();
    const read = vi.spyOn(storage, 'getItem');
    const uuid = vi.fn(sequentialUuid());
    const deps = { storage, uuid, withLock };
    const first = createKeyStore(deps).obtain(name);
    const second = createKeyStore(deps).obtain(name);
    expect(read).not.toHaveBeenCalled();
    gate.resolve(undefined);
    const [a, b] = await Promise.all([first, second]);
    expect(a.key).toBe(b.key);
    expect(uuid).toHaveBeenCalledTimes(1);
    const clear = createKeyStore(deps).clear(name, a.key);
    expect(storage.getItem(name)).not.toBeNull();
    await clear;
    expect(storage.getItem(name)).toBeNull();
    expect(requested).toHaveBeenCalledTimes(3);
  });

  it('uses the browser lock of the same name when no lock is given', async () => {
    const request = vi.fn((_lockName: string, work: () => unknown) => Promise.resolve(work()));
    vi.stubGlobal('navigator', { locks: { request } });
    try {
      const store = createBrowserKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
      const entry = await store.obtain(name);
      await store.clear(name, entry.key);
      expect(request.mock.calls.map(([lockName]) => lockName)).toEqual([name, name]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps a stored key that differs from the cleared key', async () => {
    const storage = memoryStorage();
    const store = createKeyStore({ storage, uuid: sequentialUuid() });
    const entry = await store.obtain(name);
    await store.clear(name, '00000000-0000-4000-8000-00000000ffff');
    expect((await store.obtain(name)).key).toBe(entry.key);
    await store.clear(name, entry.key);
    expect(storage.getItem(name)).toBeNull();
  });

  it('gives a second tab the same key from shared storage', async () => {
    const storage = memoryStorage();
    const uuid = sequentialUuid();
    const first = await createKeyStore({ storage, uuid }).obtain(name);
    const second = await createKeyStore({ storage, uuid }).obtain(name);
    expect(second.key).toBe(first.key);
    expect(first.key).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('idempotent runner', () => {
  it('keeps the next key when a second tab finishes the previous request late', async () => {
    const deps = { storage: memoryStorage(), uuid: sequentialUuid() };
    const first = createIdempotentRunner({ store: createKeyStore(deps), maxAttempts: 1 });
    const second = createIdempotentRunner({ store: createKeyStore(deps) });

    function pendingRequest() {
      const started = deferred<string>();
      const reply = deferred<undefined>();
      const send = (key: string) => {
        started.resolve(key);
        return reply.promise;
      };
      return { started: started.promise, reply, send };
    }

    const a = pendingRequest();
    const late = pendingRequest();
    const firstResult = first.run(name, a.send);
    const lateResult = second.run(name, late.send);
    expect(await late.started).toBe(await a.started);
    a.reply.resolve(undefined);
    expect((await firstResult).status).toBe('done');

    const b = pendingRequest();
    const nextResult = first.run(name, b.send);
    expect(await b.started).not.toBe(await a.started);
    late.reply.resolve(undefined);
    expect((await lateResult).status).toBe('done');
    b.reply.reject(new ApiError({ kind: 'network', status: 0 }));
    expect((await nextResult).status).toBe('uncertain');
    expect(await first.run(name, async (key) => key)).toEqual({
      status: 'done',
      value: await b.started,
    });
  });

  it('sends one request with one key when the user presses twice', async () => {
    const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
    const runner = createIdempotentRunner({ store, sleep: noSleep });
    const reply = deferred<{ name: string }>();
    const send = vi.fn((_key: string) => reply.promise);

    const first = runner.run(name, send);
    const second = runner.run(name, send);
    reply.resolve({ name: 'TICKET-1' });

    expect(await first).toEqual({ status: 'done', value: { name: 'TICKET-1' } });
    expect(await second).toEqual({ status: 'done', value: { name: 'TICKET-1' } });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retries a lost response with the same key', async () => {
    const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
    const runner = createIdempotentRunner({ store, sleep: noSleep });
    const keys: string[] = [];
    const send = vi.fn((key: string) => {
      keys.push(key);
      if (keys.length === 1) return Promise.reject(new ApiError({ kind: 'network', status: 0 }));
      if (keys.length === 2) return Promise.reject(new ApiError({ kind: 'timeout', status: 0 }));
      return Promise.resolve({ name: 'TICKET-1' });
    });

    expect(await runner.run(name, send)).toEqual({ status: 'done', value: { name: 'TICKET-1' } });
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it('keeps the key when every retry is lost, so the next press reuses it', async () => {
    const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
    const runner = createIdempotentRunner({ store, sleep: noSleep, maxAttempts: 2 });
    const keys: string[] = [];
    const send = (key: string) => {
      keys.push(key);
      return Promise.reject(new ApiError({ kind: 'network', status: 0 }));
    };
    expect((await runner.run(name, send)).status).toBe('uncertain');
    await runner.run(name, send);
    expect(new Set(keys).size).toBe(1);
  });

  it('waits and asks again with the same key while the first request is in progress', async () => {
    const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
    const sleep = vi.fn(noSleep);
    const runner = createIdempotentRunner({ store, sleep });
    const keys: string[] = [];
    const send = (key: string) => {
      keys.push(key);
      return keys.length === 1
        ? Promise.reject(
            new ApiError({
              kind: 'conflict',
              status: 409,
              code: 'IdempotencyInProgressError',
              retryAfterSeconds: 2,
            }),
          )
        : Promise.resolve('ok');
    };
    expect(await runner.run(name, send)).toEqual({ status: 'done', value: 'ok' });
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(new Set(keys).size).toBe(1);
  });

  it('reports a version conflict and forgets the key', async () => {
    const storage = memoryStorage();
    const store = createKeyStore({ storage, uuid: sequentialUuid() });
    const runner = createIdempotentRunner({ store, sleep: noSleep });
    const outcome = await runner.run(name, () =>
      Promise.reject(new ApiError({ kind: 'conflict', status: 409, code: 'VersionConflictError' })),
    );
    expect(outcome.status).toBe('conflict');
    expect(storage.getItem(name)).toBeNull();
  });

  it('makes a new key after the server says the key was reused with other details', async () => {
    const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
    const runner = createIdempotentRunner({ store, sleep: noSleep });
    const keys: string[] = [];
    const outcome = await runner.run(name, (key) => {
      keys.push(key);
      return Promise.reject(
        new ApiError({ kind: 'invalid_request', status: 422, code: 'IdempotencyKeyReusedError' }),
      );
    });
    expect(outcome.status).toBe('reused');
    await runner.run(name, (key) => {
      keys.push(key);
      return Promise.resolve('ok');
    });
    expect(keys[1]).not.toBe(keys[0]);
  });

  it.each(['session_expired', 'csrf', 'rate_limited'] as const)(
    'keeps the key after a %s rejection, so the next run sends the same key',
    async (kind) => {
      const storage = memoryStorage();
      const store = createKeyStore({ storage, uuid: sequentialUuid() });
      const runner = createIdempotentRunner({ store, sleep: noSleep });
      const keys: string[] = [];
      const outcome = await runner.run(name, (key) => {
        keys.push(key);
        return Promise.reject(new ApiError({ kind, status: kind === 'rate_limited' ? 429 : 401 }));
      });
      expect(outcome.status).toBe('failed');
      expect(storage.getItem(name)).not.toBeNull();
      await runner.run(name, (key) => {
        keys.push(key);
        return Promise.resolve('ok');
      });
      expect(keys).toHaveLength(2);
      expect(keys[1]).toBe(keys[0]);
    },
  );

  it('does not open a second record when the session ends during a retry', async () => {
    const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
    const runner = createIdempotentRunner({ store, sleep: noSleep });
    // A fake server. It creates one record for each new key. It returns the first result again for the same key.
    const records = new Map<string, string>();
    let call = 0;
    const send = (key: string) => {
      call += 1;
      // 1. First request: the server does the work but the response is lost.
      if (call === 1) {
        records.set(key, `TICKET-${records.size + 1}`);
        return Promise.reject(new ApiError({ kind: 'network', status: 0 }));
      }
      // 2 and 3. Retry: the session has ended. The server returns 401 without reading the key.
      if (call === 2) return Promise.reject(new ApiError({ kind: 'session_expired', status: 401 }));
      // 4 and 5. The user has signed in again and presses the button.
      if (!records.has(key)) records.set(key, `TICKET-${records.size + 1}`);
      return Promise.resolve({ name: records.get(key) });
    };

    expect((await runner.run(name, send)).status).toBe('failed');
    expect(await runner.run(name, send)).toEqual({ status: 'done', value: { name: 'TICKET-1' } });
    expect(records.size).toBe(1);
  });

  it.each([0, 0.2])(
    'waits at least one second when the server says Retry-After: %s',
    async (retryAfterSeconds) => {
      const store = createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() });
      const sleep = vi.fn(noSleep);
      const runner = createIdempotentRunner({ store, sleep });
      let call = 0;
      const send = () => {
        call += 1;
        return call === 1
          ? Promise.reject(
              new ApiError({
                kind: 'conflict',
                status: 409,
                code: 'IdempotencyInProgressError',
                retryAfterSeconds,
              }),
            )
          : Promise.resolve('ok');
      };
      expect(await runner.run(name, send)).toEqual({ status: 'done', value: 'ok' });
      expect(sleep).toHaveBeenCalledTimes(1);
      expect(sleep).toHaveBeenCalledWith(MIN_IN_PROGRESS_WAIT_MS);
      expect(MIN_IN_PROGRESS_WAIT_MS).toBe(1000);
    },
  );

  it('turns a storage failure into an outcome and sends nothing', async () => {
    // `setItem` throws when the storage is full. No request goes if the key cannot be stored.
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError');
    };
    const runner = createIdempotentRunner({
      store: createKeyStore({ storage, uuid: sequentialUuid() }),
      sleep: noSleep,
    });
    const send = vi.fn(() => Promise.resolve('ok'));
    expect((await runner.run(name, send)).status).toBe('unstored');
    expect(send).not.toHaveBeenCalled();
    // The in-flight entry is removed too. The next press tries again.
    expect((await runner.run(name, send)).status).toBe('unstored');
  });

  it('still reports done when the key cannot be removed after the answer', async () => {
    const storage = memoryStorage();
    storage.removeItem = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    const runner = createIdempotentRunner({
      store: createKeyStore({ storage, uuid: sequentialUuid() }),
      sleep: noSleep,
    });
    expect(await runner.run(name, () => Promise.resolve('ok'))).toEqual({
      status: 'done',
      value: 'ok',
    });
  });

  it('keeps the key after a 403 when the session check gave no answer', async () => {
    const storage = memoryStorage();
    const runner = createIdempotentRunner({
      store: createKeyStore({ storage, uuid: sequentialUuid() }),
      sleep: noSleep,
    });
    const keys: string[] = [];
    // The session check gave no result. The session may have ended.
    const outcome = await runner.run(name, (key) => {
      keys.push(key);
      return Promise.reject(
        new ApiError({ kind: 'forbidden', status: 403, needsSessionCheck: true }),
      );
    });
    expect(outcome.status).toBe('failed');
    expect(storage.getItem(name)).not.toBeNull();
    await runner.run(name, (key) => {
      keys.push(key);
      return Promise.resolve('ok');
    });
    expect(keys[1]).toBe(keys[0]);
  });

  it('forgets the key after a definite 403', async () => {
    const storage = memoryStorage();
    const runner = createIdempotentRunner({
      store: createKeyStore({ storage, uuid: sequentialUuid() }),
      sleep: noSleep,
    });
    const keys: string[] = [];
    const outcome = await runner.run(name, (key) => {
      keys.push(key);
      return Promise.reject(new ApiError({ kind: 'forbidden', status: 403, code: 'not_owner' }));
    });
    expect(outcome.status).toBe('failed');
    expect(storage.getItem(name)).toBeNull();
    await runner.run(name, (key) => {
      keys.push(key);
      return Promise.resolve('ok');
    });
    expect(keys[1]).not.toBe(keys[0]);
  });

  it.each([
    ['a 409 without a code', undefined],
    ['document_changed', 'document_changed'],
    ['operation_conflict', 'operation_conflict'],
  ])('reports %s as a conflict and forgets the key', async (_label, code) => {
    const storage = memoryStorage();
    const runner = createIdempotentRunner({
      store: createKeyStore({ storage, uuid: sequentialUuid() }),
      sleep: noSleep,
    });
    const outcome = await runner.run(name, () =>
      Promise.reject(new ApiError({ kind: 'conflict', status: 409, code })),
    );
    expect(outcome.status).toBe('conflict');
    expect(storage.getItem(name)).toBeNull();
  });

  it('still reports a reused key as reused when the server answers 409', async () => {
    const runner = createIdempotentRunner({
      store: createKeyStore({ storage: memoryStorage(), uuid: sequentialUuid() }),
      sleep: noSleep,
    });
    const outcome = await runner.run(name, () =>
      Promise.reject(
        new ApiError({ kind: 'conflict', status: 409, code: 'IdempotencyKeyReusedError' }),
      ),
    );
    expect(outcome.status).toBe('reused');
  });

  it('does not resend a key older than 23 hours on its own', async () => {
    const storage = memoryStorage();
    let clock = 0;
    const store = createKeyStore({ storage, uuid: sequentialUuid(), now: () => clock });
    await store.obtain(name);
    clock = KEY_MAX_AGE_MS + 1;
    const runner = createIdempotentRunner({ store, sleep: noSleep });
    const send = vi.fn(() => Promise.resolve('ok'));
    expect((await runner.run(name, send)).status).toBe('stale');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('late response guard', () => {
  it('rejects an older version and accepts the same or a newer one', () => {
    const newer = '2026-11-27 10:00:01.000002';
    const older = '2026-11-27 10:00:01.000001';
    expect(isNotOlder(older, newer)).toBe(false);
    expect(isNotOlder(newer, newer)).toBe(true);
    expect(isNotOlder(newer, older)).toBe(true);
    expect(isNotOlder(older, undefined)).toBe(true);
  });
});
