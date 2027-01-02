// "Dashboards" page (CW-P92). Lists the user's Insights dashboards and opens one inside the panel.
// Editing stays in the Insights dashboard editor. The panel builds no second dashboard designer.
import { Alert, Button } from 'antd';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFormat, useMessage } from '@/app/locale';
import '@/genui/genui.css';
import { ChartView } from '@/genui/blocks/ChartView';
import { TableView } from '@/genui/blocks/TableView';
import type { ChartBlock, TableBlock } from '@/genui/types';
import { useGenuiVars } from '@/genui/useGenuiVars';

import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import {
  chartData,
  editorUrl,
  listDashboards,
  openDashboard,
  type ChartData,
  type DashboardChart,
} from './client';
import './dashboards.css';

const NUMERIC = new Set(['Integer', 'Decimal']);

/** The chart and its table from the same rows. Every chart has a table equivalent. */
function blocks(
  title: string,
  data: Extract<ChartData, { kind: 'rows' }>,
): { chart?: ChartBlock; table: TableBlock } {
  const label = data.columns.find((column) => !NUMERIC.has(column.type));
  const value = data.columns.find((column) => NUMERIC.has(column.type));
  const cell = (raw: unknown) => (typeof raw === 'number' ? raw : raw == null ? '' : String(raw));
  const table: TableBlock = {
    type: 'table',
    title,
    rowKey: label?.name ?? data.columns[0]?.name ?? '',
    columns: data.columns.map((column) => ({ key: column.name, title: column.name })),
    rows: data.rows.map((row) =>
      Object.fromEntries(data.columns.map((column) => [column.name, cell(row[column.name])])),
    ),
  };
  const bars =
    label && value
      ? data.rows.map((row) => ({ label: String(cell(row[label.name])), value: row[value.name] }))
      : [];
  const drawable = bars.length > 0 && bars.every((bar) => typeof bar.value === 'number');
  return drawable
    ? { chart: { type: 'chart', title, bars: bars as ChartBlock['bars'] }, table }
    : { table };
}

/** The registered GenUI chart and table views, with the GenUI variables they read. */
function ChartBlocks({
  title,
  data,
}: {
  title: string;
  data: Extract<ChartData, { kind: 'rows' }>;
}) {
  const vars = useGenuiVars();
  const { chart, table } = blocks(title, data);
  return (
    <div className="genui" style={vars}>
      {chart && <ChartView block={chart} />}
      <TableView block={table} />
    </div>
  );
}

function ChartCard({ dashboard, chart }: { dashboard: string; chart: DashboardChart }) {
  const m = useMessage();
  const format = useFormat();
  const api = useModule()?.client?.records;
  const load = useMemo(
    () => (api ? (signal: AbortSignal) => chartData(api, dashboard, chart.name, signal) : null),
    [api, dashboard, chart.name],
  );
  const { state, refresh } = useRead(load, `insights-chart:${dashboard}:${chart.name}`);
  if (state.status === 'error') {
    // A failed read is never drawn as an empty or zero chart.
    return (
      <div className="module-stack dashboards-card">
        <h3>{chart.title}</h3>
        <Alert role="alert" type="error" message={m('modules.dashboards.chartFailed')} />
        <Button onClick={refresh}>{m('modules.common.retry')}</Button>
      </div>
    );
  }
  return (
    <div className="module-stack dashboards-card">
      <ResourceView state={state} retry={refresh}>
        {(data) =>
          data.kind === 'notPermitted' ? (
            <>
              <h3>{chart.title}</h3>
              <Alert role="alert" type="warning" message={m('modules.dashboards.notPermitted')} />
            </>
          ) : (
            <>
              <ChartBlocks title={chart.title} data={data} />
              <p className="dashboards-muted">
                <time dateTime={data.executedAt}>
                  {m('modules.dashboards.calculated', {
                    time: format.documentDateTime(data.executedAt),
                  })}
                </time>
              </p>
            </>
          )
        }
      </ResourceView>
    </div>
  );
}

function OpenDashboard({ name }: { name: string }) {
  const m = useMessage();
  const env = useModule();
  const api = env?.client?.records;
  const load = useMemo(
    () => (api ? (signal: AbortSignal) => openDashboard(api, name, signal) : null),
    [api, name],
  );
  const { state, refresh } = useRead(load, `insights-dashboard:${name}`);
  return (
    <ResourceView state={state} retry={refresh}>
      {(dashboard) => {
        const edit =
          dashboard.workbook && env
            ? editorUrl(env.tenant, dashboard.workbook, dashboard.name)
            : null;
        return (
          <Section title={dashboard.title}>
            {edit && <a href={edit}>{m('modules.dashboards.edit')}</a>}
            {dashboard.charts.length === 0 ? (
              <p>{m('modules.dashboards.noCharts')}</p>
            ) : (
              dashboard.charts.map((chart) => (
                <ChartCard key={chart.name} dashboard={dashboard.name} chart={chart} />
              ))
            )}
          </Section>
        );
      }}
    </ResourceView>
  );
}

export default function DashboardsPage() {
  const m = useMessage();
  const api = useModule()?.client?.records;
  const [params, setParams] = useSearchParams();
  const selected = params.get('dashboard');
  const load = useMemo(
    () => (api ? (signal: AbortSignal) => listDashboards(api, signal) : null),
    [api],
  );
  const { state, refresh } = useRead(load, 'insights-dashboards');
  return (
    <ModuleFrame title={m('modules.dashboards.title')} showContext={false}>
      <ResourceView state={state} retry={refresh}>
        {(dashboards) =>
          dashboards.length === 0 ? (
            <p>{m('modules.dashboards.none')}</p>
          ) : (
            <ul className="dashboards-list" aria-label={m('modules.dashboards.list')}>
              {dashboards.map((dashboard) => (
                <li key={dashboard.name}>
                  <Button
                    type={dashboard.name === selected ? 'primary' : 'default'}
                    aria-label={m('modules.dashboards.open', { title: dashboard.title })}
                    aria-current={dashboard.name === selected || undefined}
                    onClick={() => setParams({ dashboard: dashboard.name })}
                  >
                    {dashboard.title}
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </ResourceView>
      {selected && <OpenDashboard key={selected} name={selected} />}
    </ModuleFrame>
  );
}
