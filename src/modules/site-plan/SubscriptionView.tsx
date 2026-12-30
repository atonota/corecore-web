/**
 * Plans and the current subscription on the "Site and plan" page (CW-P35, G-96).
 *
 * - Plans come from `get_panel_plans`, the current plan and the paid day from `get_subscription_info`.
 * - A plan change is previewed first and confirmed after (G-30). Nothing goes before the confirmation.
 * - The payment starts with `start_plan_checkout` and its result is read with `get_checkout_status`.
 *   iyzico's own page asks for the card. The panel never asks for card data and never keeps it.
 * - Stopping the renewal goes with `stop_renewal` after the person confirms.
 * - Writing requests go once through the idempotency runner (`../idempotent-action.tsx`).
 * The server checks the team, the role and the price on every request.
 */
import { Alert } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { createIdempotentRunner, createKeyStore, idempotencyKeyName } from '@/api';
import { useLocale, useMessage } from '@/app/locale';
import { Button, Checkbox } from '@/components/controls';

import { useModule } from '../context';
import { IdempotentAction } from '../idempotent-action';
import { Section } from '../shared';
import { PlanSlot } from './PlanDetail';
import {
  previewPlanChange,
  toPlanDetail,
  type CheckoutStart,
  type CheckoutState,
  type PanelPlan,
  type SubscriptionClient,
  type SubscriptionInfo,
} from './subscription';

type Load =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; client: SubscriptionClient; plans: PanelPlan[]; info: SubscriptionInfo };

/** Format tag of the active language. A full tag from the environment wins (for example `ru-RU`). */
function useDisplayTag(): string {
  const env = useModule();
  const appLocale = useLocale();
  return env?.languageTag ?? appLocale;
}

/** Money and dates in the active language. The screen never rounds or converts the amount. */
function useFormatters() {
  const tag = useDisplayTag();
  return useMemo(() => {
    const money = (amount: number, currency: string, signed = false) =>
      new Intl.NumberFormat(tag, {
        style: 'currency',
        currency,
        ...(signed ? { signDisplay: 'exceptZero' as const } : {}),
      }).format(amount);
    const dayFormat = new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'UTC' });
    const day = (value: string) => {
      const [year, month, date] = value.split('-').map(Number);
      return dayFormat.format(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1));
    };
    return { tag, money, day };
  }, [tag]);
}

/** Uses the browser's lock when it has one. Otherwise the key store works inside this tab only. */
function useRunner() {
  return useMemo(() => {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return createIdempotentRunner({
      store: createKeyStore(
        locks ? {} : { withLock: (_name, work) => Promise.resolve().then(work) },
      ),
    });
  }, []);
}

export function SubscriptionView({ readOnly }: { readOnly: boolean }) {
  const m = useMessage();
  const env = useModule();
  const loader = env?.client?.subscription;
  const [attempt, setAttempt] = useState(0);
  // The answer is kept with its attempt number. A new attempt shows the loading text again.
  const [loaded, setLoaded] = useState<{ attempt: number; load: Load } | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (!loader) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const client = await loader();
        const options = { signal: controller.signal };
        const [plans, info] = await Promise.all([
          client.listPlans(options),
          client.getSubscription(options),
        ]);
        if (!controller.signal.aborted) {
          setLoaded({ attempt, load: { status: 'ready', client, plans, info } });
        }
      } catch {
        if (!controller.signal.aborted) setLoaded({ attempt, load: { status: 'failed' } });
      }
    })();
    return () => controller.abort();
  }, [loader, attempt]);

  const setInfo = useCallback(
    (info: SubscriptionInfo) =>
      setLoaded((state) =>
        state?.load.status === 'ready' ? { ...state, load: { ...state.load, info } } : state,
      ),
    [],
  );

  const load: Load = loaded?.attempt === attempt ? loaded.load : { status: 'loading' };
  if (!loader) {
    // Without the live setting there is no plan client. No request goes to the plan service.
    return (
      <Section title={m('modules.common.plans')}>
        <Alert role="status" type="info" message={m('modules.subscription.liveOff')} />
      </Section>
    );
  }
  if (load.status === 'loading') {
    return (
      <Section title={m('modules.common.plans')}>
        <p role="status">{m('modules.subscription.loading')}</p>
      </Section>
    );
  }
  if (load.status === 'failed') {
    return (
      <Section title={m('modules.common.plans')}>
        <Alert type="error" message={m('modules.subscription.loadFailed')} />
        <Button onClick={() => setAttempt((n) => n + 1)}>{m('modules.subscription.retry')}</Button>
      </Section>
    );
  }
  const { client, plans, info } = load;
  return (
    <>
      <CurrentSubscription
        client={client}
        plans={plans}
        info={info}
        readOnly={readOnly}
        onInfo={setInfo}
      />
      <PlansSection plans={plans} selectedId={targetId} onSelect={setTargetId} />
      {targetId && (
        <PlanChange
          key={targetId}
          client={client}
          plans={plans}
          info={info}
          targetId={targetId}
          readOnly={readOnly}
          onCancel={() => setTargetId(null)}
          onChanged={(next) => {
            setInfo(next);
          }}
        />
      )}
    </>
  );
}

