// Lazy-loaded HTTP client of the "Identity" page. The browser calls only its own site; the
// site's server calls the identity service. All calls go through the shared ApiClient, so CSRF,
// session expiry and origin rules stay in one place. Replies keep only the contract fields.
import type { ApiClient } from '@/api';

import { object, text } from '../contracts';
import type { Application, IdentityClient, Invitation, Organization } from './model';

const refuse = (): never => {
  throw new Error('invalid_response');
};
const list = <T>(value: unknown, read: (item: Record<string, unknown>) => T): T[] =>
  Array.isArray(value) ? value.map((item) => read(object(item))) : refuse();
const flag = (value: unknown) => (typeof value === 'boolean' ? value : refuse());
const count = (value: unknown) =>
  Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : refuse();

/** The person opens this address in a new tab. Only a plain HTTPS address is accepted. */
function httpsAddress(value: unknown): string | null {
  try {
    const url = new URL(text(value));
    return url.protocol === 'https:' && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

const application = (row: Record<string, unknown>): Application => ({
  client_id: text(row['client_id']),
  application_name: text(row['application_name']),
  environment:
    row['environment'] === 'test' || row['environment'] === 'live' ? row['environment'] : refuse(),
});

const invitationStatus = (value: unknown): Invitation['status'] =>
  value === 'Invited' || value === 'Accepted' ? value : refuse();

export function createIdentityClient(api: ApiClient): IdentityClient {
  /** `own` names the field of the reply that must repeat the requested value. */
  async function call(
    method: 'GET' | 'POST',
    endpoint: string,
    values: Record<string, string>,
    signal: AbortSignal | undefined,
    own?: string,
  ) {
    const response = await api.requestDocument({
      method,
      path: `/api/method/platform_core.api.identity_console.${endpoint}`,
      [method === 'GET' ? 'query' : 'body']: values,
      signal,
    });
    if (!response.ok) {
      const { error, body } = response;
      // The page checks this address before it shows a link.
      throw error.code === 'ReauthenticationRequired'
        ? Object.assign(error, { reauthenticationUrl: object(body)['reauthentication_url'] })
        : error;
    }
    const message = object(object(response.body)['message']);
    if (own && message[own] !== values[own]) refuse();
    return message;
  }

  return {
    async listOrganizations({ signal }) {
      const message = await call('GET', 'list_organizations', {}, signal);
      return {
        account_ready: flag(message['account_ready']),
        service_url: httpsAddress(message['service_url']),
        invitation_url: httpsAddress(message['invitation_url']),
        organizations: list(message['organizations'], (row): Organization => ({
          organization: text(row['organization']),
          organization_name: text(row['organization_name']),
          can_manage: flag(row['can_manage']),
        })),
      };
    },
    async createOrganization(organization_name, { signal }) {
      await call('POST', 'create_organization', { organization_name }, signal);
    },
    async listApplications(organization, { signal }) {
      const message = await call(
        'GET',
        'list_applications',
        { organization },
        signal,
        'organization',
      );
      return list(message['applications'], application);
    },
    async getApplication(organization, client_id, { signal }) {
      const message = await call('GET', 'get_application', { client_id }, signal, 'client_id');
      if (message['organization'] !== organization) refuse();
      const uris = message['redirect_uris'];
      return {
        ...application(message),
        redirect_uris: Array.isArray(uris) ? uris.map(text) : refuse(),
      };
    },
    async registerApplication(organization, application_name, environment, { signal }) {
      return application(
        await call(
          'POST',
          'register_application',
          { organization, application_name, environment },
          signal,
          'organization',
        ),
      );
    },
    async addReturnAddress(client_id, redirect_uri, { signal }) {
      await call('POST', 'add_return_address', { client_id, redirect_uri }, signal, 'client_id');
    },
    async listInvitations(client_id, { signal }) {
      const message = await call('GET', 'list_invitations', { client_id }, signal, 'client_id');
      return list(message['invitations'], (row): Invitation => ({
        email: text(row['email']),
        status: invitationStatus(row['status']),
        // A site of an older version does not send this field.
        email_failed: row['email_failed'] === true,
      }));
    },
    async inviteMember(client_id, email, { signal }) {
      const message = await call(
        'POST',
        'invite_member',
        { client_id, email },
        signal,
        'client_id',
      );
      const queued = message['email_queued'];
      return {
        status: invitationStatus(message['status']),
        email_queued: typeof queued === 'boolean' ? queued : null,
      };
    },
    async getUsage(organization, { signal }) {
      const message = await call('GET', 'get_usage', { organization }, signal, 'organization');
      const month = text(message['month']);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) refuse();
      return {
        month,
        active_users: count(message['active_users']),
        free_limit: count(message['free_limit']),
        free_remaining: count(message['free_remaining']),
      };
    },
  };
}
