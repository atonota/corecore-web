/**
 * Mock server of the "Identity" page. It follows `platform_core-identity-console.openapi.json`.
 * All names and addresses are samples. No request leaves the browser.
 *
 * Three organizations are listed. The person owns the first one and only reads the second one.
 * The person has just lost the third one: the list still shows it, but every request for it and
 * for its application gets 403.
 */
import { http, type JsonBodyType } from 'msw';

import { addressProblem, emailProblem } from '@/modules/identity/address';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
type Mode =
  | 'ready'
  | 'not-configured'
  | 'no-account'
  | 'sign-in-again'
  | 'no-organization'
  | 'stale-sign-in'
  | 'unknown-result'
  /** The writes in an organization answer 503 and save the record `LATE_SAVE_MS` later. */
  | 'late-save'
  /** The daily e-mail limit is reached, and an earlier e-mail did not leave. */
  | 'mail-limit'
  | 'session-ended'
  /** The session is open for reading and ends at the next write. */
  | 'session-ends-on-write';

/** The site's server gives up after 5 seconds. The service was seen to end 5.5 seconds later. */
const LATE_SAVE_MS = 5500;

interface SampleApplication {
  client_id: string;
  organization: string;
  application_name: string;
  environment: string;
  redirect_uris: string[];
  invitations: { email: string; status: string }[];
}

const clientId = (digit: string) => `idpass-${digit.repeat(32)}`;
/** The organization and the application that the person may not see. */
export const FOREIGN_ORGANIZATION = 'org-0003';
export const FOREIGN_CLIENT_ID = clientId('3');
/** This text must never reach the page. */
export const FOREIGN_APPLICATION_NAME = 'Başka kurumun gizli uygulaması';

const organizations = () => [
  {
    organization: 'org-0001',
    organization_name:
      'Örnek Uluslararası Danışmanlık Mühendislik Yazılım Ticaret ve Sanayi Anonim Şirketi',
    can_manage: true,
  },
  { organization: 'org-0002', organization_name: 'Örnek Kitabevi', can_manage: false },
  { organization: FOREIGN_ORGANIZATION, organization_name: 'Örnek Atölye', can_manage: true },
];
const applications = (): SampleApplication[] => [
  {
    client_id: clientId('8'),
    organization: 'org-0001',
    application_name: 'Müşteri siparişleri ve teslimat takibi için kullanılan örnek mağaza',
    environment: 'live',
    redirect_uris: [
      'https://magaza.example.test/giris/donus',
      'https://cok-uzun-bir-alt-alan-adi.magaza.example.test/hesap/giris/tamamlandi/geri-donus-adresi?kaynak=kimlik-hizmeti&dil=tr',
    ],
    invitations: [
      { email: 'ayse@example.test', status: 'Accepted' },
      { email: 'cok-uzun-bir-ad-ve-soyad.birim-yoneticisi@magaza.example.test', status: 'Invited' },
    ],
  },
  {
    client_id: clientId('2'),
    organization: 'org-0002',
    application_name: 'Kitap okuma uygulaması',
    environment: 'test',
    redirect_uris: ['https://kitap.example.test/donus'],
    invitations: [],
  },
  {
    client_id: clientId('7'),
    organization: 'org-0002',
    // The longest name without a space.
    application_name: 'BoşluksuzUzunUygulamaAdı'.repeat(6).slice(0, 140),
    environment: 'test',
    redirect_uris: [],
    invitations: [],
  },
  {
    client_id: FOREIGN_CLIENT_ID,
    organization: FOREIGN_ORGANIZATION,
    application_name: FOREIGN_APPLICATION_NAME,
    environment: 'live',
    redirect_uris: ['https://gizli.example.test/donus'],
    invitations: [{ email: 'gizli@example.test', status: 'Accepted' }],
  },
];

export const identityMockState = {
  mode: 'ready' as Mode,
  organizations: organizations(),
  applications: applications(),
};

