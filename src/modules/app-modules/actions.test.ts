import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { mockServer } from '@/mocks/node';
import { createModuleClient } from '../client';

const root = '/api/method/platform_core.api.app_modules.';
const action = {
  name: 'approve',
  title: 'Approve',
  doctype: 'Note',
  placement: 'record',
  allowed: true,
};
const selection = { ...action, placement: 'selection' };
const app = {
  name: 'notes',
  screens: [],
  tools: [],
  help_topics: [],
  actions: [action, selection],
};
const manifest = { version: 1, apps: [app], closed_apps: [] };
const calls: unknown[] = [];

function tenant(name: string, read: () => unknown) {
  const site = 'https://' + name + '.example.test';
  mockServer.use(
    http.get(site + root + 'get_manifest', () => HttpResponse.json({ message: read() })),
    http.post(site + root + 'call', async ({ request }) => {
      calls.push([name, await request.json()]);
      return HttpResponse.json({ message: 'done' });
    }),
  );
  return createModuleClient(
    createApiClient({
      config: readApiConfig({ VITE_SITE_URL: site }, site),
      csrf: createCsrfStore(SAMPLE_CSRF_TOKEN),
    }),
  ).appModules();
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  calls.length = 0;
});
afterAll(() => mockServer.close());

it('isolates tenants and sends only the selected record context to the fixed call endpoint', async () => {
  const a = await tenant('one', () => manifest);
  const b = await tenant('two', () => ({ ...manifest, apps: [{ ...app, actions: [selection] }] }));
  const [record] = await a.listActions('Note', 'record');
  expect(record).toMatchObject({ module: 'notes', name: 'approve', title: 'Approve' });
  expect(await b.listActions('Note', 'record')).toEqual([]);
  expect(await a.listActions('Other', 'record')).toEqual([]);
  const [bulk] = await b.listActions('Note', 'selection');
  await expect(record!.run(['N1'])).resolves.toBe('done');
  await bulk!.run(['N2', 'N3']);
  expect(calls).toEqual([
    ['one', { module: 'notes', action: 'approve', params: { doctype: 'Note', name: 'N1' } }],
    [
      'two',
      { module: 'notes', action: 'approve', params: { doctype: 'Note', names: ['N2', 'N3'] } },
    ],
  ]);
});

it('does not turn legacy tools into actions or forward invalid selections', async () => {
  const legacy = { name: 'notes', screens: [], help_topics: [], tools: [{ name: 'approve' }] };
  const client = await tenant('one', () => ({ ...manifest, apps: [legacy] }));
  expect(await client.listActions('Note', 'record')).toEqual([]);
  const active = await tenant('two', () => manifest);
  const [record] = await active.listActions('Note', 'record');
  await expect(record!.run(['N1', 'N2'])).rejects.toThrow('invalid_selection');
  expect(calls).toEqual([]);
});

it('rechecks role permission before using an old action', async () => {
  let allowed = true;
  const client = await tenant('one', () => ({
    ...manifest,
    apps: [{ ...app, actions: [{ ...action, allowed }] }],
  }));
  const [old] = await client.listActions('Note', 'record');
  allowed = false;
  expect(await client.listActions('Note', 'record')).toEqual([]);
  await expect(old!.run(['N1'])).rejects.toMatchObject({ kind: 'forbidden' });
  expect(calls).toEqual([]);
});

it('excludes closed modules even if still listed as open', async () => {
  const client = await tenant('one', () => ({
    ...manifest,
    closed_apps: [{ name: 'notes', reason: 'closed_by_site' }],
  }));
  expect(await client.listActions('Note', 'record')).toEqual([]);
});

it.each([
  { version: 2 },
  { apps: [app, app] },
  { apps: [{ ...app, actions: 'approve' }] },
  { apps: [{ ...app, actions: [{ ...action, allowed: 'true' }] }] },
  { apps: [{ ...app, actions: [{ ...action, name: 'other.run' }] }] },
  { apps: [{ ...app, actions: [action, action] }] },
])('rejects invalid manifest %# without dispatching', async (invalid) => {
  const client = await tenant('one', () => ({ ...manifest, ...invalid }));
  await expect(client.listActions('Note', 'record')).rejects.toMatchObject({
    kind: 'invalid_response',
  });
  expect(calls).toEqual([]);
});
