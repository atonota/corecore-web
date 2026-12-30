/**
 * Plan and subscription data from Press (CW-P35, G-96).
 * Contract: `contracts/openapi/press_tr.openapi.yaml`:
 * `press_tr.pricing.get_panel_plans`, `press_tr.renewal.get_subscription_info`,
 * `press_tr.renewal.stop_renewal`, `press_tr.api.billing.start_plan_checkout` and
 * `press_tr.api.billing.get_checkout_status`.
 *
 * The parsers never guess an amount, a date or a plan. A row the screen cannot show safely is dropped.
 * The panel never asks for card data and never stores it. iyzico's own page asks for the card.
 */
import type { MessageKey } from '@/app/locale';

import type { RequestOptions } from '../runtime';
import type { PlanDetailData } from './plan-types';

/** One plan of `get_panel_plans`. */
export interface PanelPlan {
  /** Press `Site Plan` name. It is the stable identity and the `plan` value of the checkout call. */
  id: string;
  /** Price per month as Press sends it. The screen never rounds or converts it. */
  amount: number;
  /** ISO 4217 code of `amount`. */
  currency: string;
}

/** The answer of `get_subscription_info`. */
export interface SubscriptionInfo {
  /** Name of the subscription record. `stop_renewal` takes it. `null` if Press does not send it. */
  subscription: string | null;
  /** Current plan identity. `null` if the team has no plan. */
  plan: string | null;
  /** Last paid day as `YYYY-MM-DD`. `null` if Press does not send a valid date. */
  periodEnd: string | null;
  /** `false` after the renewal was stopped. `null` if Press does not say. */
  renews: boolean | null;
}

/** The answer of `stop_renewal`. The team keeps paid access through `periodEnd`. */
export interface StopRenewalResult {
  periodEnd: string;
}

/** Payment states of the checkout contract. */
export type CheckoutStatus = 'Pending' | 'SUCCESS' | 'Failed' | 'Review';

/** The answer of `start_plan_checkout`. */
export interface CheckoutStart {
  /** Payment record name. `get_checkout_status` reads it. */
  conversationId: string;
  /** iyzico page that asks for the card. Only an https address is kept. */
  paymentPageUrl: string | null;
  status: CheckoutStatus;
}

/** The answer of `get_checkout_status`. The screen needs only the state of the payment. */
export interface CheckoutState {
  conversationId: string;
  status: CheckoutStatus;
}

/** Input of the checkout call. The panel sends no amount and no card data. */
export interface CheckoutInput {
  plan: string;
  /** The person ticked the contract box (CC-P214). Press opens no payment without it. */
  termsAccepted: true;
  /** Lowercase UUID 4 from the idempotency runner. */
  idempotencyKey: string;
}

/** Addresses of the contract texts the person accepts before a payment (CC-P214). https only. */
export interface TermsLinks {
  distanceSales: string;
  preliminaryInformation: string;
  privacyNotice: string;
}

/** Calls of the plan screen. The server checks the team, the role and the plan on every call. */
export interface SubscriptionClient {
  /** `null` while the access path gives no address. The payment then stays closed. */
  terms: TermsLinks | null;
  listPlans: (options: RequestOptions) => Promise<PanelPlan[]>;
  getSubscription: (options: RequestOptions) => Promise<SubscriptionInfo>;
  stopRenewal: (subscription: string, options: RequestOptions) => Promise<StopRenewalResult>;
  startCheckout: (input: CheckoutInput, options: RequestOptions) => Promise<CheckoutStart>;
  checkoutStatus: (conversationId: string, options: RequestOptions) => Promise<CheckoutState>;
}

/** An answer the screen cannot trust. The message names the endpoint. */
const invalid = (endpoint: string) => new TypeError(endpoint);

const STATUSES: readonly CheckoutStatus[] = ['Pending', 'SUCCESS', 'Failed', 'Review'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const currencyCode = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : null;

/** A calendar day `YYYY-MM-DD`. Anything else is `null`. */
export const calendarDay = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.slice(0, 10))
    ? value.slice(0, 10)
    : null;

const status = (value: unknown): CheckoutStatus | null =>
  STATUSES.find((item) => item === value) ?? null;

/** Reads the plan list. The price with both codes wins, then the Turkish lira price on a TRY row. */
export function parsePanelPlans(body: unknown): PanelPlan[] {
  if (!Array.isArray(body)) throw invalid('get_panel_plans');
  const plans: PanelPlan[] = [];
  for (const row of body) {
    if (!isRecord(row)) continue;
    const id = text(row['name']);
    const currency = currencyCode(row['currency']);
    const amount = finite(row['price']) ?? (currency === 'TRY' ? finite(row['price_try']) : null);
    if (id && currency && amount !== null) plans.push({ id, amount, currency });
  }
  return plans;
}