export function resetIdentityState(mode: Mode = 'ready'): void {
  identityMockState.mode = mode;
  identityMockState.organizations = mode === 'no-organization' ? [] : organizations();
  identityMockState.applications = applications();
}

export function identityHandlers(
  guard: Guard,
  message: (body: JsonBodyType) => Response,
  apiError: (status: number, type: string, extra?: Record<string, unknown>) => Response,
) {
  const path = (name: string) => `*/api/method/platform_core.api.identity_console.${name}`;
  const forbidden = () => apiError(403, 'IdentityConsoleForbidden');
  const invalid = () => apiError(400, 'InvalidInput');
  const uncertain = () => apiError(503, 'IdentityServiceUnavailable');

  /** The checks before every endpoint. */
  const refused = (request: Request, write = false): Response | undefined => {
    const denied = guard(request, { write });
    if (denied) return denied;
    const { mode } = identityMockState;
    if (mode === 'session-ended' || (write && mode === 'session-ends-on-write'))
      return apiError(401, 'SessionExpired', { session_expired: 1 });
    if (identityMockState.mode === 'not-configured')
      return apiError(503, 'IdentityConsoleNotConfigured');
    if (identityMockState.mode === 'sign-in-again')
      return apiError(409, 'IdentityConsoleSignInAgain');
    return undefined;
  };
  /** The write needs a sign-in made in the last 300 seconds. Nothing is saved before this check. */
  const stale = (request: Request) =>
    identityMockState.mode === 'stale-sign-in'
      ? apiError(403, 'ReauthenticationRequired', {
          error: 'reauthentication_required',
          reauthentication_url: `${new URL(request.url).origin}/api/method/sign_in.start?prompt=login&max_age=0&acr_values=employee`,
        })
      : undefined;
  /** Saves now, or after the 503 of a slow service. */
  const save = (write: () => void) => {
    if (identityMockState.mode !== 'late-save') return void write();
    setTimeout(write, LATE_SAVE_MS);
    return uncertain();
  };
  const mine = (id: unknown) =>
    id === FOREIGN_ORGANIZATION
      ? undefined
      : identityMockState.organizations.find((item) => item.organization === id);
  const owned = (id: unknown) => (mine(id)?.can_manage ? mine(id) : undefined);
  const find = (id: unknown) => identityMockState.applications.find((x) => x.client_id === id);
  const query = (request: Request, name: string) => new URL(request.url).searchParams.get(name);
  const body = async (request: Request) => (await request.json()) as Record<string, unknown>;
  const brief = ({ client_id, application_name, environment }: SampleApplication) => ({
    client_id,
    application_name,
    environment,
  });

  return [
    http.get(path('list_organizations'), ({ request }) => {
      const ready = identityMockState.mode !== 'no-account';
      return (
        refused(request) ??
        message({
          account_ready: ready,
          service_url: 'https://kimlik.example.test/',
          invitation_url: 'https://kimlik.example.test/invitations',
          organizations: ready ? identityMockState.organizations : [],
        })
      );
    }),
    http.post(path('create_organization'), async ({ request }) => {
      const denied = refused(request, true);
      if (denied) return denied;
      const { organization_name } = await body(request);
      if (
        typeof organization_name !== 'string' ||
        !organization_name.trim() ||
        organization_name.length > 140
      )
        return invalid();
      const created = {
        organization: `org-1${String(identityMockState.organizations.length).padStart(3, '0')}`,
        organization_name,
      };
      identityMockState.organizations.push({ ...created, can_manage: true });
      return message(created);
    }),
    http.get(path('list_applications'), ({ request }) => {
      const denied = refused(request);
      if (denied) return denied;
      const organization = query(request, 'organization');
      if (!mine(organization)) return forbidden();
      return message({
        organization,
        applications: identityMockState.applications
          .filter((item) => item.organization === organization)
          .map(brief),
      });
    }),
    http.get(path('get_application'), ({ request }) => {
      const denied = refused(request);
      if (denied) return denied;
      const item = find(query(request, 'client_id'));
      if (!item || !mine(item.organization)) return forbidden();
      return message({
        ...brief(item),
        organization: item.organization,
        redirect_uris: item.redirect_uris,
      });
    }),
    http.post(path('register_application'), async ({ request }) => {
      const denied = refused(request, true);
      if (denied) return denied;
      const { organization, application_name, environment } = await body(request);
      if (!owned(organization)) return forbidden();
      if (
        typeof application_name !== 'string' ||
        application_name.length > 140 ||
        !['test', 'live'].includes(String(environment))
      )
        return invalid();
      const created: SampleApplication = {
        client_id: `idpass-${String(identityMockState.applications.length).padStart(32, '0')}`,
        organization: String(organization),
        application_name,
        environment: String(environment),
        redirect_uris: [],
        invitations: [],
      };
      // As in the real service: one name for each organization and environment.
      const taken = () =>
        identityMockState.applications.some(
          (item) =>
            item.organization === created.organization &&
            item.environment === created.environment &&
            item.application_name.toLocaleLowerCase('tr') ===
              application_name.toLocaleLowerCase('tr'),
        );
      if (taken()) return apiError(409, 'IdentityConsoleConflict');
      const late = save(() => {
        if (!taken()) identityMockState.applications.push(created);
      });
      if (late) return late;
      // The service saved the record, but its reply was lost.
      if (identityMockState.mode === 'unknown-result') return uncertain();
      return message({ ...brief(created), organization: created.organization });
    }),
    http.post(path('add_return_address'), async ({ request }) => {
      const denied = refused(request, true) ?? stale(request);
      if (denied) return denied;
      const { client_id, redirect_uri } = await body(request);
      const item = find(client_id);
      if (!item || !owned(item.organization)) return forbidden();
      const address = String(redirect_uri);
      // The page's check follows the rule of the real service, so the mock uses the same rule.
      if (addressProblem(address)) return invalid();
      if (!item.redirect_uris.includes(address)) {
        if (item.redirect_uris.length >= 50) return invalid();
        const late = save(() => item.redirect_uris.push(address));
        if (late) return late;
      }
      return message({ client_id: item.client_id, redirect_uri: address });
    }),
    http.get(path('list_invitations'), ({ request }) => {
      const denied = refused(request);
      if (denied) return denied;
      const item = find(query(request, 'client_id'));
      if (!item || !owned(item.organization)) return forbidden();
      return message({
        client_id: item.client_id,
        invitations: item.invitations.map((entry) => ({
          ...entry,
          email_failed: identityMockState.mode === 'mail-limit' && entry.status === 'Invited',
        })),
      });
    }),
    http.post(path('invite_member'), async ({ request }) => {
      const denied = refused(request, true) ?? stale(request);
      if (denied) return denied;
      const { client_id, email } = await body(request);
      const item = find(client_id);
      if (!item || !owned(item.organization)) return forbidden();
      const address = String(email).trim().toLowerCase();
      if (emailProblem(address)) return invalid();
      if (identityMockState.mode === 'mail-limit')
        return apiError(429, 'IdentityConsoleSenderLimit');
      // The real service returns an earlier invitation as it is. It gives no conflict.
      let invitation = item.invitations.find((entry) => entry.email === address);
      const isNew = !invitation;
      if (!invitation) {
        const added = { email: address, status: 'Invited' };
        const late = save(() => item.invitations.push(added));
        if (late) return late;
        invitation = added;
      }
      return message({ client_id: item.client_id, ...invitation, email_queued: isNew });
    }),
    http.get(path('get_usage'), ({ request }) => {
      const denied = refused(request);
      if (denied) return denied;
      const organization = query(request, 'organization');
      if (!mine(organization)) return forbidden();
      return message({
        organization,
        month: '2026-12',
        active_users: 1240,
        free_limit: 10000,
        free_remaining: 8760,
      });
    }),
  ];
}
