import { Alert, type ButtonProps } from 'antd';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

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
  'approval_id' | 'operator' | 'reason' | 'expires_at' | 'approved_by'
>;
type Records = NonNullable<ModuleClient['records']>;
type Action = 'allow' | 'revoke';
/**
 * After an unknown result the next list decides: `done`, `absent` (no new permission in the list)
 * or `present` (the permission to take back is still in the list).
 */
type Result = FailureKind | 'done' | 'absent' | 'present';
interface Write {
  action: Action;
  reason: string;
  /** IDs of the list before the request. */
  known: string[];
  result?: Result;
}

/** Limits of the server (`identity/support_access.py`). */
const MAX_REASON = 2000;
const HOURS = [1, 2, 4, 8, 12, 24];
/** Wait before the next read when the server still lists an approval after its end time. */
const CLOCK_DIFFERENCE_MS = 30_000;

async function call(
  records: Records,
  method: 'GET' | 'POST',
  name: string,
  rest: { body?: object; signal?: AbortSignal },
): Promise<unknown> {
  const response = await records.requestDocument({
    method,
    path: `/api/method/platform_core.api.support_consent.${name}`,
    ...rest,
  });
  if (!response.ok) throw response.error;
  return object(response.body)['message'];
}

function parseApprovals(value: unknown): Approval[] {
  if (!Array.isArray(value)) throw new Error('invalid_response');
  return value.map((item) => {
    const row = object(item);
    const end = row['expires_at'];
    if (typeof end !== 'number') throw new Error('invalid_response');
    return {
      approval_id: text(row['approval_id']),
      operator: text(row['operator']),
      reason: text(row['reason']),
      expires_at: end,
      approved_by: text(row['approved_by']),
    };
  });
}

/** Leaves the page with the old list. The keyboard focus must not get lost with it. */
function RevokeButton({
  count,
  leave,
  ...props
}: Pick<ButtonProps, 'loading' | 'disabled' | 'onClick'> & { count: number; leave: () => void }) {
  const m = useMessage();
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const element = button.current;
    return () => {
      if (document.activeElement === element) leave();
    };
  }, [leave]);
  return (
    <Button danger ref={button} {...props}>
      {m('modules.supportReport.action.revoke', { count })}
    </Button>
  );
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
  const [ended, setEnded] = useState(false);
  // The ref also stops a second press that comes before React draws the waiting button.
  const busy = useRef(false);
  const [write, setWrite] = useState<Write>();
  const [seen, setSeen] = useState(false);
  const toTitle = useCallback(() => heading.current?.focus(), []);
  const load = useCallback(
    async (signal: AbortSignal) =>
      parseApprovals(
        await call(records, 'GET', 'list_operator_audit_report_approvals', { signal }),
      ),
    [records],
  );
  const { state, refresh } = useRead(load, 'support-report', ended);

  // At the end time the server is asked again. The clock of this device can be wrong.
  useEffect(() => {
    if (state.status !== 'ready' || state.data.length === 0) return;
    const left = Math.min(...state.data.map((item) => item.expires_at)) * 1000 - Date.now();
    const timer = setTimeout(
      () => {
        setEnded(true);
        refresh();
      },
      left > 0 ? left : CLOCK_DIFFERENCE_MS,
    );
    return () => clearTimeout(timer);
  }, [state, refresh]);

  const list = state.status === 'ready' ? state.data : undefined;
  const refused = state.status === 'error' && state.error === 'forbidden';
  if (!seen && (list || state.status === 'error') && !refused) setSeen(true);
  const lost = refused && seen;

  // The form closes when the right is lost, and its opener is gone.
  useEffect(() => {
    const active = document.activeElement;
    if (lost && (!active || active === document.body || active.closest('[role="dialog"]')))
      toTitle();
  }, [lost, toTitle]);

  function finish(done: Write) {
    setWrite(done);
    if (done.action === 'allow' && done.result === 'done') {
      setAsking(false);
      setReason('');
    }
  }

  // `refresh` clears the list, so a list next to an unknown result was read after the request.
  if (list && write?.result === 'uncertain') {
    const { action, known } = write;
    const added = list.some(
      (item) => item.reason === write.reason && !known.includes(item.approval_id),
    );
    finish({
      ...write,
      result:
        action === 'allow' ? (added ? 'done' : 'absent') : list.length > 0 ? 'present' : 'done',
    });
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
      known: list?.map((item) => item.approval_id) ?? [],
    };
    setEnded(false);
    setWrite(started);
    let result: Result = 'done';
    try {
      await call(records, 'POST', `${action}_operator_audit_report`, { body });
    } catch (error) {
      result = failureKind(error, true);
    }
    busy.current = false;
    setEnded(false);
    finish({ ...started, result });
    // A refused input changed nothing. After every other answer the list tells the truth.
    if (result !== 'requestRejected') refresh();
  }

  function openForm() {
    setWrite(undefined);
    setAsking(true);
  }
  /** The form stays while the request waits. Only an unknown result is still news on the page. */
  function closeForm() {
    if (busy.current) return;
    setAsking(false);
    if (write?.result !== 'uncertain') setWrite(undefined);
  }

  const waiting = write?.result ? undefined : write?.action;
  const allowing = write?.action === 'allow';
  function problemText(result: Exclude<Result, 'done'>) {
    if (result === 'uncertain')
      return m(`modules.supportReport.error.${allowing ? 'unknown' : 'revokeUnknown'}`);
    if (result === 'absent' || result === 'present')
      return m(`modules.supportReport.error.${result}`);
    if (allowing && result === 'requestRejected') return m('modules.supportReport.error.input');
    if (allowing && result === 'forbidden') return m('modules.supportReport.error.refused');
    return m(`modules.common.${result}`);
  }
  const problem = write?.result && write.result !== 'done' && (
    <Alert
      role="alert"
      type={write.result === 'uncertain' ? 'warning' : 'error'}
      message={problemText(write.result)}
    />
  );
  const ready = reason.trim() !== '';
  const open = list !== undefined && list.length > 0;
  const empty = list?.length === 0;

  const give = m(`modules.supportReport.action.${open ? 'replace' : 'give'}`);

  return (
    <Section title={m('modules.supportReport.title')} headingRef={heading}>
      <p>{m('modules.supportReport.about')}</p>
      <p>{m('modules.supportReport.hidden')}</p>
      <p>{m('modules.supportReport.ends')}</p>
      {!asking && problem}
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
          <RevokeButton
            count={list?.length ?? 1}
            leave={toTitle}
            loading={waiting === 'revoke'}
            onClick={() => void send('revoke', {})}
          />
        )}
        <Button
          type={open ? 'default' : 'primary'}
          disabled={waiting === 'revoke'}
          onClick={openForm}
        >
          {give}
        </Button>
        <p role="status">
          {ended
            ? empty && m('modules.supportReport.expired')
            : write?.result === 'done' &&
              (allowing
                ? !empty && m('modules.supportReport.given')
                : !open && m('modules.supportReport.revoked'))}
        </p>
      </div>
      <ActionDialog open={asking} title={m('modules.supportReport.formTitle')} onCancel={closeForm}>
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
          <div className="module-actions">
            <Button disabled={waiting !== undefined} onClick={closeForm}>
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
