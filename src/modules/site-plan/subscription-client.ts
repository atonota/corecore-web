/**
 * Live plan and subscription client (CW-P35). Paths come from `contracts/openapi/press_tr.openapi.yaml`.
 *
 * Press is a separate origin (SZ-7). The browser sends the Press session cookie only with
 * `credentials: 'include'`. `../client.ts` loads this file only when the live setting is on
 * (`live-config.ts`). Errors become the shared `ApiError`, so the idempotency runner can decide
 * whether the same key goes again.
 *
 * `get_subscription_info` needs the app's secret key and every POST call needs the Press CSRF token.
 * The access path that the system architect chooses gives both (`live-config.ts`). Without a value
 * the call is not sent.
 */
import { ApiError, toApiError } from '@/api';

import type { RequestOptions } from '../runtime';
import type { PlanLiveConfig } from './live-config';
import {
  parseCheckoutStart,
  parseCheckoutState,
  parsePanelPlans,
  parseStopRenewal,
  parseSubscriptionInfo,
  type SubscriptionClient,
} from './subscription';

export const SUBSCRIPTION_PATHS = {
  plans: '/api/method/press_tr.pricing.get_panel_plans',
  info: '/api/method/press_tr.renewal.get_subscription_info',
  stopRenewal: '/api/method/press_tr.renewal.stop_renewal',
  startCheckout: '/api/method/press_tr.api.billing.start_plan_checkout',
  checkoutStatus: '/api/method/press_tr.api.billing.get_checkout_status',
} as const;

export interface SubscriptionClientOptions extends PlanLiveConfig {
  /** Tests pass a stand-in. The product uses the browser's `fetch`. */
  fetch?: typeof fetch;
}

/** A required value of the access path is missing. Nothing was sent. */
const missing = () => new ApiError({ kind: 'csrf', status: 0 });

/** Another request with the same key is running. The runner waits and sends the same key again. */
const IN_PROGRESS = 'IdempotencyInProgressError';

export function createSubscriptionClient({
  origin,
  fetch: send = (...args) => globalThis.fetch(...args),
  access,
  terms,
}: SubscriptionClientOptions): SubscriptionClient {
  async function call(
    path: string,
    options: RequestOptions,
    init: { method: 'GET' | 'POST'; body?: unknown; headers?: Record<string, string> },
  ): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json', ...init.headers };
    if (init.method === 'POST') {
      headers['Content-Type'] = 'application/json';
      const token = access.csrfToken();
      if (!token) throw missing();
      headers['X-Frappe-CSRF-Token'] = token;
    }
    let response: Response;
    try {
      response = await send(`${origin}${path}`, {
        method: init.method,
        credentials: 'include',
        headers,
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      // No answer arrived. It is unknown whether Press did the work.
      throw new ApiError({ kind: 'network', status: 0 });
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = toApiError(response.status, body, response.headers);
      if (response.status === 409 && error.code === undefined) {
        throw new ApiError({ kind: 'conflict', status: 409, code: IN_PROGRESS });
      }
      throw error;
    }
    return typeof body === 'object' && body !== null && 'message' in body ? body.message : body;
  }

  return {
    terms,
    listPlans: async (options) =>
      parsePanelPlans(await call(SUBSCRIPTION_PATHS.plans, options, { method: 'GET' })),
    getSubscription: async (options) => {
      const key = access.secretKey();
      if (!key) throw missing();
      return parseSubscriptionInfo(
        await call(SUBSCRIPTION_PATHS.info, options, { method: 'POST', body: { secret_key: key } }),
      );
    },
    stopRenewal: async (subscription, options) =>
      parseStopRenewal(
        await call(SUBSCRIPTION_PATHS.stopRenewal, options, {
          method: 'POST',
          body: { subscription },
        }),
      ),
    startCheckout: async ({ plan, idempotencyKey }, options) =>
      parseCheckoutStart(
        await call(SUBSCRIPTION_PATHS.startCheckout, options, {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          // Saved cards are out of scope. The panel asks iyzico not to offer card storage.
          body: { plan, terms_accepted: true, store_card: false },
        }),
      ),
    checkoutStatus: async (conversationId, options) =>
      parseCheckoutState(
        await call(SUBSCRIPTION_PATHS.checkoutStatus, options, {
          method: 'POST',
          body: { conversation_id: conversationId },
        }),
      ),
  };
}
