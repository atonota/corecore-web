/**
 * Operator mode and Customer 360 (CW-P37). Data comes only from the Press operator endpoints:
 * `press_tr.api.ops.search_customers` and `press_tr.api.ops.customer_overview`
 * (`contracts/openapi/press_tr.openapi.yaml`). The panel keeps no database of its own.
 * Both endpoints only read. This work adds no write action.
 *
 * AI contract: the parsers accept only the contract shape. Unknown fields are ignored. A response
 * without a required field throws `OperatorResponseError`, so the screen never guesses a value.
 */
import type { RequestOptions } from '../runtime';

/**
 * The operator role in the panel session. Keycloak gives it in `realm_access.roles` to members of
 * the `/platform-operator` group (contracts.md, O-86); the session carries it to the effective
 * roles of the boot data. The site manager still checks its own billing operator role
 * (`billingOperatorSession`) on every operator call. The role name carries no service name, so
 * the production bundle stays neutral (`scripts/check-dist-names.mjs`).
 */
export const OPERATOR_ROLE = 'platform-operator';

/** `true` only if the roles hold the operator role. Without role data the mode stays off. */
export function isOperator(roles: readonly string[] | undefined): boolean {
  return roles?.includes(OPERATOR_ROLE) ?? false;
}

/** One search hit: team name, company name and the number of sites that are not archived. */
export interface CustomerHit {
  team: string;
  title: string | null;
  enabled: boolean;
  siteCount: number;
}

export interface CustomerSearchPage {
  customers: CustomerHit[];
  hasNextPage: boolean;
}

export interface OperatorSite {
  name: string;
  status: string;
  plan: string | null;
  trialEnd: string | null;
  modules: string[];
}

export interface OperatorSubscription {
  name: string;
  documentType: string;
  documentName: string;
  site: string | null;
  plan: string | null;
  interval: string | null;
}

export type CollectionStage = 'clear' | 'open' | 'overdue' | 'suspended' | 'uncollectible';

export interface SupportRecord {
  name: string;
  status: string;
  administrator: boolean;
  requestedAt: string | null;
  approvedAt: string | null;
  expiresAt: string | null;
}

export interface CustomerOverview {
  team: {
    name: string;
    title: string | null;
    enabled: boolean;
    country: string | null;
    currency: string | null;
  };
  sites: OperatorSite[];
  hasMoreSites: boolean;
  paidPlan: { plan: string; periodEnd: string } | null;
  subscriptions: OperatorSubscription[];
  hasMoreSubscriptions: boolean;
  collectionStage: CollectionStage;
  supportRecords: SupportRecord[];
}

/** Read-only operator client. The live client is `ops-client.ts`. */
export interface OperatorClient {
  /** Searches teams by name. `query` has at least two letters or digits. Pages hold 20 rows. */
  searchCustomers(
    input: { query: string; start: number },
    options: RequestOptions,
  ): Promise<CustomerSearchPage>;
  /** Reads one team. Throws `OperatorNotFoundError` when Press has no such team. */
  customerOverview(team: string, options: RequestOptions): Promise<CustomerOverview>;
}

/** Rows in one search page. Press accepts 1 to 50. */
export const SEARCH_PAGE_SIZE = 20;

export class OperatorResponseError extends Error {
  /** AI contract: invalid operator data uses the shared response validation message. */
  readonly kind = 'invalid_response';

  constructor(field: string) {
    super(`The operator response has no valid ${field}.`);
    this.name = 'OperatorResponseError';
  }
}

export class OperatorNotFoundError extends Error {
  /** Read by the shared failure mapping (`../data.ts`): it becomes `notFound`. */
  readonly kind = 'not_found';
  constructor() {
    super('The customer team does not exist.');
    this.name = 'OperatorNotFoundError';
  }
}

const STAGES: readonly CollectionStage[] = [
  'clear',
  'open',
  'overdue',
  'suspended',
  'uncollectible',
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function record(value: unknown, field: string): Record<string, unknown> {
  if (!isRecord(value)) throw new OperatorResponseError(field);
  return value;
}

function text(row: Record<string, unknown>, field: string): string {
  const value = row[field];
  if (typeof value !== 'string') throw new OperatorResponseError(field);
  return value;
}

function optionalText(row: Record<string, unknown>, field: string): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new OperatorResponseError(field);
  return value;
}

function flag(row: Record<string, unknown>, field: string): boolean {
  const value = row[field];
  if (typeof value !== 'boolean') throw new OperatorResponseError(field);
  return value;
}

function list(row: Record<string, unknown>, field: string): unknown[] {
  const value = row[field];
  if (!Array.isArray(value)) throw new OperatorResponseError(field);
  return value;
}

/** Reads the `search_customers` message. */
export function parseCustomerSearch(message: unknown): CustomerSearchPage {
  const body = record(message, 'message');
  return {
    customers: list(body, 'customers').map((item) => {
      const row = record(item, 'customers');
      const count = row['site_count'];
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
        throw new OperatorResponseError('site_count');
      }
      return {
        team: text(row, 'team'),
        title: optionalText(row, 'title'),
        enabled: flag(row, 'enabled'),
        siteCount: count,
      };
    }),
    hasNextPage: flag(body, 'has_next_page'),
  };
}

/** Reads the `customer_overview` message. */
export function parseCustomerOverview(message: unknown): CustomerOverview {
  const body = record(message, 'message');
  const team = record(body['team'], 'team');
  const stage = body['collection_stage'];
  if (typeof stage !== 'string' || !STAGES.includes(stage as CollectionStage)) {
    throw new OperatorResponseError('collection_stage');
  }
  const paid = body['paid_plan'];
  const paidRow = paid === null || paid === undefined ? null : record(paid, 'paid_plan');
  return {
    team: {
      name: text(team, 'name'),
      title: optionalText(team, 'title'),
      enabled: flag(team, 'enabled'),
      country: optionalText(team, 'country'),
      currency: optionalText(team, 'currency'),
    },
    sites: list(body, 'sites').map((item) => {
      const row = record(item, 'sites');
      return {
        name: text(row, 'name'),
        status: text(row, 'status'),
        plan: optionalText(row, 'plan'),
        trialEnd: optionalText(row, 'trial_end_date'),
        modules: list(row, 'modules').filter((m): m is string => typeof m === 'string'),
      };
    }),
    hasMoreSites: flag(body, 'has_more_sites'),
    paidPlan: paidRow
      ? { plan: text(paidRow, 'plan'), periodEnd: text(paidRow, 'period_end') }
      : null,
    subscriptions: list(body, 'subscriptions').map((item) => {
      const row = record(item, 'subscriptions');
      return {
        name: text(row, 'name'),
        documentType: text(row, 'document_type'),
        documentName: text(row, 'document_name'),
        site: optionalText(row, 'site'),
        plan: optionalText(row, 'plan'),
        interval: optionalText(row, 'interval'),
      };
    }),
    hasMoreSubscriptions: flag(body, 'has_more_subscriptions'),
    collectionStage: stage as CollectionStage,
    supportRecords: list(body, 'support_records').map((item) => {
      const row = record(item, 'support_records');
      return {
        name: text(row, 'name'),
        status: text(row, 'status'),
        administrator: flag(row, 'administrator'),
        requestedAt: optionalText(row, 'requested_at'),
        approvedAt: optionalText(row, 'approved_at'),
        expiresAt: optionalText(row, 'expires_at'),
      };
    }),
  };
}
