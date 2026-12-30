/**
 * Plans and the current subscription on the "Site and plan" page (CW-P35, G-96).
 *
 * - Plans come from `get_panel_plans`, the current plan and the paid day from `get_subscription_info`.
 * - A plan change is previewed first and confirmed after (G-30). Nothing goes before the confirmation.
 * - The payment starts with `start_plan_checkout` and its result is read with `get_checkout_status`.
 *   iyzico's own page asks for the card. The panel never asks for card data and never keeps it.
 * - Stopping the renewal goes with `stop_renewal` after the person confirms.
 * - Writing requests go once through the idempotency runner (`../idempotent-action.tsx`).
 * - A started payment lives in the page, not in the preview. While it waits (`Pending`, `Review`)
 *   no plan opens another payment, also after cancel, another plan, a reload or in a second tab.
 *   A second tab hears the storage event and reads the record again under a shared lock. When the
 *   record goes, the subscription is read before the plans open. A payment starts only on a fresh read.
 * - The customer sees the plan's customer name. A plan without one is not shown.
 * The server checks the team, the role and the price on every request.
 */
import { Alert } from 'antd';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  ApiError,
  createIdempotentRunner,
  createKeyStore,
  idempotencyKeyName,
  type IdempotentRunner,
} from '@/api';
import { useFormat, useLocale, useMessage, type MessageKey } from '@/app/locale';
import { Button, Checkbox } from '@/components/controls';

import { useModule } from '../context';
import { IdempotentAction } from '../idempotent-action';
import { Section } from '../shared';
import { PlanSlot } from './PlanDetail';
import {
  paymentKey,
  planNameKey,
  previewPlanChange,
  readStoredPayment,
  storePayment,
  toPlanDetail,
  type CheckoutStart,
  type PanelPlan,
  type StoredPayment,
  type SubscriptionClient,
  type SubscriptionInfo,
  type TermsLinks,
  waits,
} from './subscription';

type Load =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; client: SubscriptionClient; plans: PanelPlan[]; info: SubscriptionInfo };

/**
 * Money and dates in the active language. A full tag from the environment wins (for example
 * `ru-RU`). The screen never rounds or converts the amount. Prices are monthly.
 */
function useFormatters() {
  const env = useModule();
  const format = useFormat();
  const m = useMessage();
  const appLocale = useLocale();
  const tag = env?.languageTag ?? appLocale;
  return useMemo(() => {
    const dayFormat = new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'UTC' });
    const money = (amount: number, currency: string) => format.money(amount, currency, tag);
    const monthly = (amount: number, currency: string, signed = false) =>
      `${signed && amount > 0 ? '+' : ''}${money(amount, currency)} ${m('modules.plan.perMonth')}`;
    return {
      tag,
      money,
      monthly,
      priced: (plan: PanelPlan) =>
        `${planName(m, plan.id)} · ${monthly(plan.amount, plan.currency)}`,
      // A date-only ISO value is read as midnight UTC, so the day never moves.
      day: (value: string) => dayFormat.format(new Date(value)),
    };
  }, [tag, format, m]);
}

/** Customer name of a plan. Without a catalogue name the internal identity never shows. */
const planName = (m: ReturnType<typeof useMessage>, id: string | null) =>
  m(planNameKey(id) ?? 'modules.subscription.unknown');

