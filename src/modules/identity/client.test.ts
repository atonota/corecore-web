// The identity client: path, method, body, error types and refused replies.
import { describe, expect, it, vi } from 'vitest';

import type { ApiClient } from '@/api';
import { toApiError } from '@/api/errors';

import { createIdentityClient } from './client';
import type { IdentityClient } from './model';

const ROOT = '/api/method/platform_core.api.identity_console.';
const APP = `idpass-${'a'.repeat(32)}`;
const signal = new AbortController().signal;
const application = { client_id: APP, application_name: 'Mağaza', environment: 'test' };

function setup(message: unknown) {
  const requestDocument = vi.fn(() =>
    Promise.resolve({ ok: true, status: 200, etag: undefined, body: { message } }),
  );
  return {
    requestDocument,
    client: createIdentityClient({ requestDocument } as unknown as ApiClient),
  };
}

type Case = [
  endpoint: string,
  method: 'GET' | 'POST',
  values: object,
  reply: object,
  call: (client: IdentityClient) => Promise<unknown>,
];
const ADDRESS = 'https://a.example.test/x';
const EMAIL = 'kisi@example.test';
const cases: Case[] = [
  [
    'list_organizations',
    'GET',
    {},
    { account_ready: true, service_url: 'https://id.example.test', organizations: [] },
    (c) => c.listOrganizations({ signal }),
  ],
  [
    'create_organization',
    'POST',
    { organization_name: 'Örnek' },
    { organization: 'o1', organization_name: 'Örnek' },
    (c) => c.createOrganization('Örnek', { signal }),
  ],
  [
    'list_applications',
    'GET',
    { organization: 'o1' },
    { organization: 'o1', applications: [application] },
    (c) => c.listApplications('o1', { signal }),
  ],
  [
    'get_application',
    'GET',
    { client_id: APP },
    { organization: 'o1', ...application, redirect_uris: [] },
    (c) => c.getApplication('o1', APP, { signal }),
  ],
  [
    'register_application',
    'POST',
    { organization: 'o1', application_name: 'Mağaza', environment: 'live' },
    { organization: 'o1', ...application, environment: 'live' },
    (c) => c.registerApplication('o1', 'Mağaza', 'live', { signal }),
  ],
  [
    'add_return_address',
    'POST',
    { client_id: APP, redirect_uri: ADDRESS },
    { client_id: APP, redirect_uri: ADDRESS },
    (c) => c.addReturnAddress(APP, ADDRESS, { signal }),
  ],
  [
    'list_invitations',
    'GET',
    { client_id: APP },
    { client_id: APP, invitations: [] },
    (c) => c.listInvitations(APP, { signal }),
  ],
  [
    'invite_member',
    'POST',
    { client_id: APP, email: EMAIL },
    { client_id: APP, email: EMAIL, status: 'Invited', email_queued: true },
    (c) => c.inviteMember(APP, EMAIL, { signal }),
  ],
  [
    'get_usage',
    'GET',
    { organization: 'o1' },
    { organization: 'o1', month: '2026-12', active_users: 1, free_limit: 10, free_remaining: 9 },
    (c) => c.getUsage('o1', { signal }),
  ],
];

describe('identity client requests', () => {
  it.each(cases)('%s: %s', async (endpoint, method, values, reply, call) => {
    const { client, requestDocument } = setup(reply);
    await call(client);
    expect(requestDocument).toHaveBeenCalledTimes(1);
    expect(requestDocument).toHaveBeenCalledWith({
      method,
      path: ROOT + endpoint,
      [method === 'GET' ? 'query' : 'body']: values,
      signal,
    });
  });

  it('passes the shared error with its server code', async () => {
    const error = toApiError(409, { exc_type: 'IdentityConsoleSignInAgain' });
    const requestDocument = vi.fn(() => Promise.resolve({ ok: false, error, body: undefined }));
    const client = createIdentityClient({ requestDocument } as unknown as ApiClient);
    await expect(client.listOrganizations({})).rejects.toBe(error);
  });

  it('keeps the address of the fresh sign-in on the error', async () => {
    const body = {
      exc_type: 'ReauthenticationRequired',
      error: 'reauthentication_required',
      reauthentication_url: 'https://site.example.test/api/method/x?prompt=login',
    };
    const requestDocument = vi.fn(() =>
      Promise.resolve({ ok: false, error: toApiError(403, body), body }),
    );
    const client = createIdentityClient({ requestDocument } as unknown as ApiClient);
    await expect(client.addReturnAddress(APP, ADDRESS, {})).rejects.toMatchObject({
      code: 'ReauthenticationRequired',
      kind: 'forbidden',
      reauthenticationUrl: body.reauthentication_url,
    });
  });
});

