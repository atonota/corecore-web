// G-98: the user management endpoints of the "Administration" page.
//
// This file stays out of the first load. The module client loads it with `import()` only when
// the "Users" section opens. Every request goes through the shared client (SZ-5):
// `listDocuments` and `requestDocument` own the site root, the CSRF header, the timeout and the
// session handling. The server checks the "Tenant Admin" role on every request.
import { ApiError, type ApiClient } from '../../api';
import type { InviteInput, UserAdminClient, UserRecord, TenantUser } from '../runtime';

const METHOD = '/api/method/platform_core.api.identity';
const PAGE = 20;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function invalid(): never {
  throw new Error('invalid_response');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : invalid();
}

function optionalText(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : text(value);
}

/** A child table the server may hide. `undefined` means the caller cannot read it. */
function childValues(value: unknown, field: string): string[] | undefined {
  if (value === null || value === undefined) return undefined;
  if (!Array.isArray(value)) return invalid();
  return value.map((row) => (isRecord(row) ? text(row[field]) : invalid()));
}

function parseUser(value: unknown): TenantUser {
  if (!isRecord(value)) return invalid();
  const name = text(value['name']);
  return {
    name,
    fullName: optionalText(value['full_name']) ?? name,
    enabled: value['enabled'] === 1 || value['enabled'] === true,
    lastLogin: optionalText(value['last_login']),
  };
}

async function request(
  api: ApiClient,
  method: 'GET' | 'POST',
  path: string,
  signal: AbortSignal | undefined,
  body?: Record<string, unknown>,
  query?: Record<string, string>,
): Promise<unknown> {
  const response = await api.requestDocument({
    method,
    path,
    ...(body === undefined ? {} : { body }),
    ...(query === undefined ? {} : { query }),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw response.error;
  return response.body;
}

/** `/api/resource` answers in `data`, `/api/method` in `message`. */
function envelope(body: unknown, key: 'data' | 'message'): unknown {
  return isRecord(body) ? body[key] : invalid();
}

function inviteBody(input: InviteInput, dryRun: boolean): Record<string, unknown> {
  return {
    email: input.email,
    ...(input.firstName ? { first_name: input.firstName } : {}),
    ...(input.lastName ? { last_name: input.lastName } : {}),
    ...(input.secondLastName ? { second_last_name: input.secondLastName } : {}),
    ...(input.pronunciation ? { pronunciation: input.pronunciation } : {}),
    ...(input.nameOrder ? { name_order: input.nameOrder } : {}),
    dry_run: dryRun,
  };
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(text) : invalid());

/** The role profiles and roles of a tenant user. `undefined` when the server refuses (403). */
async function readRoleProfiles(
  api: ApiClient,
  user: string,
  signal: AbortSignal | undefined,
): Promise<{ roleProfiles: string[]; roles: string[] } | undefined> {
  let body: unknown;
  try {
    body = await request(api, 'GET', `${METHOD}.get_user_role_profiles`, signal, undefined, {
      user,
    });
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'forbidden') return undefined;
    throw error;
  }
  const result = envelope(body, 'message');
  if (!isRecord(result) || result['user'] !== user) return invalid();
  return { roleProfiles: strings(result['role_profiles']), roles: strings(result['roles']) };
}

/** The server refuses these roles in a profile (`user_admin.PROTECTED_ROLES`). */
const PROTECTED_ROLES = ['Administrator', 'System Manager'];

/** The roles of a profile. `undefined` when the server hides the role table or the profile. */
async function readProfileRoles(
  api: ApiClient,
  name: string,
  signal: AbortSignal | undefined,
): Promise<{ name: string; roles: string[] | undefined }> {
  const path = `/api/resource/${encodeURIComponent('Role Profile')}/${encodeURIComponent(name)}`;
  let body: unknown;
  try {
    body = await request(api, 'GET', path, signal);
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'forbidden') return { name, roles: undefined };
    throw error;
  }
  const data = envelope(body, 'data');
  if (!isRecord(data)) return invalid();
  return { name, roles: childValues(data['roles'], 'role') };
}

/** The roles of this list that open the desk. The server answers page by page. */
async function deskRoles(
  api: ApiClient,
  roles: string[],
  signal: AbortSignal | undefined,
): Promise<string[]> {
  if (roles.length === 0) return [];
  const found: string[] = [];
  for (let start = 0; ; start += 100) {
    const page = await api.listDocuments(
      'Role',
      {
        fields: ['name', 'desk_access'],
        filters: [
          ['name', 'in', roles],
          ['desk_access', '=', 1],
        ],
        orderBy: 'name asc',
        start,
        limit: 100,
      },
      signal ? { signal } : {},
    );
    for (const row of page.data) {
      if (!isRecord(row)) return invalid();
      // A server that does not filter still gives the field. A role without desk access stays open.
      if (row['desk_access'] === 1 || row['desk_access'] === true) found.push(text(row['name']));
    }
    if (!page.hasNextPage) return found;
  }
}

