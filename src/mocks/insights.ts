// Mock Insights v3.52.2 read endpoints (CW-P92). The real app is installed by CC-P434.
// Answers follow `insights.api.view`: `get_dashboards`, `get_dashboard` and `get_chart_data`.
// Three dashboards: one with data, one without charts and one whose rows the user may not read.
import { http, type JsonBodyType } from 'msw';

type Guard = (request: Request, options: { write: boolean }) => Response | undefined;
type Message = (body: JsonBodyType) => Response;

const VIEW = '*/api/method/insights.api.view.';
const EXECUTED_AT = '2027-01-01 09:30:00.123456';

const dashboards: Record<string, JsonBodyType> = {
  sales: {
    name: 'sales',
    title: 'Sales',
    can_write: true,
    workbook: 'sales-workbook',
    items: [{ type: 'chart', chart: 'sales-by-region' }],
    charts: [{ name: 'sales-by-region', title: 'Sales by region', chart_type: 'Bar', config: {} }],
  },
  empty: { name: 'empty', title: 'Empty board', can_write: false, items: [], charts: [] },
  restricted: {
    name: 'restricted',
    title: 'Payroll',
    can_write: false,
    items: [{ type: 'chart', chart: 'payroll-by-team' }],
    charts: [{ name: 'payroll-by-team', title: 'Payroll by team', chart_type: 'Bar', config: {} }],
  },
};

const chartData: Record<string, JsonBodyType> = {
  'sales-by-region': {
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
  'payroll-by-team': {
    columns: [],
    rows: [],
    executed_at: EXECUTED_AT,
    not_permitted: { doctypes: ['Salary Slip'] },
  },
};

export function insightsHandlers(guard: Guard, message: Message) {
  return [
    http.post(
      `${VIEW}get_dashboards`,
      ({ request }) =>
        guard(request, { write: true }) ??
        message(
          Object.values(dashboards).map((d) => ({
            name: (d as { name: string }).name,
            title: (d as { title: string }).title,
          })),
        ),
    ),
    http.get(`${VIEW}get_dashboard`, ({ request }) => {
      const name = new URL(request.url).searchParams.get('dashboard') ?? '';
      return guard(request, { write: false }) ?? message(dashboards[name] ?? null);
    }),
    http.post(`${VIEW}get_chart_data`, async ({ request }) => {
      const denied = guard(request, { write: true });
      if (denied) return denied;
      const body = (await request.json()) as { chart?: string };
      return message(chartData[body.chart ?? ''] ?? null);
    }),
  ];
}