/** Label and value pairs. The values are already written in the active language. */
function Facts({ rows }: { rows: [MessageKey, string][] }) {
  const m = useMessage();
  return (
    <dl className="module-context">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{m(label)}</dt>
          <dd translate="no">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The key store uses the browser's lock, as on the other screens with lasting actions. */
const useRunner = () => useMemo(() => createIdempotentRunner({ store: createKeyStore() }), []);

export function SubscriptionView({ readOnly }: { readOnly: boolean }) {
  const m = useMessage();
  const client = useModule()?.client?.subscription;
  // The production build has no access path yet (`live-config.ts`), so it keeps only the info text.
  const loader = import.meta.env.MODE === 'production' ? undefined : client;
  const [attempt, setAttempt] = useState(0);
  // The answer is kept with its attempt number. A new attempt shows the loading text again.
  const [loaded, setLoaded] = useState<{ attempt: number; load: Load } | null>(null);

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
  if (loader && load.status === 'ready') {
    return <Subscription {...load} readOnly={readOnly} onInfo={setInfo} />;
  }
  // Without the live setting there is no plan client. No request goes to the plan service.
  return (
    <Section title={m('modules.common.plans')}>
      {!loader ? (
        <Alert role="status" type="info" message={m('modules.subscription.liveOff')} />
      ) : load.status === 'loading' ? (
        <p role="status">{m('modules.subscription.loading')}</p>
      ) : (
        <>
          <Alert type="error" message={m('modules.subscription.loadFailed')} />
          <Button onClick={() => setAttempt((n) => n + 1)}>
            {m('modules.subscription.retry')}
          </Button>
        </>
      )}
    </Section>
  );
}

interface ReadyProps {
  client: SubscriptionClient;
  plans: readonly PanelPlan[];
  info: SubscriptionInfo;
  readOnly: boolean;
  onInfo: (info: SubscriptionInfo) => void;
}

/**
 * The payment area: the payment and a text about it. `seq` grows with every new text, so the same
 * text is read out again. `null` payment: none started or the last one ended.
 */
interface PaymentView {
  payment: StoredPayment | null;
  notice?: { text: string; type: 'info' | 'warning' } | undefined;
  seq: number;
}

/** Errors that end the session. The text asks the person to sign in again. */
const SESSION_ERRORS = new Set<ApiError['kind']>(['session_expired', 'csrf']);

/** Both are the same started payment, or both are none. */
const samePayment = (a: StoredPayment | null, b: StoredPayment | null) =>
  a?.start.conversationId === b?.start.conversationId;

const warn = (text: string) => ({ text, type: 'warning' as const });

function Subscription({ client, plans, info, readOnly, onInfo }: ReadyProps) {
  const m = useMessage();
  const tenant = useModule()?.tenant ?? '';
  const { tag } = useFormatters();
  const [targetId, setTargetId] = useState<string | null>(null);
  const [view, setView] = useState<PaymentView>(() => ({
    payment: readStoredPayment(tenant),
    seq: 0,
  }));
  const [busy, setBusy] = useState(false);
  const noticeBox = useRef<HTMLDivElement>(null);
  // A pressed button may leave with the next answer. Its focus then moves to the payment notice.
  const pressed = useRef(false);
  const initial = useRef(view.payment);
  // The payment on screen, kept in step with every change. A late answer compares with it.
  const shown = useRef(view.payment);
  // Only the answer of the last status check is applied.
  const lastCheck = useRef(0);
  const keys = useRunner();
  // One runner for every plan. The lock opens when the last attempt of a run ends.
  const runner = useMemo<IdempotentRunner>(
    () => ({
      run: (name, send) => {
        setBusy(true);
        return keys.run(name, send).finally(() => setBusy(false));
      },
    }),
    [keys],
  );
  const cards = useMemo(
    () =>
      plans.flatMap((plan) =>
        planNameKey(plan.id) ? [toPlanDetail(plan, planName(m, plan.id))] : [],
      ),
    [plans, m],
  );

  /**
   * The one place that changes the payment area. `undefined` keeps the payment. A new payment is
   * stored for a reload and for a second tab. `focus`: the answer follows a press.
   */
  const show = useCallback(
    (payment: StoredPayment | null | undefined, notice?: PaymentView['notice'], focus = false) => {
      if (payment !== undefined) {
        storePayment(tenant, payment);
        shown.current = payment;
      }
      pressed.current = focus;
      setView((last) => ({
        payment: payment === undefined ? last.payment : payment,
        notice,
        seq: last.seq + 1,
      }));
    },
    [tenant],
  );

  // Another tab started or ended a payment. An ended one may have changed the plan, so the plans
  // stay locked until the subscription is read again. The record is read again after the read,
  // because the other tab may have started a new payment meanwhile.
  useEffect(() => {
    const sync = () => {
      const last = shown.current;
      const payment = readStoredPayment(tenant) ?? (waits(last?.status) ? null : last);
      shown.current = payment;
      // A changed payment takes its old notice away.
      const same = samePayment(payment, last) && payment?.status === last?.status;
      setView((view) => ({ ...view, payment, notice: same ? view.notice : undefined }));
    };
    const listen = (event: StorageEvent) => {
      if (event.key !== paymentKey(tenant)) return;
      if (readStoredPayment(tenant)) return sync();
      void client
        .getSubscription({})
        .then(onInfo, () => undefined)
        .finally(sync);
    };
    window.addEventListener('storage', listen);
    return () => window.removeEventListener('storage', listen);
  }, [client, onInfo, tenant]);

  useLayoutEffect(() => {
    const lost = !document.activeElement || document.activeElement === document.body;
    if (pressed.current && lost) noticeBox.current?.focus();
    pressed.current = false;
  }, [view]);

  // The status read and the plan read after it are separate. A failed plan read keeps the success
  // and shows the plan that Press confirmed with the payment.
  const readStatus = useCallback(
    async (current: StoredPayment, focus = false) => {
      const check = ++lastCheck.current;
      // A later check, a payment of another tab or a changed screen makes this answer old.
      const old = () => {
        const stored = readStoredPayment(tenant);
        return (
          check !== lastCheck.current ||
          !samePayment(shown.current, current) ||
          (stored !== null && !samePayment(stored, current))
        );
      };
      let status: StoredPayment['status'];
      try {
        status = (await client.checkoutStatus(current.start.conversationId, {})).status;
      } catch (error) {
        if (old()) return;
        // Press does not know the payment. The record goes, so it never locks the plans.
        const gone = error instanceof ApiError && error.kind === 'not_found';
        const key = gone ? 'notFound' : 'statusFailed';
        return show(gone ? null : current, warn(m(`modules.subscription.checkout.${key}`)), focus);
      }
      if (old()) return;
      const still = focus && waits(status);
      const checked = { text: m('modules.subscription.checkout.checked'), type: 'info' as const };
      show({ ...current, status }, still ? checked : undefined, focus);
      if (status !== 'SUCCESS') return;
      onInfo(await client.getSubscription({}).catch(() => ({ ...info, plan: current.plan })));
    },
    [client, info, m, onInfo, show, tenant],
  );

  // A payment kept before the reload is read again at once.
  useEffect(() => {
    const first = initial.current;
    initial.current = null;
    if (first) void readStatus(first);
  }, [readStatus]);

  const startCheckout = useCallback(
    async (plan: string, key: string) => {
      // An old notice never stands next to a new payment.
      setView((view) => ({ ...view, notice: undefined }));
      // The shared lock keeps a second tab out until this tab has stored its payment.
      return await navigator.locks.request(paymentKey(tenant), async () => {
        const stored = readStoredPayment(tenant);
        if (stored) {
          show(stored, undefined, true);
          return stored.start;
        }
        // Another tab may have paid already. No payment starts on an old subscription.
        // A failed read is no answer: an earlier attempt may have opened a payment, so the key stays.
        // A session error goes as it is: the person signs in again and the runner keeps the key.
        const fresh = await client.getSubscription({}).catch((error: unknown) => {
          if (error instanceof ApiError && SESSION_ERRORS.has(error.kind)) throw error;
          throw new Error('subscription unread');
        });
        onInfo(fresh);
        if (fresh.plan === plan) {
          const name = planName(m, plan);
          show(undefined, warn(m('modules.subscription.checkout.samePlan', { plan: name })), true);
          return null;
        }
        const start = await client.startCheckout(
          { plan, termsAccepted: true, idempotencyKey: key },
          {},
        );
        // Every start is checked, also a settled replay. The status answer is the final word.
        const next: StoredPayment = { plan, start, status: 'Pending' };
        show(next, undefined, true);
        void readStatus(next);
        return start;
      });
    },
    [client, m, onInfo, readStatus, show, tenant],
  );

  const { payment, notice } = view;
  return (
    <>
      <CurrentSubscription
        client={client}
        plans={plans}
        info={info}
        readOnly={readOnly}
        onInfo={onInfo}
      />
      <Section title={m('modules.common.plans')}>
        <PlanSlot plans={cards} selectedId={targetId} onSelect={setTargetId} formatLocale={tag} />
      </Section>
      {targetId && (
        <PlanChange
          key={targetId}
          plans={plans}
          info={info}
          terms={client.terms}
          targetId={targetId}
          readOnly={readOnly}
          waiting={waits(payment?.status)}
          busy={busy}
          runner={runner}
          send={startCheckout}
          onCancel={() => {
            // The focus goes back to the card. Only named plans have a card, so the id is plain.
            flushSync(() => setTargetId(null));
            document
              .querySelector<HTMLElement>(`[data-plan-id="${targetId}"] .plan-card__select`)
              ?.focus();
          }}
        />
      )}
      <div aria-live="polite" className="module-stack" ref={noticeBox} tabIndex={-1}>
        {notice && <Alert key={view.seq} type={notice.type} message={notice.text} />}
        {payment && <PaymentNotice payment={payment} onCheck={() => readStatus(payment, true)} />}
      </div>
    </>
  );
}

function CurrentSubscription({ client, plans, info, readOnly, onInfo }: ReadyProps) {
  const m = useMessage();
  const env = useModule();
  const runner = useRunner();
  const { priced, day } = useFormatters();
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLDivElement>(null);
  // The pressed button leaves the page, so the focus moves to what takes its place.
  const toggle = (open: boolean) => {
    flushSync(() => setConfirming(open));
    (open ? question : stopButton).current?.focus();
  };
  const current = plans.find((plan) => plan.id === info.plan);
  // Only a renewing subscription with a record name can stop. A read-only role cannot.
  const subscription = !readOnly && info.renews !== false && info.subscription;
  const title = m('modules.subscription.current');
  const stopTitle = m('modules.subscription.stop.title');
  return (
    <Section title={title} headingRef={heading}>
      {!info.plan ? (
        <p>{m('modules.subscription.noPlan')}</p>
      ) : (
        <Facts
          rows={[
            ['modules.subscription.plan', current ? priced(current) : planName(m, info.plan)],
            [
              'modules.subscription.periodEnd',
              info.periodEnd ? day(info.periodEnd) : m('modules.subscription.unknown'),
            ],
            [
              'modules.subscription.renewal',
              info.renews === false && info.periodEnd
                ? m('modules.subscription.endsOn', { date: day(info.periodEnd) })
                : m(info.renews ? 'modules.subscription.renews' : 'modules.subscription.unknown'),
            ],
          ]}
        />
      )}
      {subscription && !confirming && (
        <div className="module-actions">
          <Button ref={stopButton} onClick={() => toggle(true)}>
            {m('modules.subscription.stop.action')}
          </Button>
        </div>
      )}
      {subscription && confirming && (
        <div
          ref={question}
          tabIndex={-1}
          role="group"
          aria-label={stopTitle}
          className="module-stack"
        >
          <p>
            <strong>{stopTitle}</strong>
          </p>
          <p>{m('modules.subscription.stop.body')}</p>
          <IdempotentAction
            name={idempotencyKeyName(env?.tenant ?? '', 'stop-renewal', subscription)}
            label={m('modules.subscription.stop.confirm')}
            runner={runner}
            send={() => client.stopRenewal(subscription, {})}
            onDone={(result) => {
              flushSync(() => {
                setConfirming(false);
                onInfo({ ...info, renews: false, periodEnd: result.periodEnd });
              });
              heading.current?.focus();
            }}
          />
          <div className="module-actions">
            <Button onClick={() => toggle(false)}>{m('modules.common.cancel')}</Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function PlanChange({
  plans,
  info,
  terms,
  targetId,
  readOnly,
  waiting,
  busy,
  runner,
  send,
  onCancel,
}: {
  plans: readonly PanelPlan[];
  info: SubscriptionInfo;
  terms: TermsLinks | null;
  targetId: string;
  readOnly: boolean;
  /** A payment waits for its final state. No new payment opens. */
  waiting: boolean;
  /** A payment is being sent. Every confirm button stays closed until its last attempt ends. */
  busy: boolean;
  runner: IdempotentRunner;
  /** `null`: no payment started, the page says why. */
  send: (plan: string, key: string) => Promise<CheckoutStart | null>;
  onCancel: () => void;
}) {
  const m = useMessage();
  const env = useModule();
  const { money, monthly, priced, day } = useFormatters();
  const [accepted, setAccepted] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const preview = previewPlanChange(plans, info, targetId);
  useEffect(() => heading.current?.focus(), []);

  if (!preview) return null;
  const title = m('modules.subscription.change.title');
  const cancel = (
    <div className="module-actions">
      <Button onClick={onCancel}>{m('modules.common.cancel')}</Button>
    </div>
  );
  if (info.plan === targetId) {
    return (
      <Section title={title} headingRef={heading}>
        <p>{m('modules.subscription.change.samePlan')}</p>
        {cancel}
      </Section>
    );
  }
  const { current, target, difference, periodEnd } = preview;
  return (
    <Section title={title} headingRef={heading}>
      <Facts
        rows={[
          [
            'modules.subscription.change.current',
            current
              ? priced(current)
              : m(info.plan ? 'modules.subscription.unknown' : 'modules.subscription.noPlan'),
          ],
          ['modules.subscription.change.new', priced(target)],
          [
            'modules.subscription.change.difference',
            difference === null
              ? m('modules.subscription.unknown')
              : monthly(difference, target.currency, true),
          ],
          [
            // Press takes the Turkish lira price of the new plan now.
            'modules.subscription.change.dueNow',
            target.currency === 'TRY'
              ? money(target.amount, 'TRY')
              : m('modules.subscription.unknown'),
          ],
          [
            'modules.subscription.change.periodEnd',
            periodEnd ? day(periodEnd) : m('modules.subscription.unknown'),
          ],
        ]}
      />
      <p>{m('modules.subscription.change.card')}</p>
      {!readOnly && !waiting && !terms && <p>{m('modules.subscription.terms.missing')}</p>}
      {!readOnly && !waiting && terms && (
        <>
          <ul className="module-stack">
            {(
              [
                ['modules.subscription.terms.distanceSales', terms.distanceSales],
                ['modules.subscription.terms.preliminary', terms.preliminaryInformation],
                ['modules.subscription.terms.privacy', terms.privacyNotice],
              ] as const
            ).map(([key, href]) => (
              <li key={key}>
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {m(key)}
                </a>
              </li>
            ))}
          </ul>
          <Checkbox checked={accepted} onChange={(event) => setAccepted(event.target.checked)}>
            {m('modules.subscription.change.terms')}
          </Checkbox>
          <IdempotentAction
            name={idempotencyKeyName(env?.tenant ?? '', 'plan-checkout', targetId)}
            label={m('modules.subscription.change.confirm')}
            runner={runner}
            send={(key) => send(targetId, key)}
            disabled={!accepted || busy}
            quietDone
          />
        </>
      )}
      {cancel}
    </Section>
  );
}

function PaymentNotice({
  payment,
  onCheck,
}: {
  payment: StoredPayment;
  onCheck: () => Promise<void>;
}) {
  const m = useMessage();
  const { start, status } = payment;
  if (status === 'SUCCESS') {
    const plan = planName(m, payment.plan);
    return <Alert type="success" message={m('modules.subscription.checkout.success', { plan })} />;
  }
  if (status === 'Failed') {
    return <Alert type="error" message={m('modules.subscription.checkout.failed')} />;
  }
  return (
    <>
      {status === 'Review' && (
        <Alert type="warning" message={m('modules.subscription.checkout.review')} />
      )}
      {status === 'Pending' && <p>{m('modules.subscription.checkout.pending')}</p>}
      {status === 'Pending' && start.paymentPageUrl && (
        <p>
          <a href={start.paymentPageUrl} target="_blank" rel="noopener noreferrer">
            {m('modules.subscription.checkout.open')}
          </a>
        </p>
      )}
      <div className="module-actions">
        <Button onClick={() => void onCheck()}>{m('modules.subscription.checkout.check')}</Button>
      </div>
    </>
  );
}
