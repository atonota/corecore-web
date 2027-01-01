// CW-P59 part 2: the party account screen, tested from the registered page. Written before the code.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { createApiClient, createCsrfStore, readApiConfig } from '@/api';
import { LanguageProvider } from '@/app/locale';
import { mockServer } from '@/mocks/node';

import { moduleRegistrations } from '../registry';
import { ModuleProvider } from '../runtime';

const site = 'https://tenant.example.test';
const endpoint = site + '/api/method/platform_core.api.collection.list_records';
const wait = { timeout: 5000 };
const api = createApiClient({ config: readApiConfig({}, site), csrf: createCsrfStore() });
const invoice = {
  name: 'INV-1',
  posting_date: '2026-12-01',
  currency: 'TRY',
  grand_total: 100,
  outstanding_amount: '37.1250',
};
const payment = {
  name: 'PAY-1',
  posting_date: '2026-12-02',
  paid_amount: 60,
  paid_from_account_currency: 'TRY',
};

function serve(rows: Record<string, unknown[]>) {
  const searches: string[] = [];
  mockServer.use(
    http.get(endpoint, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const doctype = query.get('doctype') ?? '';
      if (doctype === 'Customer') searches.push(query.get('search') ?? '');
      return HttpResponse.json({ message: rows[doctype] ?? [] });
    }),
  );
  return searches;
}

async function openAccount(language: string) {
  const registration = moduleRegistrations.find((m) => m.id === 'party-account');
  expect(registration?.path).toBe('/party-account');
  const { default: Page } = await registration!.load();
  const view = render(
    <LanguageProvider initialLanguage={language}>
      <ModuleProvider
        value={{
          tenant: 'tenant.example.test',
          user: 'u@example.test',
          mode: 'example',
          client: { records: api },
        }}
      >
        <Page />
      </ModuleProvider>
    </LanguageProvider>,
  );
  const name = language === 'tr' ? 'Cari' : 'Party';
  const party = await screen.findByRole('combobox', { name }, wait);
  fireEvent.mouseDown(party);
  const options = await screen.findAllByText(
    'CUST-1',
    {
      selector: '.ant-select-item-option-content',
    },
    wait,
  );
  fireEvent.click(options.at(-1)!);
  expect(view.container.querySelector('select')).toBeNull();
  return view;
}

beforeAll(() => mockServer.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
});
afterAll(() => mockServer.close());

it(
  'CW-P59-A shows the server remainder of a partly paid invoice in the user language',
  { timeout: 20_000 },
  async () => {
    const searches = serve({
      Customer: [{ name: 'CUST-1' }],
      'Sales Invoice': [invoice],
      'Payment Entry': [payment],
    });
    await openAccount('tr');
    const invoices = await screen.findByRole('region', { name: 'Faturalar' }, wait);
    const remainder = await within(invoices).findByTestId('outstanding-INV-1', {}, wait);
    const money = (value: number) =>
      new Intl.NumberFormat('tr', {
        style: 'currency',
        currency: 'TRY',
        minimumFractionDigits: 2,
        maximumFractionDigits: 3,
      }).format(value);
    expect(remainder).toHaveTextContent(money(37.125));
    expect(within(invoices).getByText('1 Aralık 2026', { exact: false })).toBeVisible();
    const payments = screen.getByRole('region', { name: 'Ödemeler' });
    expect(within(payments).getByText(money(60))).toBeVisible();
    expect(screen.queryByText(money(40))).toBeNull();
    expect(searches).toContain('');
  },
);

it('CW-P59-B explains an account without movements', { timeout: 20_000 }, async () => {
  serve({ Customer: [{ name: 'CUST-1' }] });
  await openAccount('en');
  await waitFor(
    () => expect(screen.getByText('This party has no invoices or payments yet.')).toBeVisible(),
    wait,
  );
  expect(screen.queryByRole('region', { name: 'Invoices' })).toBeNull();
});
