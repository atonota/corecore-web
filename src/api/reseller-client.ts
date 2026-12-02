// Reseller client: linked customers, site status and new customer requests (G-169, G-170).
//
// This file is not part of the initial load. The Customers page loads it with `import()`.
// Requests go through the shared client: `requestDocument` handles the site origin, CSRF header,
// timeout and session expiry.
//
// The endpoints are in the `platform_core.api.reseller` module. The response shape is the contract of the AJA-831 tests:
// - `list_customers` (GET): each row has `customer_tenant`. The client reads two response shapes:
//   - old: a list of rows;
//   - new: one page, `{ items, has_more, offset, page_size }`. While `has_more` is true the client
//     requests the next page with the `offset` and `page_size` query parameters (AJA-4598).
// - `customer_status` (GET, `customer_tenant`): `customer_tenant` and `status`.
// - `request_customer` (POST, `customer_name`, `contact_email`): the request's `name` value.
// The server checks permissions. Example: if a "Reseller Assistant" sends a request, the server returns 403.
import type { ApiClient, RequestOptions } from './client';
import type { Guard } from './guards';
import { ApiError } from './index';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const MAX_CUSTOMERS = 500;
/** The server never returns a larger page. */
const MAX_PAGE_SIZE = 100;
const MAX_TEXT = 140;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_TEXT;

export interface ResellerCustomer {
  /** Site name of the customer tenant. Example: `musteri-a.example.test`. */
  customer_tenant: string;
}

export interface CustomerStatus {
  customer_tenant: string;
  /** Site status. Example: `active`. The page shows an unknown value as is. */
  status: string;
}

export interface CustomerRequestInput {
  customer_name: string;
  contact_email: string;
}

export interface CustomerRequest {
  /** ID of the created request. */
  name: string;
}

const isCustomer = (value: unknown): value is ResellerCustomer =>
  isRecord(value) && isText(value.customer_tenant);

export const isCustomerList: Guard<ResellerCustomer[]> = (value): value is ResellerCustomer[] =>
  Array.isArray(value) &&
  value.length <= MAX_CUSTOMERS &&
  value.every(isCustomer) &&
  new Set(value.map((row) => row.customer_tenant)).size === value.length;

interface CustomerPage {
  items: ResellerCustomer[];
  has_more: boolean;
  offset: number;
  page_size: number;
}

/** A page that claims more rows must carry at least one row. Otherwise paging would never end. */
const isCustomerPage = (value: unknown): value is CustomerPage =>
  isRecord(value) &&
  typeof value.has_more === 'boolean' &&
  Number.isSafeInteger(value.offset) &&
  Number.isSafeInteger(value.page_size) &&
  (value.page_size as number) >= 1 &&
  (value.page_size as number) <= MAX_PAGE_SIZE &&
  Array.isArray(value.items) &&
  value.items.length <= (value.page_size as number) &&
  (!value.has_more || value.items.length > 0) &&
  value.items.every(isCustomer);

/** The first page starts at row 0 and may not fill the list while the server still has rows. */
const isFirstListResponse = (value: unknown): value is ResellerCustomer[] | CustomerPage =>
  isCustomerList(value) ||
  (isCustomerPage(value) &&
    value.offset === 0 &&
    isCustomerList(value.items) &&
    (!value.has_more || value.items.length < MAX_CUSTOMERS));

export const isCustomerStatus: Guard<CustomerStatus> = (value): value is CustomerStatus =>
  isRecord(value) && isText(value.customer_tenant) && isText(value.status);

export const isCustomerRequest: Guard<CustomerRequest> = (value): value is CustomerRequest =>
  isRecord(value) && isText(value.name);

const METHOD = '/api/method/platform_core.api.reseller.';

export function createResellerClient(api: Pick<ApiClient, 'requestDocument'>) {
  async function call<T>(
    request: {
      method: 'GET' | 'POST';
      name: string;
      query?: Record<string, string>;
      body?: object;
    },
    guard: Guard<T>,
    options: RequestOptions,
  ): Promise<T> {
    const response = await api.requestDocument({
      method: request.method,
      path: `${METHOD}${request.name}`,
      ...(request.query ? { query: request.query } : {}),
      ...(request.body ? { body: request.body } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw response.error;
    const value = isRecord(response.body) ? response.body.message : undefined;
    if (!guard(value)) throw new ApiError({ kind: 'invalid_response', status: response.status });
    return value;
  }

  return {
    /** The reseller's linked customers. The server returns only tenants linked to this reseller. */
    async listCustomers(options: RequestOptions = {}): Promise<ResellerCustomer[]> {
      const request = { method: 'GET', name: 'list_customers' } as const;
      const first = await call(request, isFirstListResponse, options);
      if (Array.isArray(first)) return first;

      const customers = [...first.items];
      let page = first;
      while (page.has_more) {
        const offset = customers.length;
        page = await call(
          { ...request, query: { offset: String(offset), page_size: String(page.page_size) } },
          // The merged list must obey the same limit and uniqueness rules as a single list.
          (value): value is CustomerPage =>
            isCustomerPage(value) &&
            value.offset === offset &&
            isCustomerList([...customers, ...value.items]) &&
            // A full list with more rows on the server exceeds the limit.
            (!value.has_more || customers.length + value.items.length < MAX_CUSTOMERS),
          options,
        );
        customers.push(...page.items);
      }
      return customers;
    },

    /** A customer's site status. For another reseller's customer the server returns 403. */
    async customerStatus(tenant: string, options: RequestOptions = {}): Promise<CustomerStatus> {
      const status = await call(
        { method: 'GET', name: 'customer_status', query: { customer_tenant: tenant } },
        isCustomerStatus,
        options,
      );
      if (status.customer_tenant !== tenant)
        throw new ApiError({ kind: 'invalid_response', status: 200 });
      return status;
    },

    /** Opens a new customer request. A "Platform Operator" approves the request. */
    requestCustomer(
      input: CustomerRequestInput,
      options: RequestOptions = {},
    ): Promise<CustomerRequest> {
      return call(
        { method: 'POST', name: 'request_customer', body: { ...input } },
        isCustomerRequest,
        options,
      );
    },
  };
}

export type ResellerClient = ReturnType<typeof createResellerClient>;
