import { ApiError, type ApiClient } from '@/api';
import type { paths } from '@/api/generated/platform_core-collection';

const method = '/platform_core.api.collection.list_records' satisfies keyof paths;
const pageSize = 20;
const baseFields = ['name', 'posting_date'];

/** AI contract: dates and identifiers are source values. Amounts retain their wire precision. */
type Row = Record<string, unknown>;
interface Movement {
  name: string;
  posting_date: string;
}
type Amount = number | string;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAmount(value: unknown): value is Amount {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
}

/** AI contract: read all authorized pages. Never turn denied or malformed data into an empty list. */
async function listRecords<T>(
  api: Pick<ApiClient, 'requestDocument'>,
  doctype: string,
  filters: Record<string, string>,
  fields: string[],
  parse: (row: Row & Movement) => T,
  signal?: AbortSignal,
) {
  const rows: T[] = [];
  for (;;) {
    const response = await api.requestDocument({
      method: 'GET',
      path: '/api/method' + method,
      query: {
        doctype,
        filters: JSON.stringify(filters),
        fields: JSON.stringify([...baseFields, ...fields]),
        order_by: 'posting_date desc, name asc',
        limit_start: String(rows.length),
        limit_page_length: String(pageSize),
      },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw response.error;
    const page = isRow(response.body) && response.body['message'];
    if (!Array.isArray(page) || page.length > pageSize) throw invalidResponse();
    for (const row of page as unknown[]) {
      if (
        !isRow(row) ||
        typeof row['name'] !== 'string' ||
        typeof row['posting_date'] !== 'string'
      ) {
        throw invalidResponse();
      }
      rows.push(parse({ ...row, name: row['name'], posting_date: row['posting_date'] }));
    }
    if (page.length < pageSize) return rows;
  }
}

function invalidResponse() {
  return new ApiError({ kind: 'invalid_response', status: 200 });
}

/** AI contract: outstanding_amount is authoritative, independent of the payment list. */
function invoice({
  name,
  posting_date,
  currency,
  grand_total,
  outstanding_amount,
}: Row & Movement) {
  if (typeof currency !== 'string' || !isAmount(grand_total) || !isAmount(outstanding_amount)) {
    throw invalidResponse();
  }
  return { name, posting_date, currency, grand_total, outstanding_amount };
}

/** AI contract: paid_amount uses the source account currency. */
function payment({ name, posting_date, paid_amount, paid_from_account_currency }: Row & Movement) {
  if (!isAmount(paid_amount) || typeof paid_from_account_currency !== 'string')
    throw invalidResponse();
  return { name, posting_date, paid_amount, paid_from_account_currency };
}

/** AI contract: first page of readable parties matching the title search; the server filters. */
export async function searchParties(
  api: Pick<ApiClient, 'requestDocument'>,
  type: 'Customer' | 'Supplier',
  search: string,
  signal?: AbortSignal,
) {
  const response = await api.requestDocument({
    method: 'GET',
    path: '/api/method' + method,
    query: { doctype: type, search, limit_page_length: String(pageSize) },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw response.error;
  const page = isRow(response.body) && response.body['message'];
  if (!Array.isArray(page)) throw invalidResponse();
  return page.map((row: unknown) => {
    if (!isRow(row) || typeof row['name'] !== 'string') throw invalidResponse();
    return row['name'];
  });
}

/** AI contract: read one selected party under the caller's tenant session and field permissions. */
export async function readPartyAccount(
  api: Pick<ApiClient, 'requestDocument'>,
  type: 'Customer' | 'Supplier',
  party: string,
  signal?: AbortSignal,
) {
  if (!party.trim()) throw new ApiError({ kind: 'invalid_request', status: 0 });
  const customer = type === 'Customer';
  const [invoices, payments] = await Promise.all([
    listRecords(
      api,
      customer ? 'Sales Invoice' : 'Purchase Invoice',
      { [customer ? 'customer' : 'supplier']: party },
      ['currency', 'grand_total', 'outstanding_amount'],
      invoice,
      signal,
    ),
    listRecords(
      api,
      'Payment Entry',
      { party_type: type, party },
      ['paid_amount', 'paid_from_account_currency'],
      payment,
      signal,
    ),
  ]);
  return { invoices, payments };
}