describe('identity client replies', () => {
  it.each([
    ['Invited', true, true],
    ['Invited', false, false],
    ['Accepted', false, false],
    // An older site does not send the field.
    ['Invited', undefined, null],
    ['Invited', 'x', null],
  ])('returns the state of an invitation: %s, %s', async (status, sent, email_queued) => {
    const { client } = setup({ client_id: APP, email: EMAIL, status, email_queued: sent });
    expect(await client.inviteMember(APP, EMAIL, {})).toEqual({ status, email_queued });
  });

  it('reads a failed e-mail of the list, and none from an older site', async () => {
    const { client } = setup({
      client_id: APP,
      invitations: [
        { email: 'a@example.test', status: 'Invited', email_failed: true },
        { email: 'b@example.test', status: 'Invited' },
      ],
    });
    expect((await client.listInvitations(APP, {})).map((row) => row.email_failed)).toEqual([
      true,
      false,
    ]);
  });

  it('refuses an unknown invitation state', async () => {
    const { client } = setup({ client_id: APP, email: EMAIL, status: 'x' });
    await expect(client.inviteMember(APP, EMAIL, {})).rejects.toThrow('invalid_response');
  });

  it.each([
    ['https://id.example.test/giris', 'https://id.example.test/giris'],
    ['http://id.example.test', null],
    ['javascript:alert(1)', null],
    ['https://kisi:sir@id.example.test', null],
    ['adres değil', null],
  ])('service address %s becomes %s', async (service_url, expected) => {
    const { client } = setup({ account_ready: false, service_url, organizations: [] });
    expect((await client.listOrganizations({})).service_url).toBe(expected);
  });

  it.each([
    ['https://id.example.test/invitations', 'https://id.example.test/invitations'],
    ['http://id.example.test/invitations', null],
    ['javascript:alert(1)', null],
    // An older server does not send the field.
    [undefined, null],
  ])('address for accepting %s becomes %s', async (invitation_url, expected) => {
    const { client } = setup({ account_ready: true, invitation_url, organizations: [] });
    expect((await client.listOrganizations({})).invitation_url).toBe(expected);
  });

  it('keeps only the contract fields, so an unexpected secret never reaches the screen', async () => {
    const { client } = setup({
      organization: 'o1',
      ...application,
      redirect_uris: [ADDRESS],
      client_secret: 'gizli',
    });
    expect(await client.getApplication('o1', APP, {})).toEqual({
      ...application,
      redirect_uris: [ADDRESS],
    });
  });

  it.each([
    ['another organization', { organization: 'o2', applications: [application] }],
    [
      'an unknown environment',
      { organization: 'o1', applications: [{ ...application, environment: 'x' }] },
    ],
    ['a missing list', { organization: 'o1' }],
    ['no message', undefined],
  ])('refuses the application list of %s', async (_name, reply) => {
    await expect(setup(reply).client.listApplications('o1', {})).rejects.toThrow(
      'invalid_response',
    );
  });

  it('refuses the record of another application or organization', async () => {
    const reply = { organization: 'o2', ...application, redirect_uris: [] };
    await expect(setup(reply).client.getApplication('o1', APP, {})).rejects.toThrow();
    await expect(setup(reply).client.getApplication('o2', 'idpass-x', {})).rejects.toThrow();
    const other = { client_id: 'idpass-x', invitations: [] };
    await expect(setup(other).client.listInvitations(APP, {})).rejects.toThrow();
  });

  it.each([[-1], [1.5], ['3'], [undefined]])('refuses the usage number %s', async (value) => {
    const reply = { organization: 'o1', month: '2026-12', free_limit: 1, free_remaining: 1 };
    const { client } = setup({ ...reply, active_users: value });
    await expect(client.getUsage('o1', {})).rejects.toThrow('invalid_response');
  });

  it.each([['2026-13'], ['2026-1'], ['2026-12-01'], [undefined]])(
    'refuses the usage month %s',
    async (month) => {
      const reply = { organization: 'o1', active_users: 1, free_limit: 1, free_remaining: 1 };
      const { client } = setup({ ...reply, month });
      await expect(client.getUsage('o1', {})).rejects.toThrow('invalid_response');
    },
  );
});
