/**
 * Live invoice client for Press (CW-P34). Paths come from `contracts/openapi/press_tr.openapi.yaml`.
 *
 * Press is a separate origin (SZ-7). The browser sends the Press session cookie only with
 * `credentials: 'include'`. The client only reads. It sends no CSRF token and changes nothing.
 * `client.ts` loads this file only when the live setting is on (`live-config.ts`).
 */
import type { RequestOptions } from '../runtime';
import type { BillingLiveConfig } from './live-config';
import type { InvoiceClient } from './model';
import { parseBillingAccess, parseInvoices, parseUpcoming } from './invoices';

export const INVOICE_PATHS = {
  invoices: '/api/method/press.saas.api.billing.get_invoices',
  upcoming: '/api/method/press.saas.api.billing.upcoming_invoice',
  download: '/api/method/press.saas.api.billing.download_invoice',
  team: '/api/method/press.saas.api.team.info',
} as const;

export interface InvoiceClientOptions extends BillingLiveConfig {
  /** Tests pass a stand-in. The product uses the browser's `fetch`. */
  fetch?: typeof fetch;
}

export class InvoiceServiceError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
  ) {
    super(`The billing service answered ${status} for ${path}.`);
    this.name = 'InvoiceServiceError';
  }
}

export function createInvoiceClient({
  origin,
  fetch: send = (...args) => globalThis.fetch(...args),
}: InvoiceClientOptions): InvoiceClient {
  async function read(path: string, options: RequestOptions): Promise<unknown> {
    const response = await send(`${origin}${path}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) throw new InvoiceServiceError(path, response.status);
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && 'message' in body ? body.message : body;
  }
  return {
    listInvoices: async (options) => parseInvoices(await read(INVOICE_PATHS.invoices, options)),
    upcomingInvoice: async (options) => parseUpcoming(await read(INVOICE_PATHS.upcoming, options)),
    invoicePdfUrl: (name) => `${origin}${INVOICE_PATHS.download}?name=${encodeURIComponent(name)}`,
    hasBillingAccess: async (options) =>
      parseBillingAccess(await read(INVOICE_PATHS.team, options)),
  };
}
