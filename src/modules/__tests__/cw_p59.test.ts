import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';
import { mockServer } from '@/mocks/node';

import { readPartyAccount } from '../party-account/client';

const site = 'https://tenant.example.test';
const endpoint = site + '/api/method/platform_core.api.collection.list_records';
const api = createApiClient({ config: readApiConfig({}, site), csrf: createCsrfStore() });
const party = 'A & B';
const common = { posting_date: '2026-12-01', name: 'INV-1' };
const invoice = { ...common, grand_total: 100, currency: 'TRY', outstanding_amount: 37.125 };
const payment = { ...common, name: 'PAY-1', paid_amount: 60, paid_from_account_currency: 'TRY' };

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => mockServer.resetHandlers());
afterAll(() => mockServer.close());

it.each([
  ['Customer', 'Sales Invoice', 'customer'],
  ['Supplier', 'Purchase Invoice', 'supplier'],
] as const)(
  'reads only the selected %s and preserves the partial invoice remainder',
  async (type, doctype, field) => {
    const filters = new Map<string, unknown>();
    mockServer.use(
      http.get(endpoint, ({ request }) => {
        const query = new URL(request.url).searchParams;
        const source = query.get('doctype') ?? '';
        filters.set(source, JSON.parse(query.get('filters') ?? 'null'));
        const fields: string[] = JSON.parse(query.get('fields') ?? '[]');
        const row = source === doctype ? invoice : payment;
        return HttpResponse.json({
          message: [
            Object.fromEntries(Object.entries(row).filter(([key]) => fields.includes(key))),
          ],
        });
      }),
    );

    const result = await readPartyAccount(api, type, party);
    expect(filters.get(doctype)).toEqual({ [field]: party });
    expect(filters.get('Payment Entry')).toEqual({ party_type: type, party });
    expect(result.invoices[0]?.outstanding_amount).toBe(invoice.outstanding_amount);
    expect(result).toEqual({ invoices: [invoice], payments: [payment] });
  },
);

it('returns two empty lists when the party has no movements', async () => {
  mockServer.use(http.get(endpoint, () => HttpResponse.json({ message: [] })));
  await expect(readPartyAccount(api, 'Supplier', party)).resolves.toEqual({
    invoices: [],
    payments: [],
  });
});

it('continues a full invoice page without repeating the payment page', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({ ...invoice, name: String(i) }));
  const offsets: number[] = [];
  mockServer.use(
    http.get(endpoint, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const start = Number(query.get('limit_start'));
      offsets.push(start);
      return HttpResponse.json({
        message: query.get('doctype') === 'Payment Entry' ? [] : rows.slice(start, start + 20),
      });
    }),
  );
  expect((await readPartyAccount(api, 'Customer', party)).invoices).toEqual(rows);
  expect(offsets.sort()).toEqual([0, 0, 20]);
});

it('propagates a tenant role denial instead of returning an incomplete account', async () => {
  mockServer.use(
    http.get(endpoint, ({ request }) =>
      new URL(request.url).searchParams.get('doctype') === 'Payment Entry'
        ? HttpResponse.json({ exc_type: 'PermissionError' }, { status: 403 })
        : HttpResponse.json({ message: [invoice] }),
    ),
  );
  await expect(readPartyAccount(api, 'Customer', party)).rejects.toMatchObject({ status: 403 });
});

it('keeps the same party identifier isolated across tenant sessions', async () => {
  const otherSite = 'https://other.example.test';
  const other = createApiClient({ config: readApiConfig({}, otherSite), csrf: createCsrfStore() });
  mockServer.use(
    http.get(endpoint, () => HttpResponse.json({ message: [] })),
    http.get(endpoint.replace(site, otherSite), ({ request }) =>
      HttpResponse.json({
        message:
          new URL(request.url).searchParams.get('doctype') === 'Sales Invoice'
            ? [{ ...invoice, outstanding_amount: '37.1250' }]
            : [],
      }),
    ),
  );
  expect((await readPartyAccount(other, 'Customer', party)).invoices[0]?.outstanding_amount).toBe(
    '37.1250',
  );
  expect((await readPartyAccount(api, 'Customer', party)).invoices).toEqual([]);
});

it('rejects a missing remainder instead of assuming zero', async () => {
  mockServer.use(
    http.get(endpoint, ({ request }) =>
      HttpResponse.json({
        message:
          new URL(request.url).searchParams.get('doctype') === 'Payment Entry'
            ? []
            : [{ ...invoice, outstanding_amount: null }],
      }),
    ),
  );
  await expect(readPartyAccount(api, 'Customer', party)).rejects.toMatchObject({
    kind: 'invalid_response',
  });
});
