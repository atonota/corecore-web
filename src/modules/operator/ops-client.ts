/**
 * Live operator client for Press (CW-P37). Paths come from `contracts/openapi/press_tr.openapi.yaml`.
 * Calls go through the shared API client (`requestDocument`), so the session cookie, the CSRF
 * header and the session expiry rule stay central. Both calls only read.
 * `../client.ts` loads this file only when the live setting is on.
 */
import type { ApiClient } from '@/api';

import type { RequestOptions } from '../runtime';
import {
  OperatorNotFoundError,
  OperatorResponseError,
  parseCustomerOverview,
  parseCustomerSearch,
  SEARCH_PAGE_SIZE,
  type OperatorClient,
} from './model';

export const OPERATOR_PATHS = {
  search: '/api/method/press_tr.api.ops.search_customers',
  overview: '/api/method/press_tr.api.ops.customer_overview',
} as const;

export function createOperatorClient(api: Pick<ApiClient, 'requestDocument'>): OperatorClient {
  async function call(path: string, body: unknown, options: RequestOptions): Promise<unknown> {
    const response = await api.requestDocument({
      method: 'POST',
      path,
      body,
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) {
      if (response.error.status === 404) throw new OperatorNotFoundError();
      throw response.error;
    }
    const payload = response.body;
    return typeof payload === 'object' && payload !== null && 'message' in payload
      ? payload.message
      : payload;
  }
  return {
    searchCustomers: async ({ query, start }, options) =>
      parseCustomerSearch(
        await call(OPERATOR_PATHS.search, { query, start, limit: SEARCH_PAGE_SIZE }, options),
      ),
    // AI contract: accept a contract-sized team key and return only that team's overview.
    customerOverview: async (team, options) => {
      if (!team.trim() || Array.from(team).length > 140) throw new OperatorNotFoundError();
      const overview = parseCustomerOverview(
        await call(OPERATOR_PATHS.overview, { team }, options),
      );
      if (overview.team.name !== team) throw new OperatorResponseError('team.name');
      return overview;
    },
  };
}
