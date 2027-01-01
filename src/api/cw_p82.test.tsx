// CW-P82: module screens reach the server through the shared client entry `atonota-web/client`.
import { render, screen } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { useEffect, useState } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CSRF_TOKEN, SAMPLE_IDP_URL } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';
import { ApiError, useModuleSdk, userMessage, type ModuleSdk } from '@/modules/sdk';
import { ModuleProvider } from '@/modules';
import { createShellModuleEnvironment } from '@/shell/view-data/modules';

import pkg from '../../package.json';
import { createApiClient } from './client';
import type { ApiConfig } from './config';
import { createCsrfStore } from './csrf';
import { createModuleSdkHost } from './module-sdk';

const SITE = 'https://kiraci.example.test';
const TODO = `${SITE}/api/resource/ToDo/TD-1`;
const config = {
  siteUrl: SITE,
  credentials: 'same-origin',
  timeoutMs: 1_000,
  modelTimeoutMs: 2_000,
  idpUrl: SAMPLE_IDP_URL,
  idpRealm: 'platform',
  aiRoute: '',
  csrfMetaName: 'csrf-token',
} satisfies ApiConfig;
const api = () => createApiClient({ config, csrf: createCsrfStore(SAMPLE_CSRF_TOKEN) });
const READ = { method: 'GET', path: '/api/resource/ToDo/TD-1' } as const;
const env = (client: ReturnType<typeof api>, tenant = 'alpha') =>
  createShellModuleEnvironment({ api: client, tenant, user: 'ornek@example.test' });
const mount = (client: ReturnType<typeof api>) =>
  render(
    <ModuleProvider value={env(client)}>
      <FakeModule />
    </ModuleProvider>,
  );

/** A stand-in module screen. It only knows the public client entry. */
function FakeModule() {
  const sdk = useModuleSdk();
  const [text, setText] = useState('…');
  useEffect(() => {
    sdk?.request(READ).then(
      (body) => setText(JSON.stringify(body)),
      (error: unknown) => setText(error instanceof ApiError ? userMessage(error, 'en') : 'other'),
    );
  }, [sdk]);
  return <p>{text}</p>;
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('CW-P82 shared module client', () => {
  it('is a separate entry of the versioned package', () => {
    expect(pkg.exports['./client']).toBe('./src/modules/sdk.ts');
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('A: the module screen reads a record with the user session', async () => {
    const seen: { credentials: string; auth: string | null }[] = [];
    mockServer.use(
      http.get(TODO, ({ request }) => {
        seen.push({ credentials: request.credentials, auth: request.headers.get('Authorization') });
        return HttpResponse.json({ data: { name: 'TD-1' } });
      }),
    );
    mount(api());
    expect(await screen.findByText('{"data":{"name":"TD-1"}}')).toBeInTheDocument();
    expect(seen).toEqual([{ credentials: 'same-origin', auth: null }]);
  });

  it('A: writes carry the CSRF token and one idempotency key, but the module never sees the token', async () => {
    const headers: (string | null)[] = [];
    mockServer.use(
      http.post(`${SITE}/api/resource/ToDo`, ({ request }) => {
        headers.push(
          request.headers.get('X-Frappe-CSRF-Token'),
          request.headers.get('Idempotency-Key'),
        );
        return HttpResponse.json({ data: { name: 'TD-2' } });
      }),
    );
    // jsdom has `localStorage` but no Web Locks API.
    const sdk = createModuleSdkHost(api(), {
      withLock: (_name, work) => Promise.resolve(work()),
    }).forAccount({ tenant: 'alpha', user: 'u' });
    const outcome = await sdk.runOnce('todo-create', 'new', {
      method: 'POST',
      path: '/api/resource/ToDo',
      body: { description: 'x' },
    });
    expect(outcome).toEqual({ status: 'done', value: { data: { name: 'TD-2' } } });
    expect(headers).toEqual([SAMPLE_CSRF_TOKEN, expect.stringMatching(/^[0-9a-f-]{36}$/)]);
    expect(Object.keys(sdk).sort()).toEqual(['account', 'request', 'runOnce']);
    expect(JSON.stringify(sdk)).not.toContain(SAMPLE_CSRF_TOKEN);
  });

  it('A: the module environment exposes no way to read the CSRF token', () => {
    const { records } = env(api()).client ?? {};
    expect(Object.keys(records ?? {})).toEqual(['requestDocument']);
    expect(records).not.toHaveProperty('refreshCsrfToken');
  });

  it('B: a server error reaches the module in the same form as in the panel', async () => {
    mockServer.use(
      http.get(TODO, () => HttpResponse.json({ exc_type: 'DoesNotExistError' }, { status: 404 })),
    );
    const client = api();
    const panel = await client.requestDocument(READ);
    const sdk = env(client).sdk as ModuleSdk;
    const error: unknown = await sdk.request(READ).catch((e: unknown) => e);
    expect(panel.ok).toBe(false);
    expect(error).toBeInstanceOf(ApiError);
    if (!panel.ok) expect(error).toEqual(panel.error);
    mount(client);
    expect(await screen.findByText(userMessage(error as ApiError, 'en'))).toBeInTheDocument();
  });

  it('C: an account change cancels pending module requests and drops their responses', async () => {
    mockServer.use(
      http.get(TODO, async () => {
        await delay(50);
        return HttpResponse.json({ data: { name: 'TD-1', company: 'alpha' } });
      }),
    );
    const client = api();
    const old = env(client, 'alpha').sdk as ModuleSdk;
    const pending = old.request(READ);
    const next = env(client, 'beta').sdk as ModuleSdk;
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(old.request(READ)).rejects.toMatchObject({ name: 'AbortError' });
    expect(next.account).toEqual({ tenant: 'beta', user: 'ornek@example.test' });
    await expect(next.request(READ)).resolves.toEqual({ data: { name: 'TD-1', company: 'alpha' } });
  });
});
