import { Alert, type ButtonProps } from 'antd';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { ApiError } from '@/api';
import type { components } from '@/api/generated/platform_core-access';
import { useMessage } from '@/app/locale';
import { Button, PlainInput as Input, Select } from '@/components/controls';
import { ActionDialog } from '@/components/dialog';
import { object, text } from '../contracts';
import { useModule } from '../context';
import { failureKind, useRead, type FailureKind } from '../data';
import type { ModuleClient } from '../runtime';
import { DateValue, ResourceView, Section } from '../shared';
import './admin.css';

type Approval = Pick<
  components['schemas']['OperatorReportApproval'],
  'approval_id' | 'operator' | 'reason' | 'requested_at' | 'expires_at' | 'approved_by'
>;
type Records = NonNullable<ModuleClient['records']>;
type Action = 'allow' | 'revoke';
/**
 * After an unknown result the next list decides: `done`, `absent` (no new permission in the list)
 * or `present` (the permission to take back is still in the list). `soon`: no answer came, so the
 * server can still finish the request, and only a second read after a wait decides.
 */
type Result = FailureKind | 'done' | 'absent' | 'present' | 'soon';
interface Write {
  action: Action;
  reason: string;
  hours: number;
  /** Time of the request on this device, in Unix seconds. */
  since: number;
  /** The list before the request, if it was readable. */
  before: Approval[] | undefined;
  /** No answer came. The first list after the request does not decide. */
  late?: boolean;
  result?: Result;
}

/** Limits of the server (`identity/support_access.py`). */
const MAX_REASON = 2000;
const HOURS = [1, 2, 4, 8, 12, 24];
/** Wait before the next read: after a request without an answer, or when an ended approval stays. */
const NEXT_READ_MS = 30_000;
/**
 * Own time limit, a little above the limit of the request layer (30 s). WebKit can lose that one
 * (`AbortSignal.any` with `AbortSignal.timeout`), and then the form would stay locked.
 */
const LIMIT_MS = 35_000;
/** Allowed difference between the clocks of this device and the server, in seconds. */
const CLOCK_DIFFERENCE = 300;

async function call(
  records: Records,
  method: 'GET' | 'POST',
  name: string,
  rest: { body?: object; signal?: AbortSignal },
): Promise<unknown> {
  const response = await Promise.race([
    records.requestDocument({
      method,
      path: `/api/method/platform_core.api.support_consent.${name}`,
      ...rest,
    }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new ApiError({ kind: 'timeout', status: 0 })), LIMIT_MS),
    ),
  ]);
  if (!response.ok) throw response.error;
  return object(response.body)['message'];
}

function parseApprovals(value: unknown): Approval[] {
  if (!Array.isArray(value)) throw new Error('invalid_response');
  return value.map((item) => {
    const row = object(item);
    const start = row['requested_at'];
    const end = row['expires_at'];
    if (typeof start !== 'number' || typeof end !== 'number') throw new Error('invalid_response');
    return {
      approval_id: text(row['approval_id']),
      operator: text(row['operator']),
      reason: text(row['reason']),
      requested_at: start,
      expires_at: end,
      approved_by: text(row['approved_by']),
    };
  });
}

const plain = (reason: string) => reason.trim().replace(/\s+/g, ' ');

/**
 * Does the list show the result that the request wanted? A new ID proves a new permission without
 * the clock of this device. The clock is used only when the list before the request is unknown.
 */
function reached({ action, reason, hours, since, before }: Write, list: Approval[]) {
  if (action === 'revoke') return list.length === 0;
  return list.some(
    (item) =>
      plain(item.reason) === plain(reason) &&
      Math.abs(item.expires_at - item.requested_at - hours * 3600) < 60 &&
      (before
        ? !before.some((old) => old.approval_id === item.approval_id)
        : item.requested_at > since - CLOCK_DIFFERENCE),
  );
}

/** A button that can leave the page while it has the keyboard focus. `leave` moves the focus. */
function LeavingButton({ leave, ...props }: ButtonProps & { leave: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const element = button.current;
    return () => {
      if (document.activeElement === element) leave();
    };
  }, [leave]);
  return <Button ref={button} {...props} />;
}

/**
 * CC-P361: the company administrator lets the support person read the access report for some hours,
 * sees the open permission and takes it back. The server decides on every request. When it answers
 * 403 to the first list, the section is not shown. A later 403 is explained.
 */
export default function SupportReport() {
  const records = useModule()?.client?.records;
  return records ? <Permission records={records} /> : null;
}

