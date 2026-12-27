/**
 * Payment methods of a market (CW-P29).
 * Server contract: `press_tr.api.billing.list_payment_methods` (CC-P290).
 * The server decides which methods are open and in which order. The screen keeps that order.
 * The screen never talks to a payment provider. It only shows the methods.
 */
import type { RequestOptions } from '../runtime';

export interface PaymentMethod {
  /** Method code that the checkout call takes. Example: `card`. */
  method: string;
  /** Name of the provider that serves the method. Example: `iyzico`. */
  provider: string;
}

export interface MarketPaymentMethods {
  market: string;
  methods: PaymentMethod[];
}

export interface PlanMarketClient {
  /** Open methods of the market, in the server's order. A closed market gives an empty list. */
  listPaymentMethods: (market: string, options: RequestOptions) => Promise<MarketPaymentMethods>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const code = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/**
 * Reads the server's method list. The order stays as it came.
 * A broken row is dropped. Example: a row whose `method` is a number.
 */
export function readPaymentMethods(raw: unknown, market: string): MarketPaymentMethods {
  const value = isRecord(raw) ? raw : {};
  const rows = Array.isArray(value['methods']) ? value['methods'] : [];
  const methods: PaymentMethod[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const method = code(row['method']);
    const provider = code(row['provider']);
    if (method && provider) methods.push({ method, provider });
  }
  return { market: code(value['market']) ?? market, methods };
}
