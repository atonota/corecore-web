/**
 * Invoice list and upcoming invoice (CW-P34). Data comes from Press: `get_invoices` and
 * `upcoming_invoice`. The PDF link is the `download_invoice` endpoint.
 *
 * On a wide screen the invoices are a table. On a phone they are a list. A tap on a row opens the
 * invoice in the shared bottom sheet. Amounts without VAT and with VAT are shown separately.
 */
import { Alert } from 'antd';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { useFormat, useMessage, type MessageKey } from '@/app/locale';
import { BottomSheet, Button, Link } from '@/components/controls';

import { Section } from '../shared';
import type { Invoice, InvoiceStatus } from './invoices';
import type { InvoiceClient } from './model';

/** The inverse of the phone shell query (`src/shell/layout/useMedia.ts`). */
const WIDE_QUERY = '(min-width: 768px) and (min-height: 500px)';

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE_QUERY);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}

type Load<T> = { phase: 'loading' } | { phase: 'ready'; data: T } | { phase: 'failed' };

/** Loads once per attempt. A new attempt or leaving the page cancels the old request. */
function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, attempt: number): Load<T> {
  const [state, setState] = useState<{ attempt: number; load: Load<T> }>({
    attempt: -1,
    load: { phase: 'loading' },
  });
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ attempt, load: { phase: 'ready', data } }),
      () => !controller.signal.aborted && setState({ attempt, load: { phase: 'failed' } }),
    );
    return () => controller.abort();
  }, [load, attempt]);
  return state.attempt === attempt ? state.load : { phase: 'loading' };
}

const STATUS_KEYS: Record<InvoiceStatus, MessageKey> = {
  paid: 'billing.invoice.status.paid',
  unpaid: 'billing.invoice.status.unpaid',
  draft: 'billing.invoice.status.draft',
  refunded: 'billing.invoice.status.refunded',
  other: 'billing.invoice.status.other',
};

function useInvoiceText() {
  const m = useMessage();
  const format = useFormat();
  const money = (invoice: Invoice, value: number | null) =>
    value === null ? m('billing.invoice.unknown') : format.currency(value, invoice.currency);
  const date = (value: string | null) =>
    value === null ? m('billing.invoice.unknown') : format.date(value);
  return {
    m,
    status: (invoice: Invoice) => m(STATUS_KEYS[invoice.status]),
    date,
    money,
    period: (invoice: Invoice) =>
      invoice.periodStart && invoice.periodEnd
        ? m('billing.invoice.periodRange', {
            start: format.date(invoice.periodStart),
            end: format.date(invoice.periodEnd),
          })
        : m('billing.invoice.unknown'),
  };
}

/** The three amounts of an invoice. Each amount has its own label. */
function Amounts({ invoice }: { invoice: Invoice }) {
  const { m, money } = useInvoiceText();
  return (
    <>
      <div>
        <dt>{m('billing.invoice.net')}</dt>
        <dd>{money(invoice, invoice.net)}</dd>
      </div>
      <div>
        <dt>{m('billing.invoice.vat')}</dt>
        <dd>{money(invoice, invoice.vat)}</dd>
      </div>
      <div>
        <dt>{m('billing.invoice.gross')}</dt>
        <dd>{money(invoice, invoice.gross)}</dd>
      </div>
    </>
  );
}

function InvoiceDetails({ invoice, pdfUrl }: { invoice: Invoice; pdfUrl: string }) {
  const { m, status, date, period } = useInvoiceText();
  return (
    <div className="module-stack">
      <dl className="billing-details">
        <div>
          <dt>{m('billing.invoice.status')}</dt>
          <dd>{status(invoice)}</dd>
        </div>
        <div>
          <dt>{m('billing.invoice.dueDate')}</dt>
          <dd>{date(invoice.dueDate)}</dd>
        </div>
        <div>
          <dt>{m('billing.invoice.period')}</dt>
          <dd>{period(invoice)}</dd>
        </div>
        <Amounts invoice={invoice} />
      </dl>
      <p>
        <Link href={pdfUrl} target="_blank" rel="noopener noreferrer">
          {m('billing.invoice.pdf.action')}
        </Link>
      </p>
    </div>
  );
}