function PlansSection({
  plans,
  selectedId,
  onSelect,
}: {
  plans: readonly PanelPlan[];
  selectedId: string | null;
  onSelect: (planId: string) => void;
}) {
  const m = useMessage();
  const { tag } = useFormatters();
  const cards = useMemo(() => plans.map(toPlanDetail), [plans]);
  return (
    <Section title={m('modules.common.plans')}>
      <PlanSlot plans={cards} selectedId={selectedId} onSelect={onSelect} formatLocale={tag} />
    </Section>
  );
}

function CurrentSubscription({
  client,
  plans,
  info,
  readOnly,
  onInfo,
}: {
  client: SubscriptionClient;
  plans: readonly PanelPlan[];
  info: SubscriptionInfo;
  readOnly: boolean;
  onInfo: (info: SubscriptionInfo) => void;
}) {
  const m = useMessage();
  const env = useModule();
  const runner = useRunner();
  const { money, day } = useFormatters();
  const [confirming, setConfirming] = useState(false);
  const current = plans.find((plan) => plan.id === info.plan);
  const subscription = info.subscription;
  const stop = useCallback(
    () => (subscription ? client.stopRenewal(subscription, {}) : Promise.reject(new Error())),
    [client, subscription],
  );
  const title = m('modules.subscription.current');
  const stopTitle = m('modules.subscription.stop.title');
  return (
    <Section title={title}>
      {!info.plan ? (
        <p>{m('modules.subscription.noPlan')}</p>
      ) : (
        <dl className="module-context">
          <div>
            <dt>{m('modules.subscription.plan')}</dt>
            <dd translate="no">{info.plan}</dd>
          </div>
          {current && (
            <div>
              <dt>{m('modules.subscription.price')}</dt>
              <dd translate="no">{money(current.amount, current.currency)}</dd>
            </div>
          )}
          <div>
            <dt>{m('modules.subscription.periodEnd')}</dt>
            <dd>{info.periodEnd ? day(info.periodEnd) : m('modules.subscription.unknown')}</dd>
          </div>
          <div>
            <dt>{m('modules.subscription.renewal')}</dt>
            <dd>
              {info.renews === false
                ? info.periodEnd
                  ? m('modules.subscription.endsOn', { date: day(info.periodEnd) })
                  : m('modules.subscription.unknown')
                : info.renews
                  ? m('modules.subscription.renews')
                  : m('modules.subscription.renewalUnknown')}
            </dd>
          </div>
        </dl>
      )}
      {!readOnly && subscription && info.renews !== false && !confirming && (
        <div className="module-actions">
          <Button onClick={() => setConfirming(true)}>
            {m('modules.subscription.stop.action')}
          </Button>
        </div>
      )}
      {!readOnly && subscription && info.renews !== false && confirming && (
        <div role="group" aria-label={stopTitle} className="module-stack">
          <p>
            <strong>{stopTitle}</strong>
          </p>
          <p>{m('modules.subscription.stop.body')}</p>
          <IdempotentAction
            name={idempotencyKeyName(env?.tenant ?? '', 'stop-renewal', subscription)}
            label={m('modules.subscription.stop.confirm')}
            runner={runner}
            send={stop}
            onDone={(result) => {
              setConfirming(false);
              onInfo({ ...info, renews: false, periodEnd: result.periodEnd });
            }}
          />
          <div className="module-actions">
            <Button onClick={() => setConfirming(false)}>{m('modules.common.cancel')}</Button>
          </div>
        </div>
      )}
    </Section>
  );
}

type Payment =
  | { step: 'started'; start: CheckoutStart }
  | { step: 'read'; start: CheckoutStart; state: CheckoutState }
  | { step: 'unread'; start: CheckoutStart };