export function createUserAdminClient(api: ApiClient): UserAdminClient {
  return {
    async listUsers({ start }, { signal } = {}) {
      const page = await api.listDocuments(
        'User',
        {
          fields: ['name', 'full_name', 'enabled', 'last_login'],
          orderBy: 'full_name asc',
          start,
          limit: PAGE,
        },
        signal ? { signal } : {},
      );
      return { users: page.data.map(parseUser), hasNext: page.hasNextPage };
    },

    async getUser(name, { signal } = {}): Promise<UserRecord> {
      // AJA-913: the record has no role tables for the "Tenant Admin" role (level 1 stays closed).
      // The narrow read gives only the role profiles and the roles of a user of this tenant.
      const [body, assigned] = await Promise.all([
        request(api, 'GET', `/api/resource/User/${encodeURIComponent(name)}`, signal),
        readRoleProfiles(api, name, signal),
      ]);
      const data = envelope(body, 'data');
      if (!isRecord(data)) return invalid();
      return { ...parseUser(data), ...(assigned ?? {}) };
    },

    async listRoleProfiles({ signal } = {}) {
      // AJA-3611: the list shows only the profiles the server lets this account give.
      // `set_user_role_profiles` refuses a profile with a protected role or a desk role.
      // The screen reads the same facts from the server and follows its decision.
      // The server answers page by page (AJA-3680). Every page is read.
      const names: string[] = [];
      for (let start = 0; ; start += 100) {
        const page = await api.listDocuments(
          'Role Profile',
          { fields: ['name'], orderBy: 'name asc', start, limit: 100 },
          signal ? { signal } : {},
        );
        for (const row of page.data) names.push(isRecord(row) ? text(row['name']) : invalid());
        if (!page.hasNextPage) break;
      }
      const profiles = await Promise.all(names.map((name) => readProfileRoles(api, name, signal)));
      const asked = [...new Set(profiles.flatMap((profile) => profile.roles ?? []))].sort();
      const closed = new Set([...PROTECTED_ROLES, ...(await deskRoles(api, asked, signal))]);
      return profiles
        .filter(({ roles }) => roles !== undefined && !roles.some((role) => closed.has(role)))
        .map(({ name }) => name);
    },

    async getRoleProfile(name, { signal } = {}) {
      const path = `/api/resource/${encodeURIComponent('Role Profile')}/${encodeURIComponent(name)}`;
      const data = envelope(await request(api, 'GET', path, signal), 'data');
      if (!isRecord(data)) return invalid();
      return { name: text(data['name']), roles: childValues(data['roles'], 'role') ?? [] };
    },

    async previewInvite(input, { signal } = {}) {
      const body = await request(
        api,
        'POST',
        `${METHOD}.invite_user`,
        signal,
        inviteBody(input, true),
      );
      const result = envelope(body, 'message');
      if (!isRecord(result)) return invalid();
      const digest = text(result['preview_digest']);
      if (!/^[0-9a-f]{64}$/.test(digest)) return invalid();
      const previews = Array.isArray(result['previews']) ? result['previews'] : invalid();
      const displayName = optionalText(result['display_name']);
      return {
        digest,
        ...(displayName ? { displayName } : {}),
        operations: previews.map((row) => {
          if (!isRecord(row)) return invalid();
          const target = optionalText(row['target']);
          return {
            operation: text(row['operation']),
            ...(target ? { target } : {}),
            destructive: row['destructive'] === true,
          };
        }),
      };
    },

    async sendInvite(input, digest, { signal } = {}) {
      const body = await request(api, 'POST', `${METHOD}.invite_user`, signal, {
        ...inviteBody(input, false),
        preview_digest: digest,
      });
      const result = envelope(body, 'message');
      if (!isRecord(result) || result['dry_run'] !== false) invalid();
    },

    async setRoleProfiles(user, roleProfiles, { signal } = {}) {
      const body = await request(api, 'POST', `${METHOD}.set_user_role_profiles`, signal, {
        user,
        role_profiles: roleProfiles,
      });
      const result = envelope(body, 'message');
      if (!isRecord(result)) return invalid();
      return { roleProfiles: strings(result['role_profiles']), roles: strings(result['roles']) };
    },
  };
}
