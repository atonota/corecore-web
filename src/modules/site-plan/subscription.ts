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
  /** True while the subscription gives access. */
  enabled: boolean;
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

/** The answer of `get_checkout_status`. */
export interface CheckoutState {
  conversationId: string;
  status: CheckoutStatus;
  plan: string | null;
  /** Amount as Press writes it, for example `1499.00`. */
  amount: string;
  currency: string;
}

/** Input of the checkout call. The panel sends no amount and no card data. */
export interface CheckoutInput {
  plan: string;
  /** The person ticked the contract box (CC-P214). Press opens no payment without it. */
  termsAccepted: true;
  /** Lowercase UUID 4 from the idempotency runner. */
  idempotencyKey: string;
}

/** Calls of the plan screen. The server checks the team, the role and the plan on every call. */
export interface SubscriptionClient {
  listPlans: (options: RequestOptions) => Promise<PanelPlan[]>;
  getSubscription: (options: RequestOptions) => Promise<SubscriptionInfo>;
  stopRenewal: (subscription: string, options: RequestOptions) => Promise<StopRenewalResult>;
  startCheckout: (input: CheckoutInput, options: RequestOptions) => Promise<CheckoutStart>;
  checkoutStatus: (conversationId: string, options: RequestOptions) => Promise<CheckoutState>;
}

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

/** Reads the plan list. The price with both codes wins, then the Turkish lira price. */
export function parsePanelPlans(body: unknown): PanelPlan[] {
  if (!Array.isArray(body)) throw new TypeError('get_panel_plans did not return a list.');
  const plans: PanelPlan[] = [];
  for (const row of body) {
    if (!isRecord(row)) continue;
    const id = text(row['name']);
    const currency = currencyCode(row['currency']);
    const amount = finite(row['price']) ?? finite(row['price_try']);
    if (id && currency && amount !== null) plans.push({ id, amount, currency });
  }
  return plans;
}

/** Reads `get_subscription_info`. Press sends `enabled` as 1 or 0. */
export function parseSubscriptionInfo(body: unknown): SubscriptionInfo {
  if (!isRecord(body)) throw new TypeError('get_subscription_info did not return an object.');
  const renew = body['renew'];
  return {
    subscription: text(body['subscription']),
    plan: text(body['plan']),
    enabled: body['enabled'] === 1 || body['enabled'] === true,
    periodEnd: calendarDay(body['period_end']),
    renews: renew === true || renew === 1 ? true : renew === false || renew === 0 ? false : null,
  };
}

/** Reads `stop_renewal`. Without a valid end date the answer is not trusted. */
export function parseStopRenewal(body: unknown): StopRenewalResult {
  const periodEnd = isRecord(body) ? calendarDay(body['period_end']) : null;
  if (!periodEnd) throw new TypeError('stop_renewal did not return an end date.');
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
  if (!conversationId || !state) throw new TypeError('start_plan_checkout answer is not valid.');
  return { conversationId, paymentPageUrl: httpsUrl(value['payment_page_url']), status: state };
}

/** Reads `get_checkout_status`. */
export function parseCheckoutState(body: unknown): CheckoutState {
  const value = isRecord(body) ? body : {};
  const conversationId = text(value['conversation_id']);
  const state = status(value['status']);
  const amount = typeof value['amount'] === 'string' ? value['amount'] : '';
  const currency = currencyCode(value['currency']);
  if (!conversationId || !state || !/^\d+\.\d{2}$/.test(amount) || !currency) {
    throw new TypeError('get_checkout_status answer is not valid.');
  }
  return { conversationId, status: state, plan: text(value['plan']), amount, currency };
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
 * The card data of a Press plan. Press sends no features and no tax status for panel plans,
 * so the card shows none and says that the tax status is unknown.
 */
export function toPlanDetail(plan: PanelPlan): PlanDetailData {
  return {
    id: plan.id,
    name: plan.id,
    variant: plan.id,
    summary: '',
    price: { amount: plan.amount, currency: plan.currency, period: 'month' },
    tax: 'unknown',
    features: [],
  };
}
