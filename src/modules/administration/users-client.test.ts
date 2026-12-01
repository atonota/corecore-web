// G-98, AJA-913: the user record and its role profiles come from two reads.
// The "Tenant Admin" role has no level 1 right on User. The server empties the two child tables
// in the record. The role profiles come from `get_user_role_profiles` instead.
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApiClient } from '@/api/client';
import type { ApiConfig } from '@/api/config';
import { createCsrfStore } from '@/api/csrf';
import { SAMPLE_CSRF_TOKEN } from '@/mocks/fixtures';
import { resetMockState } from '@/mocks/handlers';
import { mockServer } from '@/mocks/node';

import { createUserAdminClient } from './users-client';

const SITE = 'https://kiraci.example.test';
const USER = 'ornek.calisan@example.test';
const READ = `${SITE}/api/method/platform_core.api.identity.get_user_role_profiles`;
const RECORD = `${SITE}/api/resource/User/${encodeURIComponent(USER)}`;

const config: ApiConfig = {
  siteUrl: SITE,
  credentials: 'same-origin',
  timeoutMs: 1_000,
  modelTimeoutMs: 2_000,
  keycloakUrl: 'https://kimlik.example.test',
  keycloakRealm: 'platform',
  aiRoute: 'ornek-rota',
  csrfMetaName: 'csrf-token',
};

function client() {
  const api = createApiClient({
    config,
    csrf: createCsrfStore(SAMPLE_CSRF_TOKEN),
    onSessionExpired: () => undefined,
  });
  return createUserAdminClient(api);
}

// The record as the server gives it to the "Tenant Admin" role: the two tables are empty.
const record = () =>
  HttpResponse.json({
    data: {
      name: USER,
      full_name: 'Örnek Çalışan',
      enabled: 1,
      last_login: null,
      role_profiles: [],
      roles: [],
    },
  });

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockServer.resetHandlers();
  resetMockState();
});
afterAll(() => mockServer.close());

describe('getUser (AJA-913)', () => {
  it('takes the role profiles from the narrow read, not from the record', async () => {
    const asked: URL[] = [];
    mockServer.use(
      http.get(RECORD, record),
      http.get(READ, ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({
          message: { user: USER, role_profiles: ['Satış Çalışanı'], roles: ['Sales User'] },
        });
      }),
    );

    const user = await client().getUser(USER);

    expect(user.roleProfiles).toEqual(['Satış Çalışanı']);
    expect(user.roles).toEqual(['Sales User']);
    expect(user.fullName).toBe('Örnek Çalışan');
    expect(asked).toHaveLength(1);
    expect([...asked[0]!.searchParams.entries()]).toEqual([['user', USER]]);
  });

  it('leaves the role profiles unknown when the server refuses the read', async () => {
    mockServer.use(
      http.get(RECORD, record),
      http.get(READ, () => HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 })),
    );

    const user = await client().getUser(USER);

    expect(user.name).toBe(USER);
    expect(user.roleProfiles).toBeUndefined();
    expect(user.roles).toBeUndefined();
  });

  it('fails when the narrow read fails for another reason', async () => {
    mockServer.use(
      http.get(RECORD, record),
      http.get(READ, () => HttpResponse.json({}, { status: 500 })),
    );

    await expect(client().getUser(USER)).rejects.toMatchObject({ kind: 'unknown' });
  });

  it('refuses an answer for another user', async () => {
    mockServer.use(
      http.get(RECORD, record),
      http.get(READ, () =>
        HttpResponse.json({
          message: { user: 'baska@example.test', role_profiles: [], roles: [] },
        }),
      ),
    );

    await expect(client().getUser(USER)).rejects.toThrow('invalid_response');
  });
});

describe('listRoleProfiles (AJA-3611)', () => {
  const PROFILE_LIST = `${SITE}/api/v2/document/${encodeURIComponent('Role Profile')}`;
  const ROLE_LIST = `${SITE}/api/v2/document/Role`;
  const PROFILE = `${SITE}/api/resource/${encodeURIComponent('Role Profile')}/:name`;
  const PROFILE_ROLES: Record<string, string[] | null> = {
    Accounts: ['Accounts User'],
    'İzin Onaycısı': ['Leave Approver'],
    'Satış Çalışanı': ['Sales User'],
    Sistem: ['System Manager'],
    Gizli: null,
  };
  const DESK = new Set(['Accounts User', 'System Manager']);

  function serve(roleQueries: URL[] = []) {
    mockServer.use(
      http.get(PROFILE_LIST, () =>
        HttpResponse.json({
          data: Object.keys(PROFILE_ROLES).map((name) => ({ name })),
          has_next_page: false,
        }),
      ),
      http.get(PROFILE, ({ params }) => {
        const name = String(params['name']);
        const roles = PROFILE_ROLES[name];
        // The server hides the role table of this profile.
        if (roles === null) return HttpResponse.json({ data: { name } });
        return HttpResponse.json({ data: { name, roles: roles!.map((role) => ({ role })) } });
      }),
      http.get(ROLE_LIST, ({ request }) => {
        const url = new URL(request.url);
        roleQueries.push(url);
        const filters = JSON.parse(url.searchParams.get('filters') ?? '[]') as unknown[][];
        const asked = (filters.find((row) => row[0] === 'name')?.[2] ?? []) as string[];
        return HttpResponse.json({
          data: asked.filter((role) => DESK.has(role)).map((name) => ({ name, desk_access: 1 })),
          has_next_page: false,
        });
      }),
    );
  }

  it('lists only the profiles the server lets this account give', async () => {
    serve();

    const names = await client().listRoleProfiles();

    expect(names).toEqual(['İzin Onaycısı', 'Satış Çalışanı']);
  });

  it('asks the server which roles of the profiles have desk access', async () => {
    const asked: URL[] = [];
    serve(asked);

    await client().listRoleProfiles();

    expect(asked).toHaveLength(1);
    const filters = JSON.parse(asked[0]!.searchParams.get('filters') ?? '[]') as unknown[][];
    expect(filters).toContainEqual(['desk_access', '=', 1]);
    expect(filters.find((row) => row[0] === 'name')?.[2]).toEqual(
      expect.arrayContaining(['Accounts User', 'Leave Approver', 'Sales User', 'System Manager']),
    );
  });
  it('reads the next page while the server says there is one (AJA-3680)', async () => {
    // The first 100 profiles all hold a protected role. Profile 101 can be given.
    const all = Array.from(
      { length: 101 },
      (_, index) => `Profil ${String(index + 1).padStart(3, '0')}`,
    );
    const starts: string[] = [];
    mockServer.use(
      http.get(PROFILE_LIST, ({ request }) => {
        const url = new URL(request.url);
        const start = Number(url.searchParams.get('start') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '20');
        starts.push(String(start));
        return HttpResponse.json({
          data: all.slice(start, start + limit).map((name) => ({ name })),
          has_next_page: start + limit < all.length,
        });
      }),
      http.get(PROFILE, ({ params }) => {
        const name = String(params['name']);
        const role = name === all[100] ? 'Sales User' : 'System Manager';
        return HttpResponse.json({ data: { name, roles: [{ role }] } });
      }),
      http.get(ROLE_LIST, () => HttpResponse.json({ data: [], has_next_page: false })),
    );

    const names = await client().listRoleProfiles();

    expect(starts).toEqual(['0', '100']);
    expect(names).toEqual([all[100]]);
  });
});
