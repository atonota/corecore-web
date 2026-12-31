// G-98: the sample user management endpoints of the admin page.
// Shapes follow `platform_core.api.identity.invite_user`, `set_user_role_profiles`,
// `get_user_role_profiles` and the
// Frappe record reads (`/api/v2/document`, `/api/resource`). The names are sample labels.
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { formatPersonName } from '@/app/locale/person-name';

/**
 * The sample server checks only the shape of an address, like `name@domain.tld` with Unicode
 * letters. The panel runs the full EAI and IDNA2008 check (CC-P278). The sample server does not
 * import that code, so the e2e pages that do not check e-mail do not download it.
 */
export const isEmailShape = (value: string): boolean =>
  /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(value);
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
// The preview of these addresses waits until the test calls `/__mock/davet/birak` (CW-P69).
const HELD_EMAIL = 'bekleyen.onizleme@example.test';
// Like `HELD_EMAIL`, then the held preview answers 503.
const HELD_FAILING_EMAIL = 'bekleyen.hata@example.test';
let releaseHeldPreviews: (() => void)[] = [];

/** Like the server, the digest belongs to the previewed input. A changed input does not match. */
function digestOf(body: Record<string, unknown>): string {
  const text = [
    'email',
    'first_name',
    'last_name',
    'second_last_name',
    'title',
    'pronunciation',
    'name_order',
  ]
    .map((key) => String(body[key] ?? (key === 'name_order' ? 'auto' : '')))
    .join('|');
  let hash = 0;
  for (const char of text) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash.toString(16).padStart(8, '0').repeat(8);
}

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

/**
 * A fault of the next role profile write (CW-P77). `lost-response`: the write is saved, then the
 * connection drops. `not-applied`: the write answers 500 and saves nothing. `rights-removed`: the
 * write answers 500, then the reads of that user answer 403. `read-fails`: the write answers 500,
 * then the next record read answers 500 once. Each fault hits one write only.
 */
export type AssignFault =
  'none' | 'lost-response' | 'not-applied' | 'rights-removed' | 'read-fails';

export const userAdminState = {
  users: sampleUsers(),
  previewedBody: null as string | null,
  assignFault: 'none' as AssignFault,
  /** Users whose reads answer 403 after `rights-removed`. */
  revoked: new Set<string>(),
  /** Record reads that answer 500 after `read-fails`. */
  failingReads: 0,
};

export function resetUserAdminState(): void {
  userAdminState.users = sampleUsers();
  userAdminState.previewedBody = null;
  releaseHeldPreviews = [];
  userAdminState.assignFault = 'none';
  userAdminState.revoked = new Set();
  userAdminState.failingReads = 0;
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
      const name = String(params.name);
      if (userAdminState.revoked.has(name)) return apiError(403, 'PermissionError');
      if (userAdminState.failingReads > 0) {
        userAdminState.failingReads -= 1;
        return apiError(500, 'InternalServerError');
      }
      const user = userAdminState.users.get(name);
      return user
        ? HttpResponse.json({ data: asRecord(user) })
        : apiError(404, 'DoesNotExistError');
    }),

    http.get('*/api/method/platform_core.api.identity.get_user_role_profiles', ({ request }) => {
      const denied = guard(request, { write: false });
      if (denied) return denied;
      const name = new URL(request.url).searchParams.get('user') ?? '';
      const user = userAdminState.users.get(name);
      if (!user || userAdminState.revoked.has(name)) return apiError(403, 'PermissionError');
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

    // Mock-only test endpoint that releases the held invitation previews.
    http.post('*/__mock/davet/birak', () => {
      const waiting = releaseHeldPreviews;
      releaseHeldPreviews = [];
      for (const release of waiting) release();
      return HttpResponse.json({ released: waiting.length });
    }),
    http.post('*/api/method/platform_core.api.identity.invite_user', async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      const email = typeof body?.['email'] === 'string' ? body['email'] : '';
      if (!isEmailShape(email)) return apiError(400, 'InvalidInput');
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
      const digest = digestOf(body ?? {});
      if (body?.['dry_run'] === true) {
        userAdminState.previewedBody = fingerprint;
        if (email === HELD_EMAIL || email === HELD_FAILING_EMAIL) {
          await new Promise<void>((release) => releaseHeldPreviews.push(release));
          if (email === HELD_FAILING_EMAIL) return apiError(503, 'IdentityServiceUnavailable');
        }
        return message({
          display_name: displayName,
          dry_run: true,
          subject: null,
          preview_digest: digest,
          previews: [{ operation: 'create_user', target: email, destructive: false }],
        });
      }
      if (body?.['dry_run'] !== false || body['preview_digest'] !== digest)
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
        const fault = userAdminState.assignFault;
        userAdminState.assignFault = 'none';
        if (fault === 'rights-removed') userAdminState.revoked.add(user.name);
        if (fault === 'read-fails') userAdminState.failingReads = 1;
        if (fault !== 'none' && fault !== 'lost-response')
          return apiError(500, 'InternalServerError');
        user.role_profiles = profiles.map(String);
        // The write is saved, but the answer never reaches the browser.
        if (fault === 'lost-response') return HttpResponse.error();
        return message({
          user: user.name,
          role_profiles: user.role_profiles,
          roles: roles(user.role_profiles),
        });
      },
    ),
  ];
}