/** Reads `get_subscription_info`. The screen needs no other field of the answer. */
export function parseSubscriptionInfo(body: unknown): SubscriptionInfo {
  if (!isRecord(body)) throw invalid('get_subscription_info');
  const renew = body['renew'];
  return {
    subscription: text(body['subscription']),
    plan: text(body['plan']),
    periodEnd: calendarDay(body['period_end']),
    renews: renew === true || renew === 1 ? true : renew === false || renew === 0 ? false : null,
  };
}

/** Reads `stop_renewal`. Without a valid end date the answer is not trusted. */
export function parseStopRenewal(body: unknown): StopRenewalResult {
  const periodEnd = isRecord(body) ? calendarDay(body['period_end']) : null;
  if (!periodEnd) throw invalid('stop_renewal');
  return { periodEnd };
}

/** Only an https address opens. Another scheme is dropped. */
function httpsUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Reads `start_plan_checkout`. */
export function parseCheckoutStart(body: unknown): CheckoutStart {
  const value = isRecord(body) ? body : {};
  const conversationId = text(value['conversation_id']);
  const state = status(value['status']);
  if (!conversationId || !state) throw invalid('start_plan_checkout');
  return { conversationId, paymentPageUrl: httpsUrl(value['payment_page_url']), status: state };
}

/** Reads `get_checkout_status`. */
export function parseCheckoutState(body: unknown): CheckoutState {
  const value = isRecord(body) ? body : {};
  const conversationId = text(value['conversation_id']);
  const state = status(value['status']);
  if (!conversationId || !state) throw invalid('get_checkout_status');
  return { conversationId, status: state };
}

/** The preview of a plan change (G-30). Nothing is sent while the preview is open. */
export interface PlanChangePreview {
  current: PanelPlan | null;
  target: PanelPlan;
  /** New price minus the current price. `null` if the currencies differ or there is no plan. */
  difference: number | null;
  /** Last paid day of the current plan. `null` if Press does not send it. */
  periodEnd: string | null;
}

export function previewPlanChange(
  plans: readonly PanelPlan[],
  info: SubscriptionInfo | null,
  targetId: string,
): PlanChangePreview | null {
  const target = plans.find((plan) => plan.id === targetId);
  if (!target) return null;
  const current = plans.find((plan) => plan.id === info?.plan) ?? null;
  const difference =
    current && current.currency === target.currency
      ? // Cents stay exact: 0.1 + 0.2 gives 0.30.
        Math.round((target.amount - current.amount) * 100) / 100
      : null;
  return { current, target, difference, periodEnd: info?.periodEnd ?? null };
}

/**
 * Customer name of a plan. A plan identity is `<product>-<market>-<tier>`, for example
 * `press-tr-business`. Only the tier names the plan for the customer, so the bundle carries no
 * internal identity. Another shape has no name and the internal identity is never shown.
 */
const PLAN_TIER = /^[a-z]+-[a-z]{2}-(starter|business)$/;

/** Catalogue key of the customer name. `null` for a plan without a known name. */
export const planNameKey = (id: string | null): MessageKey | null => {
  // The pattern allows only the two tiers of the catalogue.
  const tier = PLAN_TIER.exec(id ?? '')?.[1] as 'starter' | 'business' | undefined;
  return tier ? `modules.subscription.planName.${tier}` : null;
};

/**
 * The card data of a Press plan. Press sends no features and no tax status for panel plans,
 * so the card shows none and says that the tax status is unknown.
 */
export function toPlanDetail(plan: PanelPlan, name: string): PlanDetailData {
  return {
    id: plan.id,
    name,
    variant: name,
    summary: '',
    price: { amount: plan.amount, currency: plan.currency, period: 'month' },
    tax: 'unknown',
    features: [],
  };
}

/** `Pending` and `Review` wait for a final state. No new payment opens meanwhile. */
export const waits = (value: CheckoutStatus | undefined) =>
  value === 'Pending' || value === 'Review';

/** A payment that started and has no final state yet. It survives a reload of the page. */
export interface StoredPayment {
  plan: string;
  start: CheckoutStart;
  status: CheckoutStatus;
}

export const paymentKey = (tenant: string) => `atonota.plan-payment:${tenant}`;

/** Only a waiting payment (`Pending` or `Review`) is kept. Anything else reads as none. */
export function readStoredPayment(tenant: string): StoredPayment | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(paymentKey(tenant)) ?? 'null');
    // The stored shape is the contract answer, so the same parser checks it.
    const start = parseCheckoutStart(value);
    const plan = isRecord(value) && text(value['plan']);
    return plan && waits(start.status) ? { plan, start, status: start.status } : null;
  } catch {
    return null;
  }
}

/** Keeps a waiting payment and drops a final or unknown one. A full or closed storage changes nothing. */
export function storePayment(tenant: string, payment: StoredPayment | null): void {
  try {
    if (payment && waits(payment.status)) {
      const { plan, start, status } = payment;
      localStorage.setItem(
        paymentKey(tenant),
        JSON.stringify({
          plan,
          status,
          conversation_id: start.conversationId,
          payment_page_url: start.paymentPageUrl,
        }),
      );
    } else localStorage.removeItem(paymentKey(tenant));
  } catch {
    // The page still blocks a second payment until it closes.
  }
}