function InvoiceList({ invoices, open }: { invoices: Invoice[]; open: Opener }) {
  const { m, status, date, money } = useInvoiceText();
  return (
    <ul className="billing-invoice-list" aria-label={m('billing.invoices.title')}>
      {invoices.map((invoice) => (
        <li key={invoice.name}>
          <button
            type="button"
            className="billing-invoice-row"
            onClick={(event) => open(invoice, event.currentTarget)}
          >
            <span className="billing-invoice-name">{invoice.name}</span>
            <span className="billing-invoice-amount">
              {money(invoice, invoice.gross)}
              <span className="billing-invoice-amount-label">{m('billing.invoice.gross')}</span>
            </span>
            <span className="billing-muted">{date(invoice.dueDate)}</span>
            <span className="billing-muted">{status(invoice)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function InvoiceTable({
  invoices,
  open,
  pdfUrl,
}: {
  invoices: Invoice[];
  open: Opener;
  pdfUrl: (name: string) => string;
}) {
  const { m, status, date, money } = useInvoiceText();
  return (
    <div
      className="billing-table-scroll"
      data-scroll-x
      tabIndex={0}
      role="region"
      aria-label={m('billing.invoices.scroll')}
    >
      <table className="billing-table">
        <caption className="atonota-visually-hidden">{m('billing.invoices.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{m('billing.invoice.number')}</th>
            <th scope="col">{m('billing.invoice.dueDate')}</th>
            <th scope="col">{m('billing.invoice.status')}</th>
            <th scope="col" className="billing-number">
              {m('billing.invoice.net')}
            </th>
            <th scope="col" className="billing-number">
              {m('billing.invoice.gross')}
            </th>
            <th scope="col">
              <span className="atonota-visually-hidden">{m('billing.invoice.open.action')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr key={invoice.name}>
              <th scope="row">{invoice.name}</th>
              <td>{date(invoice.dueDate)}</td>
              <td>{status(invoice)}</td>
              <td className="billing-number">{money(invoice, invoice.net)}</td>
              <td className="billing-number">{money(invoice, invoice.gross)}</td>
              <td>
                <div className="billing-table-actions">
                  <Button
                    size="small"
                    aria-label={`${m('billing.invoice.open.action')}: ${invoice.name}`}
                    onClick={(event) => open(invoice, event.currentTarget)}
                  >
                    {m('billing.invoice.open.action')}
                  </Button>
                  <Link href={pdfUrl(invoice.name)} target="_blank" rel="noopener noreferrer">
                    {m('billing.invoice.pdf.action')}
                  </Link>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Opener = (invoice: Invoice, trigger: HTMLElement) => void;

function Upcoming({ client }: { client: InvoiceClient }) {
  const { m, date } = useInvoiceText();
  const [attempt, setAttempt] = useState(0);
  const state = useLoad(
    useCallback((signal: AbortSignal) => client.upcomingInvoice({ signal }), [client]),
    attempt,
  );
  return (
    <Section title={m('billing.upcoming.title')}>
      {state.phase === 'loading' && <p role="status">{m('billing.upcoming.loading')}</p>}
      {state.phase === 'failed' && (
        <Failed text={m('billing.upcoming.failed')} retry={() => setAttempt((n) => n + 1)} />
      )}
      {state.phase === 'ready' && state.data === null && <p>{m('billing.upcoming.none')}</p>}
      {state.phase === 'ready' && state.data && (
        <dl className="billing-details">
          <div>
            <dt>{m('billing.invoice.number')}</dt>
            <dd>{state.data.name}</dd>
          </div>
          <div>
            <dt>{m('billing.invoice.dueDate')}</dt>
            <dd>{date(state.data.dueDate)}</dd>
          </div>
          <Amounts invoice={state.data} />
        </dl>
      )}
    </Section>
  );
}

function Failed({ text, retry }: { text: string; retry: () => void }) {
  const m = useMessage();
  return (
    <div className="module-stack">
      <Alert role="alert" type="error" message={text} />
      <div className="module-actions">
        <Button onClick={retry}>{m('billing.invoices.retry.action')}</Button>
      </div>
    </div>
  );
}

export function InvoicesSection({ client }: { client: InvoiceClient }) {
  const m = useMessage();
  const wide = useWide();
  const [attempt, setAttempt] = useState(0);
  const state = useLoad(
    useCallback((signal: AbortSignal) => client.listInvoices({ signal }), [client]),
    attempt,
  );
  const [shown, setShown] = useState<Invoice | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const open: Opener = (invoice, element) => {
    trigger.current = element;
    setShown(invoice);
  };
  return (
    <>
      <Upcoming client={client} />
      <Section title={m('billing.invoices.title')}>
        {state.phase === 'loading' && <p role="status">{m('billing.invoices.loading')}</p>}
        {state.phase === 'failed' && (
          <Failed text={m('billing.invoices.failed')} retry={() => setAttempt((n) => n + 1)} />
        )}
        {state.phase === 'ready' && state.data.length === 0 && <p>{m('billing.invoices.empty')}</p>}
        {state.phase === 'ready' &&
          state.data.length > 0 &&
          (wide ? (
            <InvoiceTable invoices={state.data} open={open} pdfUrl={client.invoicePdfUrl} />
          ) : (
            <InvoiceList invoices={state.data} open={open} />
          ))}
      </Section>
      <BottomSheet
        open={shown !== null}
        title={shown ? m('billing.invoice.sheetTitle', { name: shown.name }) : ''}
        onClose={() => setShown(null)}
        returnFocus={trigger}
      >
        {shown && <InvoiceDetails invoice={shown} pdfUrl={client.invoicePdfUrl(shown.name)} />}
      </BottomSheet>
    </>
  );
}
