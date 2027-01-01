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

/**
 * AI contract: read all authorized pages and keep only the asked fields. Texts are strings and
 * amounts keep their wire precision. Never turn denied or malformed data into an empty list.
 */
async function listRecords<T extends string, A extends string>(
  api: Pick<ApiClient, 'requestDocument'>,
  doctype: string,
  filters: Record<string, string>,
  texts: T[],
  amounts: A[],
  signal?: AbortSignal,
) {
  const rows: (Movement & Record<T, string> & Record<A, Amount>)[] = [];
  const fields = [...baseFields, ...texts, ...amounts];
  for (;;) {
    const page = await readPage(
      api,
      {
        doctype,
        filters: JSON.stringify(filters),
        fields: JSON.stringify(fields),
        order_by: 'posting_date desc, name asc',
        limit_start: String(rows.length),
      },
      signal,
    );
    for (const row of page) {
      const picked: Row = {};
      for (const field of fields) {
        const value = row[field];
        const amount = (amounts as string[]).includes(field);
        if (amount ? !isAmount(value) : typeof value !== 'string') throw invalidResponse();
        picked[field] = value;
      }
      rows.push(picked as (typeof rows)[number]);
    }
    if (page.length < pageSize) return rows;
  }
}

/** AI contract: one page of rows; each row is an object with a string name, else invalid. */
async function readPage(
  api: Pick<ApiClient, 'requestDocument'>,
  query: Record<string, string>,
  signal?: AbortSignal,
) {
  const response = await api.requestDocument({
    method: 'GET',
    path: '/api/method' + method,
    query: { ...query, limit_page_length: String(pageSize) },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw response.error;
  const page: unknown = isRow(response.body) && response.body['message'];
  if (!Array.isArray(page) || page.length > pageSize) throw invalidResponse();
  return page.map((row: unknown) => {
    if (!isRow(row) || typeof row['name'] !== 'string') throw invalidResponse();
    return row as Row & { name: string };
  });
}

function invalidResponse() {
  return new ApiError({ kind: 'invalid_response', status: 200 });
}

/** AI contract: first page of readable parties matching the title search; the server filters. */
export async function searchParties(
  api: Pick<ApiClient, 'requestDocument'>,
  type: 'Customer' | 'Supplier',
  search: string,
  signal?: AbortSignal,
) {
  return (await readPage(api, { doctype: type, search }, signal)).map((row) => row.name);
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
      // outstanding_amount is authoritative, independent of the payment list.
      ['currency'],
      ['grand_total', 'outstanding_amount'],
      signal,
    ),
    listRecords(
      api,
      'Payment Entry',
      { party_type: type, party },
      // paid_amount uses the source account currency.
      ['paid_from_account_currency'],
      ['paid_amount'],
      signal,
    ),
  ]);
  return { invoices, payments };
}
