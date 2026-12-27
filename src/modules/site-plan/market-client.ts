/**
 * Payment method client (CW-P29). This file is not in the first load.
 * The module client loads it only when the plan screen asks for payment methods.
 * Requests go through the shared client's `requestDocument`: site root, CSRF and timeout are handled there.
 */
import type { ApiClient } from '@/api';

import { readPaymentMethods, type PlanMarketClient } from './plan-market';

/** Server address of the method list (CC-P290). */
export const PAYMENT_METHODS_PATH = '/api/method/press_tr.api.billing.list_payment_methods';

export function createPlanMarketClient(api: ApiClient): PlanMarketClient {
  return {
    listPaymentMethods: async (market, options) => {
      const response = await api.requestDocument({
        method: 'POST',
        path: PAYMENT_METHODS_PATH,
        body: { market },
        signal: options.signal,
      });
      if (!response.ok) throw response.error;
      const body: unknown = response.body;
      const message =
        typeof body === 'object' && body !== null && 'message' in body ? body.message : body;
      return readPaymentMethods(message, market);
    },
  };
}
