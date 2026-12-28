/**
 * Payment methods, credit balance, bank transfer, budget and consent history (CW-P36, G-96).
 *
 * Card data comes from the Press calls `get_payment_methods`, `set_as_default` and
 * `remove_payment_method`. The panel never takes a card number: a new card is added on the
 * iyzico page. Bank details and the `PRS-` reference come from the server.
 *
 * Cards and consents are lists on every screen. A tap on a card opens the shared bottom sheet.
 */
import { Alert } from 'antd';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useFormat, useMessage, type MessageKey } from '@/app/locale';
import { BottomSheet, Button, Input } from '@/components/controls';
import { ActionDialog } from '@/components/dialog';
import { focusIsLost } from '@/components/dialog/focus-return';
import { duration } from '@/design/motion';

import { failureKind, useRead } from '../data';
import { ResourceView, Section } from '../shared';
import {
  isIyzicoCheckout,
  type PaymentClient,
  type PaymentSummary,
  type StoredCard,
} from './model';

export const PAYMENTS_ANCHOR = 'billing-payments';

function Transfer({ transfer }: { transfer: PaymentSummary['transfer'] }) {
  const m = useMessage();
  const [result, setResult] = useState<'copied' | 'copyFailed' | null>(null);
  async function copy() {
    setResult(null);
    try {
      await navigator.clipboard.writeText(transfer.reference);
      setResult('copied');
    } catch {
      setResult('copyFailed');
    }
  }
  const details: [string, string][] = [
    [m('billing.payment.transfer.bank'), transfer.bank],
    [m('billing.payment.transfer.recipient'), transfer.beneficiary],
    [m('billing.payment.transfer.iban'), transfer.iban],
    [m('billing.payment.transfer.reference'), transfer.reference],
  ];
  return (
    <details className="billing-transfer">
      <summary>{m('billing.payment.transfer.title')}</summary>
      <div className="module-stack">
        <dl className="billing-details">
          {details.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <p>{m('billing.payment.transfer.help')}</p>
        <div className="module-actions">
          <Button onClick={() => void copy()}>{m('billing.payment.transfer.copy.action')}</Button>
        </div>
        <p role="status" aria-live="polite">
          {result === 'copied' && m('billing.payment.transfer.copied')}
          {result === 'copyFailed' && m('billing.payment.transfer.copyFailed')}
        </p>
      </div>
    </details>
  );
}

/**
 * The result of an action. A success is announced politely, a failure as an alert.
 * `at` names the place of the action: a card id, `ADD` or `BUDGET`.
 */
type Status = { at: string; key: MessageKey; ok?: true } | null;

const ADD = ':add';
const BUDGET = ':budget';

type BudgetField = 'limit' | 'warning';

/** The suspension warning. It sits at the top of the page and leads to the payment section. */
export function SuspendedNotice() {
  const m = useMessage();
  return (
    <Alert
      type="warning"
      role="alert"
      message={
        <>
          {m('billing.payment.suspended')}{' '}
          <a
            href={`#${PAYMENTS_ANCHOR}`}
            // The heading takes the focus, so its short focus line is on the screen.
            onClick={(event) => {
              const heading = document.querySelector<HTMLElement>(`#${PAYMENTS_ANCHOR} h2`);
              if (!heading) return;
              event.preventDefault();
              heading.focus();
            }}
          >
            {m('billing.payment.suspended.action')}
          </a>
        </>
      }
    />
  );
}

export function Payments({
  client,
  onSuspended,
}: {
  client: PaymentClient;
  onSuspended: (suspended: boolean) => void;
}) {
  const m = useMessage();
  const format = useFormat();
  const budgetId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  /** One action runs at a time. The action buttons show the wait but keep the focus. */
  const [busy, setBusy] = useState(false);
  const waiting = busy && { delay: duration.mid };
  const [status, setStatus] = useState<Status>(null);
  const [invalid, setInvalid] = useState<Partial<Record<BudgetField, MessageKey>>>({});
  /** The card in the bottom sheet, and the card in the removal dialog. */
  const [picked, setPicked] = useState<StoredCard | null>(null);
  const [removing, setRemoving] = useState<StoredCard | null>(null);
  const read = useCallback(
    async (signal: AbortSignal) => {
      const [summary, cards] = await Promise.all([
        client.paymentSummary({ signal }),
        client.listPaymentMethods({ signal }),
      ]);
      return { summary, cards };
    },
    [client],
  );
  const { state, refresh } = useRead(read, 'billing-payments', true);
  const suspended = state.status === 'ready' ? state.data.summary.suspended : null;
  const failed = state.status === 'error';
  // Only a finished read changes the warning. Another client starts without one.
  useEffect(() => {
    if (suspended !== null) onSuspended(suspended);
  }, [onSuspended, suspended]);
  useEffect(() => () => onSuspended(false), [onSuspended, client]);
  // A failed read after an action removes the focused control.
  const acted = useRef(false);
  const later = useRef<number>();
  useEffect(() => {
    if (failed && acted.current && focusIsLost()) heading.current?.focus();
  }, [failed]);

  async function run(at: string, action: () => Promise<void>, done?: MessageKey) {
    if (busy) return;
    window.clearTimeout(later.current);
    setBusy(true);
    setStatus(null);
    try {
      await action();
      if (!done) return;
      acted.current = true;
      // The reader may have opened another card in the meantime. That sheet stays.
      setPicked((card) => (card?.id === at ? null : card));
      setRemoving(null);
      refresh();
      // An open layer makes the page inert. Text that comes after it closes is announced.
      later.current = window.setTimeout(() => setStatus({ at, key: done, ok: true }), duration.mid);
    } catch (error) {
      const kind = failureKind(error, true);
      setStatus({
        at,
        key:
          kind !== 'uncertain'
            ? `modules.common.${kind}`
            : done
              ? 'billing.payment.uncertain'
              : 'billing.payment.card.add.failed',
      });
    } finally {
      setBusy(false);
    }
  }

  async function addCard() {
    const url = await client.startCardRegistration();
    if (!isIyzicoCheckout(url)) throw new Error('invalid_checkout');
    window.location.assign(url);
  }

  function saveBudget(form: HTMLFormElement) {
    const data = new FormData(form);
    // An empty field reads as NaN. NaN fails every comparison, so it is refused.
    const value = (name: BudgetField) => Number(data.get(name) || NaN);
    const limit = value('limit');
    const warning = value('warning');
    const errors: typeof invalid = {};
    if (!(limit >= 0)) errors.limit = 'billing.payment.budget.amount';
    if (!(warning >= 0)) errors.warning = 'billing.payment.budget.amount';
    else if (warning > limit) errors.warning = 'billing.payment.budget.invalid';
    setInvalid(errors);
    const first = errors.limit ? 'limit' : errors.warning && 'warning';
    if (first) {
      setStatus(null);
      document.getElementById(budgetId + first)?.focus();
    } else {
      void run(BUDGET, () => client.saveBudget(limit, warning), 'billing.payment.budget.saved');
    }
  }

  const cardName = (card: StoredCard) =>
    m(card.isDefault ? 'billing.payment.card.nameDefault' : 'billing.payment.card.name', {
      last4: card.last4.slice(-4),
    });
  const layer = picked ?? removing;
  const problem = (shown: boolean) =>
    shown &&
    status &&
    !status.ok && (
      <p role="alert" className="billing-error">
        {m(status.key)}
      </p>
    );
  const inBudget = status?.at === BUDGET;
  const inLayer = problem(status?.at === layer?.id);
  /** The live region stays on the page, so a screen reader notices its new text. */
  const success = (shown: boolean) => (
    <p role="status" className="billing-result">
      {shown && status?.ok && m(status.key)}
    </p>
  );
  function closeLayer() {
    setPicked(null);
    setRemoving(null);
    // The late result of another card stays for the page.
    if (status?.at === layer?.id) setStatus(null);
  }

  const body = (
    <ResourceView
      state={state}
      retry={() => {
        // The retry button leaves the page during the new read.
        heading.current?.focus();
        refresh();
      }}
    >
      {({ summary, cards }) => (
        <>
          {cards.length ? (
            <ul className="billing-invoice-list">
              {cards.map((card) => (
                <li key={card.id}>
                  <button
                    type="button"
                    className="billing-invoice-row billing-invoice-name"
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setStatus(null);
                      setPicked(card);
                    }}
                  >
                    {cardName(card)}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>{m('billing.payment.cards.empty')}</p>
          )}
          <div className="module-actions">
            <Button loading={waiting} onClick={() => void run(ADD, addCard)}>
              {m('billing.payment.card.add.action')}
            </Button>
            {problem(!layer && !inBudget)}
          </div>
          <Transfer transfer={summary.transfer} />
          <Section title={m('billing.payment.credit.title')}>
            <p className="billing-number-text">
              {format.currency(summary.credit, summary.currency)}
            </p>
          </Section>
          <Section title={m('billing.payment.budget.title')}>
            <p>
              {m('billing.payment.budget.current', {
                limit: format.currency(summary.limitTry, 'TRY'),
                warning: format.currency(summary.warningTry, 'TRY'),
              })}
            </p>
            <form
              className="module-stack billing-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                saveBudget(event.currentTarget);
              }}
            >
              {(['limit', 'warning'] as const).map((name) => {
                const id = budgetId + name;
                const error = invalid[name];
                return (
                  <div key={name} className="module-stack billing-field">
                    <label htmlFor={id}>{m(`billing.payment.budget.${name}`)}</label>
                    <Input
                      id={id}
                      name={name}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      defaultValue={name === 'limit' ? summary.limitTry : summary.warningTry}
                      {...(error && {
                        status: 'error' as const,
                        'aria-invalid': true,
                        'aria-describedby': `${id}-error`,
                      })}
                    />
                    {error && (
                      <p id={`${id}-error`} className="billing-error">
                        {m(error)}
                      </p>
                    )}
                  </div>
                );
              })}
              <div className="module-actions">
                <Button htmlType="submit" loading={waiting}>
                  {m('billing.payment.budget.save.action')}
                </Button>
                {problem(inBudget)}
                {success(inBudget)}
              </div>
            </form>
          </Section>
          <Section title={m('billing.payment.consents.title')}>
            {summary.consents.length ? (
              <ul className="billing-invoice-list">
                {summary.consents.map(({ kind, version, acceptedAt }) => (
                  <li
                    key={kind + version + acceptedAt}
                    className="billing-invoice-row billing-static-row"
                  >
                    <span>{m(`billing.payment.consents.${kind}`, { version })}</span>
                    <time className="billing-muted" dateTime={acceptedAt}>
                      {format.documentDateTime(acceptedAt)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{m('billing.payment.consents.empty')}</p>
            )}
          </Section>
        </>
      )}
    </ResourceView>
  );

  return (
    <div id={PAYMENTS_ANCHOR} className="module-stack billing-payments">
      <Section title={m('billing.payment.title')} headingRef={heading}>
        {/* Outside the read, so a success stays when the next read fails. */}
        {success(!layer && (!inBudget || state.status !== 'ready'))}
        {body}
      </Section>
      <BottomSheet
        open={!!picked}
        title={picked ? cardName(picked) : ''}
        returnFocus={trigger}
        onClose={closeLayer}
      >
        {picked && (
          <div className="billing-table-actions">
            {!picked.isDefault && (
              <Button
                loading={waiting}
                onClick={() =>
                  void run(
                    picked.id,
                    () => client.setDefaultPaymentMethod(picked.id),
                    'billing.payment.card.default.done',
                  )
                }
              >
                {m('billing.payment.card.default.action')}
              </Button>
            )}
            <Button
              disabled={busy}
              onClick={() => {
                // The sheet traps focus, so it closes before the confirmation opens.
                closeLayer();
                setRemoving(picked);
              }}
            >
              {m('billing.payment.card.remove.action')}
            </Button>
            {inLayer}
          </div>
        )}
      </BottomSheet>
      <ActionDialog
        title={m('billing.payment.card.remove.title', { last4: removing?.last4.slice(-4) ?? '' })}
        open={removing !== null}
        confirmLabel={m('billing.payment.card.remove.action')}
        cancelLabel={m('modules.common.cancel')}
        danger
        loading={busy}
        onCancel={() => {
          if (!busy) closeLayer();
        }}
        onConfirm={() => {
          const card = removing;
          if (!card) return;
          void run(
            card.id,
            async () => {
              await client.removePaymentMethod(card.id);
              // The removed row cannot take the focus back.
              heading.current?.focus();
            },
            'billing.payment.card.remove.done',
          );
        }}
      >
        {removing?.isDefault && <p>{m('billing.payment.card.remove.defaultNote')}</p>}
        {inLayer}
      </ActionDialog>
    </div>
  );
}
