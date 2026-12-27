/**
 * Test data for the market view (CW-P29). These prices and methods are NOT real.
 * The fake client stands in for `press_tr.api.billing.list_payment_methods` (CC-P290).
 * It never talks to a payment provider.
 */
import type { PlanMarketClient } from '../plan-market';
import type { PlanDetailData } from '../plan-types';

export interface DemoMarket {
  code: string;
  /** Language and region fields of the server's locale data (`Locale` in the shell contract). */
  locale: { language: string; region: string };
  plan: PlanDetailData;
}

function plan(id: string, price: PlanDetailData['price']): PlanDetailData {
  return {
    id,
    name: 'Ekip Plus 10',
    variant: 'Plus 10',
    summary: '10 kullanıcı',
    price,
    tax: 'unknown',
    features: [],
    sample: true,
  };
}

export const DEMO_MARKETS: readonly DemoMarket[] = [
  {
    code: 'CH',
    locale: { language: 'de', region: 'CH' },
    plan: plan('market-plan-ch', {
      amount: 1234.5,
      currency: 'CHF',
      period: 'month',
      billing: { amount: 1234.5, currency: 'CHF' },
    }),
  },
  {
    code: 'SE',
    locale: { language: 'sv', region: 'SE' },
    plan: plan('market-plan-se', { amount: 1299, currency: 'SEK', period: 'month' }),
  },
  {
    code: 'DE',
    locale: { language: 'de', region: 'DE' },
    plan: plan('market-plan-de', {
      amount: 100,
      currency: 'EUR',
      period: 'month',
      billing: { amount: 4123.45, currency: 'TRY' },
    }),
  },
];

/** Format tag built the way the server builds `language_tag`. Example: `de` and `CH` give `de-CH`. */
export function formatTag(market: DemoMarket): string {
  return `${market.locale.language}-${market.locale.region}`;
}

/** Methods by market, in the order the fake server sends them. */
export const DEMO_METHODS: Readonly<Record<string, { method: string; provider: string }[]>> = {
  CH: [
    { method: 'twint', provider: 'fake' },
    { method: 'card', provider: 'fake' },
  ],
  SE: [
    { method: 'swish', provider: 'fake' },
    { method: 'card', provider: 'fake' },
  ],
  DE: [{ method: 'card', provider: 'fake' }],
};

export const demoPlanMarketClient: PlanMarketClient = {
  listPaymentMethods: async (market) => ({ market, methods: DEMO_METHODS[market] ?? [] }),
};
