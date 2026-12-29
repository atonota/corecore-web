/**
 * Types of the "Identity" page. Field names follow the contract
 * `platform_core-identity-console.openapi.json`.
 */
import type { RequestOptions } from '../runtime';

export type Environment = 'test' | 'live';

export interface Organization {
  organization: string;
  organization_name: string;
  /** True when the person owns the organization. The server still decides on every write. */
  can_manage: boolean;
}
export interface Organizations {
  /** False when the person has no account in the identity service yet. */
  account_ready: boolean;
  /** Address of the identity service. `null` when the server sent an address that is not HTTPS. */
  service_url: string | null;
  /** The page where an invited person accepts. `null` when the server sent no HTTPS address. */
  invitation_url: string | null;
  organizations: Organization[];
}
export interface Application {
  client_id: string;
  application_name: string;
  environment: Environment;
}
export interface ApplicationDetail extends Application {
  redirect_uris: string[];
}
export interface Invitation {
  email: string;
  status: 'Invited' | 'Accepted';
  /** The last e-mail of a waiting invitation did not leave the service. */
  email_failed: boolean;
}
export interface InviteResult {
  status: Invitation['status'];
  /** False: an e-mail was queued or sent just before, so no new one follows. Null: the service does not say. */
  email_queued: boolean | null;
}
export interface Usage {
  /** Calendar month as `YYYY-MM`. */
  month: string;
  active_users: number;
  free_limit: number;
  free_remaining: number;
}

/** The nine endpoints. The server checks the person's rights on every call. */
export interface IdentityClient {
  listOrganizations: (options: RequestOptions) => Promise<Organizations>;
  createOrganization: (name: string, options: RequestOptions) => Promise<void>;
  listApplications: (organization: string, options: RequestOptions) => Promise<Application[]>;
  getApplication: (
    organization: string,
    clientId: string,
    options: RequestOptions,
  ) => Promise<ApplicationDetail>;
  registerApplication: (
    organization: string,
    name: string,
    environment: Environment,
    options: RequestOptions,
  ) => Promise<Application>;
  /** Needs a sign-in made in the last 300 seconds. An older one gives `ReauthenticationRequired`. */
  addReturnAddress: (clientId: string, address: string, options: RequestOptions) => Promise<void>;
  listInvitations: (clientId: string, options: RequestOptions) => Promise<Invitation[]>;
  /**
   * Needs a sign-in made in the last 300 seconds, like `addReturnAddress`.
   * Returns the state. An earlier invitation keeps its own, for example `Accepted`.
   */
  inviteMember: (clientId: string, email: string, options: RequestOptions) => Promise<InviteResult>;
  getUsage: (organization: string, options: RequestOptions) => Promise<Usage>;
}