function PlanChange({
  client,
  plans,
  info,
  targetId,
  readOnly,
  onCancel,
  onChanged,
}: {
  client: SubscriptionClient;
  plans: readonly PanelPlan[];
  info: SubscriptionInfo;
  targetId: string;
  readOnly: boolean;
  onCancel: () => void;
  onChanged: (info: SubscriptionInfo) => void;
}) {
  const m = useMessage();
  const env = useModule();
  const runner = useRunner();
  const { money, day } = useFormatters();
  const [accepted, setAccepted] = useState(false);
  const [payment, setPayment] = useState<Payment | null>(null);
  const preview = previewPlanChange(plans, info, targetId);

  const readStatus = useCallback(
    async (start: CheckoutStart) => {
      try {
        const state = await client.checkoutStatus(start.conversationId, {});
        setPayment({ step: 'read', start, state });
        if (state.status === 'SUCCESS') onChanged(await client.getSubscription({}));
      } catch {
        setPayment({ step: 'unread', start });
      }
    },
    [client, onChanged],
  );

  const send = useCallback(
    (key: string) =>
      client.startCheckout({ plan: targetId, termsAccepted: true, idempotencyKey: key }, {}),
    [client, targetId],
  );

  const title = m('modules.subscription.change.title');
  if (!preview) return null;
  if (info.plan === targetId && !payment) {
    return (
      <section aria-label={title} className="module-stack">
        <h2>{title}</h2>
        <p>{m('modules.subscription.change.samePlan')}</p>
      </section>
    );
  }
  const { current, target, difference, periodEnd } = preview;
  const status = payment?.step === 'read' ? payment.state.status : null;
  return (
    <section aria-label={title} className="module-stack">
      <h2>{title}</h2>
      <dl className="module-context">
        <div>
          <dt>{m('modules.subscription.change.current')}</dt>
          <dd translate="no">
            {current
              ? `${current.id} · ${money(current.amount, current.currency)}`
              : (info.plan ?? m('modules.subscription.noPlan'))}
          </dd>
        </div>
        <div>
          <dt>{m('modules.subscription.change.new')}</dt>
          <dd translate="no">{`${target.id} · ${money(target.amount, target.currency)}`}</dd>
        </div>
        <div>
          <dt>{m('modules.subscription.change.difference')}</dt>
          <dd translate="no">
            {difference === null
              ? m('modules.subscription.unknown')
              : `${money(difference, target.currency, true)} ${m('modules.plan.perMonth')}`}
          </dd>
        </div>
        <div>
          <dt>{m('modules.subscription.change.periodEnd')}</dt>
          <dd>{periodEnd ? day(periodEnd) : m('modules.subscription.unknown')}</dd>
        </div>
      </dl>
      <p>{m('modules.subscription.change.card')}</p>
      {!readOnly && (!payment || status === 'Failed') && (
        <>
          <Checkbox checked={accepted} onChange={(event) => setAccepted(event.target.checked)}>
            {m('modules.subscription.change.terms')}
          </Checkbox>
          <IdempotentAction
            name={idempotencyKeyName(env?.tenant ?? '', 'plan-checkout', targetId)}
            label={m('modules.subscription.change.confirm')}
            runner={runner}
            send={send}
            disabled={!accepted}
            quietDone
            onDone={(start) => {
              setPayment({ step: 'started', start });
              if (start.status === 'Pending' || start.status === 'SUCCESS') void readStatus(start);
              else
                setPayment({
                  step: 'read',
                  start,
                  state: {
                    conversationId: start.conversationId,
                    status: start.status,
                    plan: targetId,
                    amount: '',
                    currency: target.currency,
                  },
                });
            }}
          />
        </>
      )}
      <div aria-live="polite" className="module-stack">
        {payment && <PaymentNotice payment={payment} targetId={targetId} onCheck={readStatus} />}
      </div>
      {status !== 'SUCCESS' && (
        <div className="module-actions">
          <Button onClick={onCancel}>{m('modules.common.cancel')}</Button>
        </div>
      )}
    </section>
  );
}

function PaymentNotice({
  payment,
  targetId,
  onCheck,
}: {
  payment: Payment;
  targetId: string;
  onCheck: (start: CheckoutStart) => Promise<void>;
}) {
  const m = useMessage();
  const { start } = payment;
  const status = payment.step === 'read' ? payment.state.status : 'Pending';
  if (status === 'SUCCESS') {
    return (
      <Alert
        type="success"
        message={m('modules.subscription.checkout.success', { plan: targetId })}
      />
    );
  }
  if (status === 'Failed') {
    return <Alert type="error" message={m('modules.subscription.checkout.failed')} />;
  }
  if (status === 'Review') {
    return <Alert type="warning" message={m('modules.subscription.checkout.review')} />;
  }
  return (
    <>
      {payment.step === 'unread' && (
        <Alert type="warning" message={m('modules.subscription.checkout.statusFailed')} />
      )}
      {payment.step === 'read' && <p>{m('modules.subscription.checkout.pending')}</p>}
      {payment.step === 'read' && start.paymentPageUrl && (
        <p>
          <a href={start.paymentPageUrl} target="_blank" rel="noopener noreferrer">
            {m('modules.subscription.checkout.open')}
          </a>
        </p>
      )}
      <div className="module-actions">
        <Button onClick={() => void onCheck(start)}>
          {m('modules.subscription.checkout.check')}
        </Button>
      </div>
    </>
  );
}
