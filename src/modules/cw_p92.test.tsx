// CW-P92: the user's Insights dashboards are listed and opened inside the panel.
// The fake server answers as Insights v3.52.2 `insights.api.view` does.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ComponentType } from 'react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LanguageProvider } from '@/app/locale';
import { ApiError } from '../api';
import { moduleRegistrations } from './registry';
import { ModuleProvider } from './runtime';

afterEach(cleanup);

let Page: ComponentType;
// The page chunk loads once, before the tests. Under a full parallel run it takes seconds.
beforeAll(async () => {
  const registration = moduleRegistrations.find((item) => item.id === 'dashboards');
  expect(registration?.path).toBe('/dashboards');
  if (!registration) throw new Error('dashboards page is not registered');
  Page = (await registration.load()).default;
}, 30_000);

const EXECUTED_AT = '2027-01-01 09:30:00.123456';
const chart = { name: 'c1', title: 'Sales by region', chart_type: 'Bar', config: {} };

function insights(data: Record<string, unknown>) {
  const calls: string[] = [];
  const records = {
    requestDocument: async (request: {
      path: string;
      query?: Record<string, string>;
      body?: unknown;
    }) => {
      const method = request.path.split('.').pop() ?? '';
      calls.push(method);
      if (method === 'get_dashboards') return ok(data.list);
      if (method === 'get_dashboard') return ok(data[request.query?.dashboard ?? '']);
      const answer = data.chartData;
      if (answer instanceof ApiError) return { ok: false as const, error: answer, body: null };
      return ok(answer);
    },
  };
  return { records, calls };
}

const ok = (message: unknown) => ({
  ok: true as const,
  status: 200,
  etag: undefined,
  body: { message },
});

async function openPage(data: Record<string, unknown>) {
  const fake = insights(data);
  render(
    <LanguageProvider initialLanguage="en">
      <MemoryRouter initialEntries={['/dashboards']}>
        <ModuleProvider
          value={{
            tenant: 'https://site.example.test',
            user: 'example-user',
            mode: 'example',
            client: { records: fake.records as never },
          }}
        >
          <Page />
        </ModuleProvider>
      </MemoryRouter>
    </LanguageProvider>,
  );
  return fake;
}

const sales = {
  name: 'sales',
  title: 'Sales',
  can_write: true,
  workbook: 'wb1',
  items: [{ type: 'chart', chart: 'c1' }],
  charts: [chart],
};
const list = [{ name: 'sales', title: 'Sales', modified: '2026-12-30 10:00:00' }];

it('CW-P92-A opens a dashboard with its charts and the time the data was calculated', async () => {
  await openPage({
    list,
    sales,
    chartData: {
      columns: [
        { name: 'region', type: 'String' },
        { name: 'total', type: 'Decimal' },
      ],
      rows: [
        { region: 'North', total: 120 },
        { region: 'South', total: 80 },
      ],
      executed_at: EXECUTED_AT,
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Open Sales' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Sales' })).toBeVisible();
  expect(await screen.findByRole('img', { name: /Sales by region/ })).toBeVisible();
  const calculated = await screen.findByText(/^Calculated on .*2027/);
  expect(calculated.tagName).toBe('TIME');
  expect(calculated).toHaveAttribute('datetime', EXECUTED_AT);
  const edit = screen.getByRole('link', { name: 'Edit in Insights' });
  expect(edit).toHaveAttribute(
    'href',
    'https://site.example.test/insights/workbook/wb1/dashboard/sales',
  );
});

it('CW-P92-B says the data cannot be read and never shows zero', async () => {
  await openPage({
    list,
    sales: { ...sales, can_write: false, workbook: null },
    chartData: {
      columns: [],
      rows: [],
      executed_at: EXECUTED_AT,
      not_permitted: { doctypes: ['Sales Invoice'] },
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Open Sales' }));
  expect(await screen.findByText('You cannot read the data of this chart.')).toBeVisible();
  expect(screen.queryByText('0')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Edit in Insights' })).toBeNull();
});

it('CW-P92-B says a failed read failed and offers a retry', async () => {
  const fake = await openPage({
    list,
    sales,
    chartData: new ApiError({ kind: 'unavailable', status: 503 }),
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Open Sales' }));
  expect(await screen.findByText('The data of this chart could not be read.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('The data of this chart could not be read.');
  expect(fake.calls.filter((call) => call === 'get_chart_data')).toHaveLength(2);
});

it('CW-P92-C gives every chart a data table for screen readers', async () => {
  await openPage({
    list,
    sales,
    chartData: {
      columns: [
        { name: 'region', type: 'String' },
        { name: 'total', type: 'Integer' },
      ],
      rows: [{ region: 'North', total: 120 }],
      executed_at: EXECUTED_AT,
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Open Sales' }));
  const table = await screen.findByRole('table');
  expect(within(table).getByRole('columnheader', { name: 'region' })).toBeVisible();
  expect(within(table).getByRole('cell', { name: 'North' })).toBeVisible();
  expect(within(table).getByRole('cell', { name: '120' })).toBeVisible();
});

it('says when the user has no dashboards', async () => {
  await openPage({ list: [] });
  expect(await screen.findByText('You have no dashboards yet.')).toBeVisible();
});

it('says when a dashboard has no charts', async () => {
  await openPage({ list, sales: { ...sales, items: [], charts: [] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Open Sales' }));
  expect(await screen.findByText('This dashboard has no charts.')).toBeVisible();
});
