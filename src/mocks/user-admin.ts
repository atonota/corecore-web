// G-98: the sample user management endpoints of the admin page.
// Shapes follow `platform_core.api.identity.invite_user`, `set_user_role_profiles`,
// `get_user_role_profiles` and the
// Frappe record reads (`/api/v2/document`, `/api/resource`). The names are sample labels.
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { formatPersonName, isValidEmail } from '@/app/locale/international';
import { SAMPLE_USER } from './fixtures';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
type Message = (body: JsonBodyType) => Response;
type ApiError = (status: number, excType: string) => Response;
type ListRows = (rows: Record<string, unknown>[], url: URL) => Response | undefined;

interface SampleTenantUser {
  name: string;
  full_name: string;
  enabled: 0 | 1;
  last_login: string | null;
  role_profiles: string[];
}

const PROFILES: Record<string, string[]> = {
  'Satış Çalışanı': ['Website User', 'Sales User'],
  'İzin Onaycısı': ['Website User', 'Leave Approver'],
  // A desk profile. The server refuses it for a "Tenant Admin", so the panel does not list it.
  'Sistem Profili': ['System Manager'],
};
// The server answers 503 for this address, like a site without identity-sync (AJA-3611).
const NO_SERVICE_EMAIL = 'hizmet.yok@example.test';
// The preview passes for this address. Then the send answers 503 (AJA-3681).
const SEND_DOWN_EMAIL = 'gonderim.yok@example.test';
const DIGEST = 'e'.repeat(64);

function sampleUsers(): Map<string, SampleTenantUser> {
  const rows: SampleTenantUser[] = [
    {
      name: SAMPLE_USER,
      full_name: 'Örnek Kişi',
      enabled: 1,
      last_login: '2026-11-24 14:32:00',
      role_profiles: ['Satış Çalışanı'],
    },
    {
      name: 'ornek.calisan@example.test',
      full_name: 'Örnek Çalışan',
      enabled: 1,
      last_login: null,
      role_profiles: ['Satış Çalışanı'],
    },
    {
      name: 'ornek.eski.calisan.uzun.adres@example.test',
      full_name: 'Örnek Eski Çalışan',
      enabled: 0,
      last_login: null,
      role_profiles: [],
    },
  ];
  return new Map(rows.map((row) => [row.name, row]));
}

export const userAdminState: {
  users: Map<string, SampleTenantUser>;
  previewedBody: string | null;
} = { users: sampleUsers(), previewedBody: null };

export function resetUserAdminState(): void {
  userAdminState.users = sampleUsers();
  userAdminState.previewedBody = null;
}

const roles = (profiles: string[]) =>
  [...new Set(profiles.flatMap((name) => PROFILES[name] ?? []))].sort();

function asRecord(user: SampleTenantUser) {
  return {
    name: user.name,
    full_name: user.full_name,
    enabled: user.enabled,
    last_login: user.last_login,
    // The "Tenant Admin" role has no level 1 right on User. Frappe empties the two tables.
    role_profiles: [],
    roles: [],
  };
}

