// Insights dashboards in the panel (CW-P92). Insights v3.52.2 is installed as its own app (CC-P434).
// The panel calls only its read endpoints in `insights.api.view`, with the same browser session.
// The server decides which dashboards and rows the user may read. The panel adds no rule of its own.
import type { ApiClient } from '../../api';
import { ApiError } from '../../api';

const VIEW = '/api/method/insights.api.view.';

export interface DashboardSummary {
  name: string;
  title: string;
}
export interface DashboardChart {
  name: string;
  title: string;
}
export interface OpenedDashboard {
  name: string;
  title: string;
  charts: DashboardChart[];
  /** Set only when the user may edit the dashboard in Insights. */
  workbook: string | null;
}
export interface ChartColumn {
  name: string;
  type: string;
}
export type ChartData =
  | { kind: 'rows'; columns: ChartColumn[]; rows: Record<string, unknown>[]; executedAt: string }
  /** Insights refused the rows (`not_permitted`). The card says so and shows no value. */
  | { kind: 'notPermitted' };

type Records = Pick<ApiClient, 'requestDocument'>;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

async function call(
  api: Records,
  method: string,
  signal: AbortSignal,
  request: { query?: Record<string, string>; body?: Record<string, unknown> },
): Promise<unknown> {
  const response = await api.requestDocument({
    method: request.body ? 'POST' : 'GET',
    path: VIEW + method,
    ...request,
    signal,
  });
  if (!response.ok) throw response.error;
  const message = isRecord(response.body) ? response.body.message : undefined;
  if (message === undefined)
    throw new ApiError({ kind: 'invalid_response', status: response.status });
  return message;
}

function named(value: unknown): DashboardSummary {
  if (!isRecord(value) || typeof value.name !== 'string')
    throw new ApiError({ kind: 'invalid_response', status: 200 });
  return { name: value.name, title: text(value.title) || value.name };
}

export async function listDashboards(api: Records, signal: AbortSignal) {
  const message = await call(api, 'get_dashboards', signal, { body: {} });
  if (!Array.isArray(message)) throw new ApiError({ kind: 'invalid_response', status: 200 });
  return message.map(named);
}

export async function openDashboard(
  api: Records,
  dashboard: string,
  signal: AbortSignal,
): Promise<OpenedDashboard> {
  const message = await call(api, 'get_dashboard', signal, { query: { dashboard } });
  const { name, title } = named(message);
  const source = message as Record<string, unknown>;
  const charts = Array.isArray(source.charts) ? source.charts.map(named) : [];
  // Only charts that the layout places on the dashboard are shown, in layout order.
  const placed = (Array.isArray(source.items) ? source.items : [])
    .map((item) => (isRecord(item) && item.type === 'chart' ? text(item.chart) : ''))
    .map((chart) => charts.find((c) => c.name === chart))
    .filter((chart): chart is DashboardChart => chart !== undefined);
  const workbook =
    source.can_write === true && text(source.workbook) ? text(source.workbook) : null;
  return { name, title, charts: placed, workbook };
}

export async function chartData(
  api: Records,
  dashboard: string,
  chart: string,
  signal: AbortSignal,
): Promise<ChartData> {
  const message = await call(api, 'get_chart_data', signal, { body: { chart, dashboard } });
  if (!isRecord(message)) throw new ApiError({ kind: 'invalid_response', status: 200 });
  if (message.not_permitted !== undefined) return { kind: 'notPermitted' };
  const { columns, rows, executed_at: executedAt } = message;
  if (!Array.isArray(columns) || !Array.isArray(rows) || typeof executedAt !== 'string')
    throw new ApiError({ kind: 'invalid_response', status: 200 });
  return {
    kind: 'rows',
    columns: columns.filter(isRecord).map((c) => ({ name: text(c.name), type: text(c.type) })),
    rows: rows.filter(isRecord),
    executedAt,
  };
}

/** The Insights editor of the dashboard, on the Frappe site of the same session. */
export function editorUrl(site: string, workbook: string, dashboard: string): string | null {
  try {
    const url = new URL(
      `/insights/workbook/${encodeURIComponent(workbook)}/dashboard/${encodeURIComponent(dashboard)}`,
      site,
    );
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
