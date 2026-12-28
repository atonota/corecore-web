// The mock server refuses what the real identity service refuses.
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CSRF_TOKEN } from './fixtures';
import { handlers, resetMockState } from './handlers';
import { FOREIGN_CLIENT_ID, identityMockState } from './identity';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(resetMockState);
afterAll(() => server.close());

const ROOT = 'https://kiraci.example.test/api/method/platform_core.api.identity_console.';
const post = (endpoint: string, body: object) =>
  fetch(ROOT + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': SAMPLE_CSRF_TOKEN },
    body: JSON.stringify(body),
  });

describe('mock identity service', () => {
  it.each([['test'], ['live']])(
    'takes only https return addresses for a %s application',
    async (environment) => {
      const reply = await post('register_application', {
        organization: 'org-0001',
        application_name: 'Örnek',
        environment,
      });
      const { client_id } = ((await reply.json()) as { message: { client_id: string } }).message;
      const saved = () =>
        identityMockState.applications.find((item) => item.client_id === client_id)?.redirect_uris;
      for (const redirect_uri of ['http://localhost:3000/x', 'http://a.example.test/x']) {
        const refused = await post('add_return_address', { client_id, redirect_uri });
        expect(refused.status).toBe(400);
        expect(await refused.json()).toMatchObject({ exc_type: 'InvalidInput' });
      }
      expect(saved()).toEqual([]);
      const redirect_uri = 'https://a.example.test/x';
      expect((await post('add_return_address', { client_id, redirect_uri })).status).toBe(200);
      expect(saved()).toEqual([redirect_uri]);
    },
  );

  it('refuses every write to the application of another organization', async () => {
    const client_id = FOREIGN_CLIENT_ID;
    const address = { client_id, redirect_uri: 'https://a.example.test' };
    expect((await post('add_return_address', address)).status).toBe(403);
    const invitation = { client_id, email: 'kisi@example.test' };
    expect((await post('invite_member', invitation)).status).toBe(403);
  });

  it('takes at most 50 return addresses and keeps an address it already has', async () => {
    const item = identityMockState.applications[0]!;
    const { client_id } = item;
    while (item.redirect_uris.length < 50)
      item.redirect_uris.push(`https://a.example.test/${item.redirect_uris.length}`);
    const add = (redirect_uri: string) => post('add_return_address', { client_id, redirect_uri });
    expect((await add('https://b.example.test/x')).status).toBe(400);
    expect((await add('https://a.example.test/49')).status).toBe(200);
    expect(item.redirect_uris).toHaveLength(50);
  });

  it('returns the state of an invitation it already has', async () => {
    const client_id = identityMockState.applications[0]!.client_id;
    const reply = await post('invite_member', { client_id, email: 'Ayse@example.test ' });
    expect(reply.status).toBe(200);
    expect(await reply.json()).toMatchObject({
      message: { email: 'ayse@example.test', status: 'Accepted' },
    });
  });
});
