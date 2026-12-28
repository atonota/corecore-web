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
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { useFormat, useMessage, type MessageKey } from '@/app/locale';
import { BottomSheet, Button, Input } from '@/components/controls';
import { ActionDialog } from '@/components/dialog';

import { failureKind, useRead } from '../data';
import { ResourceView, Section } from '../shared';
import {
  isIyzicoCheckout,
  type PaymentClient,
  type PaymentSummary,
  type StoredCard,
} from './model';

export const PAYMENTS_ANCHOR = 'billing-payments';

interface Row {
  id: string;
  label: string;
  /** The sheet content. `close` closes the sheet before another dialog opens. */
  detail: (close: () => void) => ReactNode;
}

/** Each row opens its actions in the shared bottom sheet. */
function Rows({ rows, empty }: { rows: Row[]; empty: string }) {
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [selected, select] = useState<string | null>(null);
  const shown = rows.find((row) => row.id === selected);
  const close = useCallback(() => select(null), []);
  if (!rows.length) return <p>{empty}</p>;
  return (
    <>
      <ul className="billing-invoice-list">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className="billing-invoice-row billing-invoice-name"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                select(row.id);
              }}
            >
              {row.label}
            </button>
          </li>
        ))}
      </ul>
      <BottomSheet open={!!shown} title={shown?.label ?? ''} onClose={close} returnFocus={trigger}>
        {shown?.detail(close)}
      </BottomSheet>
    </>
  );
}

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

/** A status line: a success is announced politely, a failure as an alert. */
type Status = { key: MessageKey; ok?: true } | null;

async function load(client: PaymentClient, signal: AbortSignal) {
  const options = { signal };
  const [summary, cards] = await Promise.all([
    client.paymentSummary(options),
    client.listPaymentMethods(options),
  ]);
  return { summary, cards };
}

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
            // Focus moves the reader to the section. The browser scrolls it into view.
            onClick={() => document.getElementById(PAYMENTS_ANCHOR)?.focus()}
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
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [removing, setRemoving] = useState<StoredCard | null>(null);
  const read = useCallback((signal: AbortSignal) => load(client, signal), [client]);
  const { state, refresh } = useRead(read, 'billing-payments');
  const suspended = state.status === 'ready' && state.data.summary.suspended;
  useEffect(() => onSuspended(suspended), [onSuspended, suspended]);

  async function run(action: () => Promise<void>, done: Status = null) {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      await action();
      refresh();
      setStatus(done);
    } catch (error) {
      setStatus({ key: `modules.common.${failureKind(error, true)}` });
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  }

  async function addCard() {
    const url = await client.startCardRegistration();
    if (!isIyzicoCheckout(url)) throw new Error('invalid_checkout');
    window.location.assign(url);
  }

  const cardName = (card: StoredCard) =>
    m(card.isDefault ? 'billing.payment.card.nameDefault' : 'billing.payment.card.name', {
      last4: card.last4.slice(-4),
    });

  const body = (
    <ResourceView state={state} retry={refresh}>
      {({ summary, cards }) => {
        const cardRows: Row[] = cards.map((card) => ({
          id: card.id,
          label: cardName(card),
          detail: (close) => (
            <div className="module-actions">
              {!card.isDefault && (
                <Button
                  disabled={busy}
                  onClick={() => void run(() => client.setDefaultPaymentMethod(card.id))}
                >
                  {m('billing.payment.card.default.action')}
                </Button>
              )}
              <Button
                disabled={busy}
                onClick={() => {
                  // The sheet traps focus, so it closes before the confirmation opens.
                  close();
                  setRemoving(card);
                }}
              >
                {m('billing.payment.card.remove.action')}
              </Button>
            </div>
          ),
        }));
        return (
          <>
            <Rows rows={cardRows} empty={m('billing.payment.cards.empty')} />
            <div className="module-actions">
              <Button disabled={busy} onClick={() => void run(addCard)}>
                {m('billing.payment.card.add.action')}
              </Button>
            </div>
            <Transfer transfer={summary.transfer} />
            <Section title={m('billing.payment.credit.title')}>
              <p className="billing-number-text">
                {format.currency(summary.credit, summary.currency)}
              </p>
              <p>
                {m('billing.payment.budget.current', {
                  limit: format.currency(summary.limitTry, 'TRY'),
                  warning: format.currency(summary.warningTry, 'TRY'),
                })}
              </p>
              <form
                className="module-stack"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const [limit, warning] = ['limit', 'warning'].map((name) =>
                    form.get(name) === '' ? NaN : Number(form.get(name)),
                  );
                  // NaN fails every comparison, so an empty or broken value is refused too.
                  if (!(
                    limit !== undefined &&
                    warning !== undefined &&
                    warning >= 0 &&
                    warning <= limit
                  )) {
                    setStatus({ key: 'billing.payment.budget.invalid' });
                    return;
                  }
                  void run(() => client.saveBudget(limit, warning), {
                    key: 'billing.payment.budget.saved',
                    ok: true,
                  });
                }}
              >
                {(['limit', 'warning'] as const).map((name) => (
                  <div key={name} className="module-stack billing-field">
                    <label htmlFor={budgetId + name}>{m(`billing.payment.budget.${name}`)}</label>
                    <Input
                      id={budgetId + name}
                      name={name}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      defaultValue={name === 'limit' ? summary.limitTry : summary.warningTry}
                      disabled={busy}
                    />
                  </div>
                ))}
                <div className="module-actions">
                  <Button htmlType="submit" disabled={busy}>
                    {m('billing.payment.budget.save.action')}
                  </Button>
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
                      <time dateTime={acceptedAt}>{format.documentDateTime(acceptedAt)}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{m('billing.payment.consents.empty')}</p>
              )}
            </Section>
          </>
        );
      }}
    </ResourceView>
  );

  return (
    <div id={PAYMENTS_ANCHOR} tabIndex={-1} className="module-stack billing-payments">
      <Section title={m('billing.payment.title')}>
        {body}
        {status && <p role={status.ok ? 'status' : 'alert'}>{m(status.key)}</p>}
      </Section>
      <ActionDialog
        title={m('billing.payment.card.remove.title', { last4: removing?.last4.slice(-4) ?? '' })}
        open={removing !== null}
        confirmLabel={m('billing.payment.card.remove.confirm')}
        cancelLabel={m('billing.payment.card.remove.cancel')}
        danger
        loading={busy}
        onCancel={() => {
          if (!busy) setRemoving(null);
        }}
        onConfirm={() => {
          const card = removing;
          if (card) void run(() => client.removePaymentMethod(card.id));
        }}
      >
        {removing?.isDefault && <p>{m('billing.payment.card.remove.defaultNote')}</p>}
      </ActionDialog>
    </div>
  );
}
