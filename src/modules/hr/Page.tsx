import { Alert, Button, Checkbox, ConfigProvider, Tabs, theme } from 'antd';
import { Link } from 'react-router-dom';
import { Checkbox as ChoiceCheckbox, Select, Tag } from '@/components/controls';
import { useFormat, useMessage, type MessageKey } from '@/app/locale';
import { collectionVariables } from '@/views/collection/collection-tokens';
import '@/views/collection/collection.css';
import './leave.css';
import { useCallback, useId, useState } from 'react';
import { leaveCommand, object, parseLeave, parseLeaveList, text, type Leave } from '../contracts';
import { useMutation, useRead } from '../data';
import { useModule } from '../context';
import { LEAVE_PATHS } from '../registry';
import { DateValue, ModuleFrame, Pager, ResourceView } from '../shared';
function LeaveReview({
  name,
  changed,
  close,
}: {
  name: string;
  changed: () => void;
  close: () => void;
}) {
  const env = useModule();
  const m = useMessage();
  const get = env?.client?.getLeaveApplication;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const leave = parseLeave(await get?.(name, { signal }));
      if (leave.name !== name) throw new Error('invalid_response');
      return leave;
    },
    [get, name],
  );
  const read = useRead(get ? load : null, name);
  return (
    <section className="module-stack module-review" aria-label={m('modules.common.inspect')}>
      <Button onClick={close}>{m('modules.common.close')}</Button>
      <ResourceView state={read.state} retry={read.refresh}>
        {(leave) => (
          <LeaveDecision key={`${leave.name}:${leave.modified}`} leave={leave} changed={changed} />
        )}
      </ResourceView>
    </section>
  );
}
function LeaveDecision({ leave, changed }: { leave: Leave; changed: () => void }) {
  const env = useModule();
  const m = useMessage();
  const action = useMutation();
  const [consent, setConsent] = useState(false);
  const kind = leave.docstatus === 1 ? 'cancel' : 'approve';
  const method =
    kind === 'approve' ? env?.client?.approveLeaveApplication : env?.client?.cancelLeaveApplication;
  let command: ReturnType<typeof leaveCommand> | undefined;
  try {
    command = leaveCommand(leave, kind);
  } catch {
    command = undefined;
  }
  const canAct = command !== undefined;
  const needsVersion = kind === 'cancel' || (leave.status === 'Open' && leave.docstatus === 0);
  async function submit() {
    if (!method || !consent || !command) return;
    const request = command;
    const result = await action.run(async (signal) => {
      const data = object(await method(request, { signal }));
      if (text(data['name']) !== leave.name) throw new Error('invalid_response');
      return data;
    });
    if (result) changed();
  }
  return (
    <div className="module-stack">
      <h2 className="module-identifier">{leave.name}</h2>
      <dl>
        <dt>{m('modules.common.employee')}</dt>
        <dd>{leave.employee_name ?? m('modules.common.notProvided')}</dd>
        <dt>{m('modules.leave.type')}</dt>
        <dd>{leave.leave_type ?? m('modules.common.notProvided')}</dd>
        <dt>{m('modules.common.from')}</dt>
        <dd>
          <DateValue value={leave.from_date} />
        </dd>
        <dt>{m('modules.common.to')}</dt>
        <dd>
          <DateValue value={leave.to_date} />
        </dd>
        <dt>{m('modules.common.days')}</dt>
        <dd>{leave.total_leave_days ?? m('modules.common.notProvided')}</dd>
      </dl>
      {!canAct && needsVersion && (
        <Alert type="warning" message={m('modules.common.versionMissing')} />
      )}
      {canAct && (
        <>
          <Checkbox
            checked={consent}
            disabled={action.state.status !== 'idle'}
            onChange={(event) => setConsent(event.target.checked)}
          >
            {kind === 'approve' ? m('modules.leave.consent') : m('modules.leave.cancelConsent')}
          </Checkbox>
          <Button
            type="primary"
            danger={kind === 'cancel'}
            disabled={!consent || !method || action.state.status !== 'idle'}
            onClick={() => void submit()}
          >
            {kind === 'approve' ? m('modules.leave.approve') : m('modules.leave.cancel')}
          </Button>
        </>
      )}
      {action.state.status === 'pending' && <p role="status">{m('modules.common.loading')}</p>}
      {action.state.status === 'success' && <p role="status">{m('modules.leave.success')}</p>}
      {action.state.status === 'error' && (
        <Alert role="alert" type="error" message={m(`modules.common.${action.state.error}`)} />
      )}
    </div>
  );
}

