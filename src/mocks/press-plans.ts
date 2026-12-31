// Sample Press plan and subscription endpoints (CW-P35). Paths come from
// `contracts/openapi/press_tr.openapi.yaml`. The e2e build turns the live plan setting on and points
// it at `SAMPLE_PRESS_URL`. The real Press server is never reached and no payment is taken.
// The `odeme-basarisiz` scenario makes the payment fail.
import { http, HttpResponse } from 'msw';

import { SAMPLE_PLAN_ACCESS } from '@/modules/site-plan/live-config';

import { SAMPLE_PRESS_URL } from './press-billing';

export const pressPlansState = {
  plan: 'press-tr-starter',
  renew: true,
  checkout: 'SUCCESS' as 'SUCCESS' | 'Failed',
};

/** First answer of each idempotency key. The same key returns the same payment. */
const payments = new Map<string, { id: string; plan: string }>();

export function resetPressPlansState(): void {
  payments.clear();
  pressPlansState.plan = 'press-tr-starter';
  pressPlansState.renew = true;
  pressPlansState.checkout = 'SUCCESS';
}

const PLANS = [
  { name: 'press-tr-starter', currency: 'TRY', price: null, price_try: 499 },
  { name: 'press-tr-business', currency: 'TRY', price: null, price_try: 1499 },
];

const PERIOD_END = '2027-01-26';
const press = (method: string) => `${SAMPLE_PRESS_URL}/api/method/${method}`;
const message = (body: unknown) => HttpResponse.json({ message: body });
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function body(request: Request): Promise<Record<string, unknown>> {
  const value: unknown = await request.json().catch(() => ({}));
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/** Every POST call of the contract needs the Press CSRF token. */
const csrf = (request: Request) =>
  request.headers.get('X-Frappe-CSRF-Token') === SAMPLE_PLAN_ACCESS.csrfToken
    ? null
    : HttpResponse.json({ exc_type: 'CSRFTokenError' }, { status: 400 });

export const pressPlansHandlers = [
  http.get(press('press_tr.pricing.get_panel_plans'), () => message(PLANS)),
  http.post(press('press_tr.renewal.get_subscription_info'), async ({ request }) => {
    const denied = csrf(request);
    if (denied) return denied;
    if ((await body(request))['secret_key'] !== SAMPLE_PLAN_ACCESS.secretKey) {
      return HttpResponse.json({ exc_type: 'AuthenticationError' }, { status: 401 });
    }
    return message({
      subscription: 'SUB-0001',
      site: 'example.site',
      app: 'corecore',
      plan: pressPlansState.plan,
      enabled: 1,
      period_end: PERIOD_END,
      renew: pressPlansState.renew,
    });
  }),
  http.post(press('press_tr.renewal.stop_renewal'), async ({ request }) => {
    const denied = csrf(request);
    if (denied) return denied;
    if ((await body(request))['subscription'] !== 'SUB-0001') {
      return HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 });
    }
    pressPlansState.renew = false;
    return message({ renew: false, period_end: PERIOD_END });
  }),
  http.post(press('press_tr.api.billing.start_plan_checkout'), async ({ request }) => {
    const denied = csrf(request);
    if (denied) return denied;
    const key = request.headers.get('Idempotency-Key') ?? '';
    if (!KEY.test(key)) return HttpResponse.json({ exc_type: 'ValidationError' }, { status: 400 });
    const input = await body(request);
    if (input['terms_accepted'] !== true) {
      return HttpResponse.json({ exc_type: 'ValidationError' }, { status: 417 });
    }
    const plan = String(input['plan'] ?? '');
    if (!PLANS.some((row) => row.name === plan)) {
      return HttpResponse.json({ exc_type: 'ValidationError' }, { status: 422 });
    }
    const payment = payments.get(key) ?? { id: `PTR-PAY-${payments.size + 1}`, plan };
    payments.set(key, payment);
    return message({
      conversation_id: payment.id,
      token: 'sample-form-token',
      payment_page_url: `${SAMPLE_PRESS_URL}/sample-payment-page`,
      status: 'Pending',
    });
  }),
  http.post(press('press_tr.api.billing.get_checkout_status'), async ({ request }) => {
    const denied = csrf(request);
    if (denied) return denied;
    const id = (await body(request))['conversation_id'];
    const payment = [...payments.values()].find((item) => item.id === id);
    if (!payment) return HttpResponse.json({ exc_type: 'DoesNotExistError' }, { status: 404 });
    const status = pressPlansState.checkout;
    if (status === 'SUCCESS') pressPlansState.plan = payment.plan;
    const price = PLANS.find((row) => row.name === payment.plan)?.price_try ?? 0;
    return message({
      conversation_id: payment.id,
      status,
      plan: payment.plan,
      amount: price.toFixed(2),
      currency: 'TRY',
    });
  }),
];