function Permission({ records }: { records: Records }) {
  const m = useMessage();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [hours, setHours] = useState(1);
  // Why the old list stays during a read: the person came back, or the time ended. Not after a write.
  const [keep, setKeep] = useState<'' | 'back' | 'ended'>('');
  // The ref also stops a second press that comes before React draws the waiting button.
  const busy = useRef(false);
  const [write, setWrite] = useState<Write>();
  const [seen, setSeen] = useState(false);
  const toTitle = useCallback(() => heading.current?.focus(), []);
  const toReason = useCallback(() => document.getElementById(`${id}-reason`)?.focus(), [id]);
  const load = useCallback(
    async (signal: AbortSignal) =>
      parseApprovals(
        await call(records, 'GET', 'list_operator_audit_report_approvals', { signal }),
      ),
    [records],
  );
  const { state, refresh } = useRead(load, 'support-report', keep !== '');

  // At the end time the server is asked again. The clock of this device can be wrong.
  useEffect(() => {
    if (state.status !== 'ready' || state.data.length === 0) return;
    const left = Math.min(...state.data.map((item) => item.expires_at)) * 1000 - Date.now();
    const timer = setTimeout(
      () => {
        setKeep('ended');
        refresh();
      },
      left > 0 ? left : NEXT_READ_MS,
    );
    return () => clearTimeout(timer);
  }, [state, refresh]);

  // A readable list is read again when the person comes back to the tab. It stays until then.
  useEffect(() => {
    if (state.status !== 'ready') return;
    const back = () => {
      if (document.hidden || busy.current) return;
      setKeep((value) => value || 'back');
      refresh();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [state, refresh]);

  // The second read after a request without an answer. Its list decides.
  useEffect(() => {
    if (write?.result !== 'soon') return;
    const timer = setTimeout(() => {
      setKeep('');
      setWrite({ ...write, late: false, result: 'uncertain' });
      refresh();
    }, NEXT_READ_MS);
    return () => clearTimeout(timer);
  }, [write, refresh]);

  const list = state.status === 'ready' ? state.data : undefined;
  const refused = state.status === 'error' && state.error === 'forbidden';
  if (!seen && (list || state.status === 'error') && !refused) setSeen(true);
  const lost = refused && seen;
  if (lost && (asking || write)) {
    setAsking(false);
    setWrite(undefined);
  }

  // The form closes when the right is lost, and its opener is gone.
  useEffect(() => {
    const active = document.activeElement;
    if (lost && (!active || active === document.body || active.closest('[role="dialog"]')))
      toTitle();
  }, [lost, toTitle]);

  function finish(done: Write) {
    setWrite(done);
    if (done.action !== 'allow' || done.result !== 'done') return;
    // The person can already write the next reason when a late permission opens.
    if (plain(reason) !== plain(done.reason)) return;
    setHours(1);
    setAsking(false);
    setReason('');
  }

  // A write clears the list, so a list next to its open result was read after the request.
  if (list && write && ['uncertain', 'soon', 'absent', 'present'].includes(write.result ?? '')) {
    const failed = write.action === 'allow' ? 'absent' : 'present';
    const result = reached(write, list) ? 'done' : write.late ? 'soon' : failed;
    if (result !== write.result) finish({ ...write, result });
  }

  if (refused && !lost) return null;
  if (lost)
    return (
      <Section title={m('modules.supportReport.title')} headingRef={heading}>
        <Alert role="alert" type="warning" message={m('modules.supportReport.lost')} />
      </Section>
    );

  async function send(action: Action, body: { reason?: string; hours?: number }) {
    if (busy.current) return;
    busy.current = true;
    const started: Write = {
      action,
      reason: body.reason ?? '',
      hours: body.hours ?? 0,
      since: Date.now() / 1000,
      before: list,
    };
    setWrite(started);
    let result: Result = 'done';
    try {
      await call(records, 'POST', `${action}_operator_audit_report`, { body });
    } catch (error) {
      result = failureKind(error, true);
      started.late = error instanceof ApiError && ['timeout', 'network'].includes(error.kind);
    }
    busy.current = false;
    setKeep('');
    finish({ ...started, result });
    // A refused input changed nothing. After every other answer the list tells the truth.
    if (result !== 'requestRejected') refresh();
  }

  /** The form stays while the request waits. An open result is still news in the form and after it. */
  function showForm(show: boolean) {
    if (busy.current) return;
    setAsking(show);
    if (write?.result !== 'uncertain' && write?.result !== 'soon') setWrite(undefined);
  }

  const ready = reason.trim() !== '';
  const open = list !== undefined && list.length > 0;
  const empty = list?.length === 0;
  const give = m(`modules.supportReport.action.${open ? 'replace' : 'give'}`);
  const takeBack = m('modules.supportReport.action.revoke', { count: list?.length ?? 1 });

  const waiting = write?.result ? undefined : write?.action;
  const allowing = write?.action === 'allow';
  const unknown = write?.result === 'uncertain';
  const reading = state.status === 'loading';
  function problemText(result: Exclude<Result, 'done'>) {
    if (result === 'uncertain')
      return m(
        `modules.supportReport.error.${reading ? 'reading' : allowing ? 'unknown' : 'revokeUnknown'}`,
      );
    if (result === 'soon')
      return m(`modules.supportReport.error.${allowing ? 'soon' : 'revokeSoon'}`);
    if (result === 'absent') return m('modules.supportReport.error.absent');
    if (result === 'present') return m('modules.supportReport.error.present', { button: takeBack });
    if (allowing && result === 'requestRejected') return m('modules.supportReport.error.input');
    if (allowing && result === 'forbidden') return m('modules.supportReport.error.refused');
    return m(`modules.common.${result}`);
  }
  // "Still open" is true only next to a list that shows the permission.
  const problem = write?.result &&
    write.result !== 'done' &&
    (write.result !== 'present' || open) && (
      <Alert
        role="alert"
        type={unknown || write.result === 'soon' ? 'warning' : 'error'}
        message={problemText(write.result)}
      />
    );

  return (
    <Section title={m('modules.supportReport.title')} headingRef={heading}>
      {!asking && !(unknown && reading) && problem}
      <ResourceView state={state} retry={refresh}>
        {(items) =>
          items.length === 0 ? (
            <p>{m('modules.supportReport.empty')}</p>
          ) : (
            <>
              <p>{m('modules.supportReport.active')}</p>
              <ul className="module-records">
                {items.map((item) => (
                  <li key={item.approval_id} className="admin-summary">
                    <dl className="module-stack">
                      <div>
                        <dt>{m('modules.supportReport.field.support')}</dt>
                        <dd>{item.operator}</dd>
                      </div>
                      <div>
                        <dt>{m('modules.supportReport.field.end')}</dt>
                        <dd>
                          <DateValue value={new Date(item.expires_at * 1000).toISOString()} />
                        </dd>
                      </div>
                      <div>
                        <dt>{m('modules.supportReport.field.reason')}</dt>
                        <dd>{item.reason}</dd>
                      </div>
                      <div>
                        <dt>{m('modules.supportReport.field.giver')}</dt>
                        <dd>{item.approved_by}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </ResourceView>
      <div className="module-actions">
        {(open || state.status === 'error') && (
          <LeavingButton
            danger
            leave={toTitle}
            loading={waiting === 'revoke'}
            onClick={() => void send('revoke', {})}
          >
            {takeBack}
          </LeavingButton>
        )}
        <Button
          type={open ? 'default' : 'primary'}
          disabled={!seen || waiting === 'revoke'}
          onClick={() => showForm(true)}
        >
          {give}
        </Button>
        <p role="status">
          {keep === 'ended'
            ? empty && m('modules.supportReport.expired')
            : write?.result === 'done' &&
              (allowing
                ? !empty && m('modules.supportReport.given')
                : !open && m('modules.supportReport.revoked'))}
        </p>
      </div>
      <p>{m('modules.supportReport.about')}</p>
      <p>{m('modules.supportReport.hidden')}</p>
      <p>{m('modules.supportReport.ends')}</p>
      <ActionDialog
        open={asking}
        title={m('modules.supportReport.formTitle')}
        onCancel={() => showForm(false)}
      >
        <form
          className="module-stack module-form support-report-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) void send('allow', { reason: reason.trim(), hours });
          }}
        >
          {!empty && <p>{m(`modules.supportReport.${open ? 'replaces' : 'mayReplace'}`)}</p>}
          <div className="module-stack">
            <label htmlFor={`${id}-reason`}>{m('modules.supportReport.field.reason')}</label>
            <Input.TextArea
              id={`${id}-reason`}
              aria-describedby={`${id}-hint`}
              required
              maxLength={MAX_REASON}
              autoSize={{ minRows: 3, maxRows: 8 }}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <p id={`${id}-hint`} className="admin-hint">
              {m('modules.supportReport.reasonHint')}
            </p>
          </div>
          <div className="module-stack">
            <label htmlFor={`${id}-hours`}>{m('modules.supportReport.field.time')}</label>
            <Select<number>
              id={`${id}-hours`}
              value={hours}
              onChange={setHours}
              options={HOURS.map((count) => ({
                value: count,
                label: m('modules.supportReport.hours', { count }),
              }))}
            />
          </div>
          {allowing && problem}
          {allowing && unknown && (
            <LeavingButton leave={toReason} loading={reading} onClick={refresh}>
              {m('modules.supportReport.action.read')}
            </LeavingButton>
          )}
          <p role="status">{waiting === 'allow' && m('modules.supportReport.waiting')}</p>
          <div className="module-actions">
            <Button disabled={waiting !== undefined} onClick={() => showForm(false)}>
              {m('modules.common.formCancel')}
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              disabled={!ready}
              loading={waiting === 'allow'}
            >
              {give}
            </Button>
          </div>
        </form>
      </ActionDialog>
    </Section>
  );
}
