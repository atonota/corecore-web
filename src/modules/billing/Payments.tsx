import { Alert, Drawer, Modal } from 'antd';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button, Input } from '@/components/controls';
import { useCompactLayout } from '@/shell/layout/useMedia';
import { useModule } from '../context';
import { Section } from '../shared';
import { useBillingCopy, usePaymentCopy } from './messages';
import type { PaymentClient, PaymentSummary } from './model';

interface Row {
  id: string;
  label: string;
  detail: ReactNode;
}

function PaymentRows({ headers, rows }: { headers: [string, string]; rows: Row[] }) {
  const compact = useCompactLayout();
  const copy = usePaymentCopy();
  const [selected, select] = useState<string>();
  const current = rows.find((row) => row.id === selected);
  if (!rows.length) return <p>{copy.empty}</p>;
  return (
    <>
      {compact ? (
        <ul className="module-stack payment-list">
          {rows.map((row) => (
            <li key={row.id}>
              <Button block onClick={() => select(row.id)}>
                {row.label}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="module-scroll">
          <table className="module-table">
            <thead>
              <tr>
                {headers.map((text) => (
                  <th key={text} scope="col">
                    {text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.label}</th>
                  <td>{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Drawer
        placement="bottom"
        rootClassName="payment-sheet"
        height="80dvh"
        open={!!current}
        onClose={() => select(undefined)}
        title={current?.label}
        closable={false}
      >
        <div className="module-stack">
          {current?.detail}
          <Button onClick={() => select(undefined)}>{copy.close}</Button>
        </div>
      </Drawer>
    </>
  );
}

function Transfer({ transfer }: { transfer: PaymentSummary['transfer'] }) {
  const copy = usePaymentCopy();
  const [result, setResult] = useState<'copied' | 'copyFailed'>();
  async function copyCode() {
    setResult(undefined);
    try {
      await navigator.clipboard.writeText(transfer.reference);
      setResult('copied');
    } catch {
      setResult('copyFailed');
    }
  }
  return (
    <details className="payment-transfer">
      <summary>{copy.transfer}</summary>
      <div className="module-stack">
        <dl className="billing-summary payment-bank">
          {[
            [copy.bank, transfer.bank],
            [copy.recipient, transfer.beneficiary],
            [copy.iban, transfer.iban],
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p>{copy.instructions}</p>
        <bdi>{transfer.reference}</bdi>
        <Button onClick={() => void copyCode()}>{copy.copy}</Button>
        <p role="status">{result && copy[result]}</p>
      </div>
    </details>
  );
}

async function loadPayments(client: PaymentClient): Promise<PaymentSummary> {
  const [summary, cards] = await Promise.all([
    client.loadBillingSummary(),
    client.get_payment_methods(),
  ]);
  return { ...summary, cards };
}

export function Payments({ client }: { client: PaymentClient }) {
  const copy = usePaymentCopy();
  const budgetId = useId();
  const billingCopy = useBillingCopy();
  const locale = useModule()?.locale ?? 'en';
  const [data, setData] = useState<PaymentSummary>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'saved' | 'error' | 'invalid'>();
  const [remove, setRemove] = useState<Pick<Row, 'id' | 'label'>>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    loadPayments(client).then(
      (value) => {
        if (active) setData(value);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [client, attempt]);
  if (failed)
    return (
      <div role="alert">
        {copy.failed}{' '}
        <Button
          onClick={() => {
            setData(undefined);
            setFailed(false);
            retry(attempt + 1);
          }}
        >
          {billingCopy.retry}
        </Button>
      </div>
    );
  if (!data) return <p role="status">{copy.loading}</p>;
  async function run(action: () => Promise<void>, budget = false) {
    if (busy) return;
    setBusy(true);
    setStatus(undefined);
    try {
      await action();
      setRemove(undefined);
      try {
        setData(await loadPayments(client));
      } catch {
        setFailed(true);
        return;
      }
      if (budget) setStatus('saved');
    } catch {
      setRemove(undefined);
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }
  async function addCard() {
    const url = new URL(await client.startCardRegistration());
    if (
      url.protocol !== 'https:' ||
      !(url.hostname === 'iyzico.com' || url.hostname.endsWith('.iyzico.com')) ||
      url.username ||
      url.password ||
      url.port
    )
      throw new Error('Invalid checkout origin');
    window.location.assign(url.href);
  }
  const cards = data.cards.map(({ id, last4, isDefault }) => {
    const label = ['••••', last4.slice(-4), isDefault ? copy.default : ''].join(' ').trim();
    return {
      id,
      label,
      detail: (
        <div className="module-actions">
          {!isDefault && (
            <Button disabled={busy} onClick={() => void run(() => client.set_as_default(id))}>
              {copy.make}
            </Button>
          )}
          <Button disabled={busy} onClick={() => setRemove({ id, label })}>
            {copy.remove}
          </Button>
        </div>
      ),
    };
  });
  return (
    <>
      {data.suspended && (
        <Alert
          type="warning"
          role="alert"
          message={
            <>
              {copy.suspended} <a href="#payments">{copy.go}</a>
            </>
          }
        />
      )}
      <div id="payments" tabIndex={-1} className="module-stack">
        <Section title={copy.methods}>
          <PaymentRows headers={[copy.card, copy.actions]} rows={cards} />
          <Modal
            title={copy.confirm}
            open={!!remove}
            okText={copy.yes}
            cancelText={copy.cancel}
            confirmLoading={busy}
            onCancel={() => {
              if (!busy) setRemove(undefined);
            }}
            onOk={() => {
              if (remove) void run(() => client.remove_payment_method(remove.id));
            }}
          >
            {remove?.label}
          </Modal>
          <div>
            <Button disabled={busy} onClick={() => void run(addCard)}>
              {copy.add}
            </Button>
          </div>
          <Transfer transfer={data.transfer} />
        </Section>
        <Section title={copy.credit}>
          <p>
            {new Intl.NumberFormat(locale, {
              style: 'currency',
              currency: data.currency,
              currencyDisplay: 'code',
            }).format(data.credit)}
          </p>
          <form
            className="module-stack payment-budget"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const limit = Number(form.get('limit'));
              const warning = Number(form.get('warning'));
              if (
                !Number.isFinite(limit) ||
                !Number.isFinite(warning) ||
                warning < 0 ||
                warning > limit
              ) {
                setStatus('invalid');
                return;
              }
              void run(() => client.saveBudget(limit, warning), true);
            }}
          >
            <div className="module-stack billing-field">
              <label htmlFor={budgetId + '-limit'}>{copy.limit}</label>
              <Input
                id={budgetId + '-limit'}
                name="limit"
                type="number"
                required
                min={0}
                step="0.01"
                defaultValue={data.limitTry}
                disabled={busy}
              />
            </div>
            <div className="module-stack billing-field">
              <label htmlFor={budgetId + '-warning'}>{copy.warning}</label>
              <Input
                id={budgetId + '-warning'}
                name="warning"
                type="number"
                required
                min={0}
                step="0.01"
                defaultValue={data.warningTry}
                disabled={busy}
              />
            </div>
            <Button htmlType="submit" disabled={busy}>
              {copy.save}
            </Button>
          </form>
          {status && <p role={status === 'saved' ? 'status' : 'alert'}>{copy[status]}</p>}
        </Section>
        <Section title={copy.history}>
          <PaymentRows
            headers={[copy.document, copy.date]}
            rows={data.consents.map(({ kind, version, acceptedAt }) => ({
              id: JSON.stringify([kind, version, acceptedAt]),
              label: [copy[kind], version].join(' '),
              detail: (
                <time dateTime={acceptedAt}>{new Date(acceptedAt).toLocaleString(locale)}</time>
              ),
            }))}
          />
        </Section>
      </div>
    </>
  );
}
