/**
 * Invoices from Press (CW-P34).
 *
 * The Press contract (`contracts/openapi/press_tr.openapi.yaml`) lists the paths but not the response
 * bodies. The fields below are the fields of Press's `Invoice` record:
 * - `total` is the amount without VAT.
 * - `gst` is the VAT amount.
 * The page shows the amount without VAT and the amount with VAT separately.
 * The parsers drop rows that have no name or no valid `total`. They never guess an amount.
 */

export type InvoiceStatus = 'paid' | 'unpaid' | 'draft' | 'refunded' | 'other';

export interface Invoice {
  name: string;
  status: InvoiceStatus;
  /** `YYYY-MM-DD` or `null`. */
  dueDate: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  /** ISO 4217 code. `null` if Press does not send a valid code. */
  currency: string | null;
  /** Amount without VAT. */
  net: number;
  /** VAT amount. `null` if Press does not send it. */
  vat: number | null;
  /** Amount with VAT. `null` if the VAT amount is not known. */
  gross: number | null;
}

const STATUS: Record<string, InvoiceStatus> = {
  Paid: 'paid',
  Unpaid: 'unpaid',
  Draft: 'draft',
  Refunded: 'refunded',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const day = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

/** Reads one Press `Invoice` row. Returns `null` for a row the screen cannot show safely. */
export function parseInvoice(row: unknown): Invoice | null {
  if (!isRecord(row)) return null;
  const name = typeof row['name'] === 'string' ? row['name'].trim() : '';
  const net = finite(row['total']);
  if (!name || net === null) return null;
  const vat = finite(row['gst']);
  const currency =
    typeof row['currency'] === 'string' && /^[A-Z]{3}$/.test(row['currency'])
      ? row['currency']
      : null;
  return {
    name,
    status: STATUS[String(row['status'])] ?? 'other',
    dueDate: day(row['due_date']),
    periodStart: day(row['period_start']),
    periodEnd: day(row['period_end']),
    currency,
    net,
    vat,
    // Rounded to cents, so 0.1 + 0.2 shows as 0.30.
    gross: vat === null ? null : Math.round((net + vat) * 100) / 100,
  };
}

/** Reads the `get_invoices` list. Unreadable rows are dropped. */
export function parseInvoices(body: unknown): Invoice[] {
  if (!Array.isArray(body)) throw new TypeError('get_invoices did not return a list.');
  return body.map(parseInvoice).filter((invoice): invoice is Invoice => invoice !== null);
}

/** Reads the `upcoming_invoice` response. `null` means there is no upcoming invoice. */
export function parseUpcoming(body: unknown): Invoice | null {
  if (!isRecord(body)) throw new TypeError('upcoming_invoice did not return an object.');
  const upcoming = body['upcoming_invoice'];
  return upcoming === null || upcoming === undefined ? null : parseInvoice(upcoming);
}

/** Reads the billing permission of the Press role. Only `true` opens the page. */
export function parseBillingAccess(body: unknown): boolean {
  return isRecord(body) && body['allow_billing'] === true;
}