const PAGE_SIZE = 20;
const views = ['pending', 'month', 'all'] as const;
type View = (typeof views)[number];
type Status = NonNullable<Leave['status']>;
type Sort = 'modified desc, name asc' | 'name asc';
const statuses: Status[] = ['Open', 'Approved', 'Rejected', 'Cancelled'];
/** The leave status and its message. The list shows "Pending" for an open request. */
const LEAVE_STATUS: Record<Status, MessageKey> = {
  Open: 'modules.leave.status.open',
  Approved: 'modules.leave.status.approved',
  Rejected: 'modules.leave.status.rejected',
  Cancelled: 'modules.leave.status.cancelled',
};

function monthBounds(intl: string, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat(intl, {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const index = Number(parts.find((part) => part.type === 'month')?.value) - 1;
  const month = (year: number, index: number) => `${year}-${String(index + 1).padStart(2, '0')}-01`;
  return [month(year, index), month(year + Number(index === 11), (index + 1) % 12)] as const;
}

function LeaveTable({ records, inspect }: { records: Leave[]; inspect: (name: string) => void }) {
  const m = useMessage();
  const { token } = theme.useToken();
  const [selected, setSelected] = useState<string[]>([]);
  const format = useFormat();
  const columns = [
    m('modules.leave.person'),
    m('modules.leave.columnType'),
    m('modules.leave.startColumn'),
    m('modules.leave.endColumn'),
    m('modules.leave.daysColumn'),
    m('modules.leave.statusColumn'),
    m('modules.leave.description'),
  ];
  const selectedRows = selected.filter((name) => records.some((leave) => leave.name === name));
  const colors = {
    Open: { background: token.colorWarningBg },
    Approved: { background: token.colorSuccessBg },
    Rejected: { background: token.colorErrorBg },
    Cancelled: { background: token.colorFillTertiary },
  };
  return (
    <div className="collection leave-table" style={collectionVariables(token, 'light')}>
      <div
        className="collection-scroll"
        data-scroll-x
        tabIndex={0}
        role="region"
        aria-label={m('modules.leave.scroll')}
      >
        <table className="collection-table">
          <caption className="collection-sr-only">{m('modules.common.hr')}</caption>
          <thead>
            <tr>
              <th className="collection-selection" scope="col">
                <ChoiceCheckbox
                  className="collection-checkbox collection-hit"
                  aria-label={m('modules.leave.selectAll')}
                  disabled={records.length === 0}
                  checked={records.length > 0 && selectedRows.length === records.length}
                  indeterminate={selectedRows.length > 0 && selectedRows.length < records.length}
                  onChange={(event) =>
                    setSelected(event.target.checked ? records.map((leave) => leave.name) : [])
                  }
                />
              </th>
              {columns.map((column) => (
                <th scope="col" key={column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {records.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1}>{m('modules.common.empty')}</td>
              </tr>
            )}
            {records.map((leave) => (
              <tr key={leave.name} data-selected={selectedRows.includes(leave.name)}>
                <td className="collection-selection">
                  <ChoiceCheckbox
                    className="collection-checkbox collection-hit"
                    aria-label={m('modules.leave.selectRow', { name: leave.name })}
                    checked={selectedRows.includes(leave.name)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selectedRows, leave.name]
                          : selectedRows.filter((name) => name !== leave.name),
                      )
                    }
                  />
                </td>
                <td>
                  <div className="leave-person">
                    <strong>{leave.employee_name ?? m('modules.common.notProvided')}</strong>
                    <span>{leave.name}</span>
                    <Button onClick={() => inspect(leave.name)}>
                      {m('modules.common.inspect')}
                    </Button>
                  </div>
                </td>
                <td>{leave.leave_type ?? m('modules.common.notProvided')}</td>
                <td>
                  <DateValue value={leave.from_date} />
                </td>
                <td>
                  <DateValue value={leave.to_date} />
                </td>
                <td className="collection-number">
                  {leave.total_leave_days == null
                    ? m('modules.common.notProvided')
                    : format.number(leave.total_leave_days)}
                </td>
                <td>
                  {leave.status ? (
                    <Tag
                      bordered={false}
                      style={{
                        ...colors[leave.status],
                        fontSize: token.fontSize,
                        color: token.colorText,
                      }}
                    >
                      {leave.status === 'Open'
                        ? m('modules.leave.waiting')
                        : m(LEAVE_STATUS[leave.status])}
                    </Tag>
                  ) : (
                    m('modules.common.notProvided')
                  )}
                </td>
                <td>{leave.description || m('modules.common.notProvided')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function LeavePage() {
  const env = useModule();
  const m = useMessage();
  const tabsId = useId();
  const { intl, timeZone } = useFormat();
  const { token } = theme.useToken();
  const [view, setView] = useState<View>('pending');
  const [start, setStart] = useState(0);
  const [sort, setSort] = useState<Sort>('modified desc, name asc');
  const [status, setStatus] = useState<Status>();
  const [inspected, setInspected] = useState<string>();
  const list = env?.client?.listLeaveApplications;
  const activeStatus = view === 'pending' ? 'Open' : status;

  function resetPage() {
    setStart(0);
    setInspected(undefined);
  }

  const load = useCallback(
    async (signal: AbortSignal) => {
      const fetchPage = async (offset: number, length: number) =>
        parseLeaveList(
          await list?.(
            {
              limit_start: offset,
              limit_page_length: length,
              order_by: sort,
              ...(activeStatus ? { status: activeStatus } : {}),
            },
            { signal },
          ),
        );
      if (view !== 'month') {
        const records = await fetchPage(start, PAGE_SIZE);
        return { records, hasNext: records.length === PAGE_SIZE };
      }

      // The leave list API does not expose date filters. Scan only until this page is filled.
      const [first, next] = monthBounds(intl, timeZone);
      const matches: Leave[] = [];
      const batchSize = 100;
      for (let offset = 0; matches.length <= start + PAGE_SIZE; offset += batchSize) {
        signal.throwIfAborted();
        const batch = await fetchPage(offset, batchSize);
        matches.push(
          ...batch.filter(
            (leave) =>
              leave.from_date && leave.to_date && leave.from_date < next && leave.to_date >= first,
          ),
        );
        if (batch.length < batchSize) break;
      }
      return {
        records: matches.slice(start, start + PAGE_SIZE),
        hasNext: matches.length > start + PAGE_SIZE,
      };
    },
    [activeStatus, intl, list, sort, start, timeZone, view],
  );
  const query = `${view}:${activeStatus ?? ''}:${sort}:${start}`;
  const read = useRead(list ? load : null, query);
  const panel = (
    <div className="module-stack">
      <div className="module-actions leave-tools">
        <div role="group" aria-label={m('modules.leave.filters')} className="module-actions">
          {statuses.map((option) => (
            <Button
              key={option}
              aria-pressed={activeStatus === option}
              type={activeStatus === option ? 'primary' : 'default'}
              onClick={() => {
                if (view === 'pending') setView('all');
                setStatus(activeStatus === option ? undefined : option);
                resetPage();
              }}
            >
              {option === 'Open' ? m('modules.leave.waiting') : m(LEAVE_STATUS[option])}
            </Button>
          ))}
        </div>
        <Select<Sort>
          aria-label={m('modules.leave.sort')}
          value={sort}
          options={[
            { value: 'modified desc, name asc', label: m('modules.leave.sortNewest') },
            { value: 'name asc', label: m('modules.leave.sortByName') },
          ]}
          onChange={(value) => {
            setSort(value);
            resetPage();
          }}
        />
        <Button onClick={read.refresh}>{m('modules.common.refresh')}</Button>
      </div>
      <ResourceView state={read.state} retry={read.refresh}>
        {({ records, hasNext }) => (
          <>
            <LeaveTable key={query} records={records} inspect={setInspected} />
            <Pager
              label={m('modules.common.hr')}
              start={start}
              hasNext={hasNext}
              change={(value) => {
                setStart(value);
                setInspected(undefined);
              }}
            />
          </>
        )}
      </ResourceView>
    </div>
  );
  const labels = {
    pending: m('modules.leave.pending'),
    month: m('modules.leave.month'),
    all: m('modules.leave.all'),
  };
  return (
    <ModuleFrame
      title={m('modules.common.hr')}
      showContext={false}
      headerAction={
        <Link className="ant-btn leave-new" data-hit-target to={LEAVE_PATHS.create}>
          {m('modules.leave.new')}
        </Link>
      }
    >
      <ConfigProvider
        theme={{
          components: {
            Tabs: {
              itemSelectedColor: token.colorText,
              itemHoverColor: token.colorText,
              itemActiveColor: token.colorText,
            },
          },
        }}
      >
        <Tabs
          id={tabsId}
          className="leave-tabs"
          animated={false}
          size="small"
          activeKey={view}
          onChange={(key) => {
            if (!views.includes(key as View)) return;
            setView(key as View);
            setStatus(undefined);
            resetPage();
          }}
          items={views.map((key) => ({
            key,
            label: labels[key],
            children: key === view ? panel : null,
          }))}
        />
      </ConfigProvider>
      {inspected && (
        <LeaveReview
          key={inspected}
          name={inspected}
          changed={read.refresh}
          close={() => setInspected(undefined)}
        />
      )}
    </ModuleFrame>
  );
}