export function userAdminHandlers(
  guard: Guard,
  message: Message,
  apiError: ApiError,
  listRows: ListRows,
) {
  return [
    http.get('*/api/v2/document/:doctype', ({ request, params }) => {
      const doctype = String(params.doctype);
      if (doctype !== 'User' && doctype !== 'Role Profile') return undefined;
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const rows =
        doctype === 'User'
          ? [...userAdminState.users.values()].map(asRecord)
          : Object.keys(PROFILES).map((name) => ({ name }));
      return listRows(rows, new URL(request.url)) ?? apiError(417, 'ValidationError');
    }),

    http.get('*/api/resource/User/:name', ({ request, params }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const user = userAdminState.users.get(String(params.name));
      return user
        ? HttpResponse.json({ data: asRecord(user) })
        : apiError(404, 'DoesNotExistError');
    }),

    http.get('*/api/method/platform_core.api.identity.get_user_role_profiles', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const user = userAdminState.users.get(new URL(request.url).searchParams.get('user') ?? '');
      if (!user) return apiError(403, 'PermissionError');
      return message({
        user: user.name,
        role_profiles: [...user.role_profiles].sort(),
        roles: roles(user.role_profiles),
      });
    }),

    http.get('*/api/resource/Role%20Profile/:name', ({ request, params }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const name = String(params.name);
      const profile = PROFILES[name];
      return profile
        ? HttpResponse.json({ data: { name, roles: profile.map((role) => ({ role })) } })
        : apiError(404, 'DoesNotExistError');
    }),

    http.post('*/api/method/platform_core.api.identity.invite_user', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      const email = typeof body?.['email'] === 'string' ? body['email'] : '';
      if (!isValidEmail(email)) return apiError(400, 'InvalidInput');
      const nameOrder = body?.['name_order'];
      if (
        nameOrder !== undefined &&
        nameOrder !== 'auto' &&
        nameOrder !== 'given_first' &&
        nameOrder !== 'family_first'
      ) {
        return apiError(400, 'InvalidInput');
      }
      if (userAdminState.users.has(email)) return apiError(409, 'IdentityConflict');
      if (email === NO_SERVICE_EMAIL) return apiError(503, 'IdentityServiceUnavailable');
      const displayName = formatPersonName(
        {
          firstName: typeof body?.['first_name'] === 'string' ? body['first_name'] : '',
          lastName: typeof body?.['last_name'] === 'string' ? body['last_name'] : '',
          secondLastName:
            typeof body?.['second_last_name'] === 'string' ? body['second_last_name'] : '',
          title: typeof body?.['title'] === 'string' ? body['title'] : '',
          pronunciation: typeof body?.['pronunciation'] === 'string' ? body['pronunciation'] : '',
        },
        {
          nameOrder: typeof nameOrder === 'string' ? nameOrder : 'auto',
          language: typeof body?.['language'] === 'string' ? body['language'] : 'tr',
        },
      );
      const fingerprint = JSON.stringify({
        email,
        first_name: body?.['first_name'] ?? '',
        last_name: body?.['last_name'] ?? '',
        second_last_name: body?.['second_last_name'] ?? '',
        title: body?.['title'] ?? '',
        pronunciation: body?.['pronunciation'] ?? '',
        name_order: nameOrder ?? 'auto',
      });
      if (body?.['dry_run'] === true) {
        userAdminState.previewedBody = fingerprint;
        return message({
          display_name: displayName,
          dry_run: true,
          subject: null,
          preview_digest: DIGEST,
          previews: [{ operation: 'create_user', target: email, destructive: false }],
        });
      }
      if (body?.['dry_run'] !== false || body['preview_digest'] !== DIGEST)
        return apiError(400, 'InvalidInput');
      if (userAdminState.previewedBody !== null && userAdminState.previewedBody !== fingerprint) {
        return apiError(409, 'IdentityConflict');
      }
      if (email === SEND_DOWN_EMAIL) return apiError(503, 'IdentityServiceUnavailable');
      // The Website User is made at the first sign-in, so the list does not change here.
      return message({
        display_name: displayName,
        dry_run: false,
        subject: 'ornek-konu',
        previews: [],
      });
    }),

    http.post(
      '*/api/method/platform_core.api.identity.set_user_role_profiles',
      async ({ request }) => {
        const denied = guard(request, { write: true });
        if (denied) return denied;
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        const user = userAdminState.users.get(String(body?.['user']));
        const profiles = body?.['role_profiles'];
        if (!user) return apiError(403, 'PermissionError');
        if (user.name === SAMPLE_USER) return apiError(403, 'PermissionError');
        if (!Array.isArray(profiles) || !profiles.every((name) => String(name) in PROFILES))
          return apiError(400, 'InvalidInput');
        // `user_admin.set_user_role_profiles` refuses a profile with a protected or desk role.
        if (profiles.some((name) => PROFILES[String(name)]?.includes('System Manager')))
          return apiError(403, 'PermissionError');
        user.role_profiles = profiles.map(String);
        return message({
          user: user.name,
          role_profiles: user.role_profiles,
          roles: roles(user.role_profiles),
        });
      },
    ),
  ];
}
