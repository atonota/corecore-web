import { Alert, Button, Checkbox, ConfigProvider, Tabs, theme } from 'antd';
import { Link } from 'react-router-dom';
import { Checkbox as ChoiceCheckbox, Select, Tag } from '@/components/controls';
import { useFormat } from '@/app/locale';
import { collectionVariables } from '@/views/collection/collection-tokens';
import '@/views/collection/collection.css';
import './leave.css';
import { useCallback, useId, useState } from 'react';
import { leaveCommand, object, parseLeave, parseLeaveList, text, type Leave } from '../contracts';
import { useMutation, useRead } from '../data';
import { useFeatureReadOnly } from '../feature-flag';
import { useCopy } from '../messages';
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
  const copy = useCopy();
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
    <section className="module-stack module-review" aria-label={copy.inspect}>
      <Button onClick={close}>{copy.close}</Button>
      <ResourceView state={read.state} retry={read.refresh}>
        {(leave) => (
          <LeaveDecision key={`${leave.name}:${leave.modified}`} leave={leave} changed={changed} />
        )}
      </ResourceView>
    </section>
  );
}
function LeaveDecision({ leave, changed }: { leave: Leave; changed: () => void }) {
  const readOnly = useFeatureReadOnly();
  const env = useModule();
  const copy = useCopy();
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
        <dt>{copy.employee}</dt>
        <dd>{leave.employee_name ?? copy.notProvided}</dd>
        <dt>{copy.leaveType}</dt>
        <dd>{leave.leave_type ?? copy.notProvided}</dd>
        <dt>{copy.from}</dt>
        <dd>
          <DateValue value={leave.from_date} />
        </dd>
        <dt>{copy.to}</dt>
        <dd>
          <DateValue value={leave.to_date} />
        </dd>
        <dt>{copy.days}</dt>
        <dd>{leave.total_leave_days ?? copy.notProvided}</dd>
      </dl>
      {!canAct && needsVersion && <Alert type="warning" message={copy.versionMissing} />}
      {/* A read-only application offers no approval or cancellation. The server refuses them too. */}
      {canAct && !readOnly && (
        <>
          <Checkbox
            checked={consent}
            disabled={action.state.status !== 'idle'}
            onChange={(event) => setConsent(event.target.checked)}
          >
            {kind === 'approve' ? copy.leaveConsent : copy.leaveCancelConsent}
          </Checkbox>
          <Button
            type="primary"
            danger={kind === 'cancel'}
            disabled={!consent || !method || action.state.status !== 'idle'}
            onClick={() => void submit()}
          >
            {kind === 'approve' ? copy.leaveApprove : copy.leaveCancel}
          </Button>
        </>
      )}
      {action.state.status === 'pending' && <p role="status">{copy.loading}</p>}
      {action.state.status === 'success' && <p role="status">{copy.leaveSuccess}</p>}
      {action.state.status === 'error' && (
        <Alert role="alert" type="error" message={copy[action.state.error]} />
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
  const copy = useCopy();
  const { token } = theme.useToken();
  const [selected, setSelected] = useState<string[]>([]);
  const format = useFormat();
  const columns = [
    copy.leavePerson,
    copy.leaveColumnType,
    copy.leaveStartColumn,
    copy.leaveEndColumn,
    copy.leaveDaysColumn,
    copy.leaveStatusColumn,
    copy.leaveDescription,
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
        aria-label={copy.leaveScroll}
      >
        <table className="collection-table">
          <caption className="collection-sr-only">{copy.hr}</caption>
          <thead>
            <tr>
              <th className="collection-selection" scope="col">
                <ChoiceCheckbox
                  className="collection-checkbox collection-hit"
                  aria-label={copy.leaveSelectAll}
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
                <td colSpan={columns.length + 1}>{copy.empty}</td>
              </tr>
            )}
            {records.map((leave) => (
              <tr key={leave.name} data-selected={selectedRows.includes(leave.name)}>
                <td className="collection-selection">
                  <ChoiceCheckbox
                    className="collection-checkbox collection-hit"
                    aria-label={copy.leaveSelectRow.replace('{name}', () => leave.name)}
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
                    <strong>{leave.employee_name ?? copy.notProvided}</strong>
                    <span>{leave.name}</span>
                    <Button onClick={() => inspect(leave.name)}>{copy.inspect}</Button>
                  </div>
                </td>
                <td>{leave.leave_type ?? copy.notProvided}</td>
                <td>
                  <DateValue value={leave.from_date} />
                </td>
                <td>
                  <DateValue value={leave.to_date} />
                </td>
                <td className="collection-number">
                  {leave.total_leave_days == null
                    ? copy.notProvided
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
                      {leave.status === 'Open' ? copy.leaveWaiting : copy[leave.status]}
                    </Tag>
                  ) : (
                    copy.notProvided
                  )}
                </td>
                <td>{leave.description || copy.notProvided}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function LeavePage() {
  const readOnly = useFeatureReadOnly();
  const env = useModule();
  const copy = useCopy();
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
        <div role="group" aria-label={copy.leaveFilters} className="module-actions">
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
              {option === 'Open' ? copy.leaveWaiting : copy[option]}
            </Button>
          ))}
        </div>
        <Select<Sort>
          aria-label={copy.leaveSort}
          value={sort}
          options={[
            { value: 'modified desc, name asc', label: `${copy.leaveSort}: ${copy.leaveNewest}` },
            { value: 'name asc', label: `${copy.leaveSort}: ${copy.leaveNameSort}` },
          ]}
          onChange={(value) => {
            setSort(value);
            resetPage();
          }}
        />
        <Button onClick={read.refresh}>{copy.refresh}</Button>
      </div>
      <ResourceView state={read.state} retry={read.refresh}>
        {({ records, hasNext }) => (
          <>
            <LeaveTable key={query} records={records} inspect={setInspected} />
            <Pager
              label={copy.hr}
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
  const labels = { pending: copy.leavePending, month: copy.leaveMonth, all: copy.leaveAll };
  return (
    <ModuleFrame
      title={copy.hr}
      showContext={false}
      headerAction={
        // A read-only application takes no new request. The gate shows the upgrade call instead.
        readOnly ? undefined : (
          <Link className="ant-btn leave-new" data-hit-target to={LEAVE_PATHS.create}>
            {copy.leaveNew}
          </Link>
        )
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
