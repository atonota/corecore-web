// The "Approvals" page (CW-P83 part 4). It lists the records that wait for the session user's
// approval in every module. The shared phone list draws the items; a tap opens the bottom sheet.
// The server decides which items the user may approve (CC-P410). The page adds no rule of its own.
// Part 5: the sheet approves or sends back through Frappe's apply_workflow (CW-P208). Only a `done`
// result is shown as success; the motion is antd's and stops with the theme's reduced motion.
import { Alert, Button, Input, theme } from 'antd';
import { useCallback, useState } from 'react';

import {
  approvePending,
  listPendingApprovals,
  sendBackPending,
  type PendingApproval,
  type WorkflowActionResult,
} from '@/api/approvals';
import { useMessage } from '@/app/locale';
import { ActionDialog } from '@/components/dialog';
import { isDarkColor } from '@/shell/focus-dim/isDarkColor';
import { CardView } from '@/views/collection/CardView';
import { useSheetClose } from '@/views/collection/sheet-close';
import { collectionVariables } from '@/views/collection/collection-tokens';
import type { CollectionDefinition, CollectionField } from '@/views/collection/types';
import '@/views/collection/collection.css';

import { useModule } from '../context';
import { failureKind, useRead } from '../data';
import type { ModuleClient } from '../runtime';
import { ModuleFrame, ResourceView } from '../shared';

type Translate = ReturnType<typeof useMessage>;
interface Notice {
  name: string;
  action: string;
  result: WorkflowActionResult;
}

const APPROVE = 'Approve';
const SEND_BACK = 'Send Back';

// Only a `done` result says success. Without a server answer the outcome stays unknown.
function notice(m: Translate, { name, action, result }: Notice) {
  const { kind } = result;
  return (
    <Alert
      type={kind === 'done' ? 'success' : kind === 'state_changed' ? 'info' : 'warning'}
      message={
        kind === 'done'
          ? m(action === APPROVE ? 'modules.approvals.approved' : 'modules.approvals.sentBack', {
              name,
            })
          : kind === 'state_changed'
            ? m('modules.approvals.stateChanged', { name })
            : m(
                `modules.common.${kind === 'refused' ? failureKind(result.error, true) : 'uncertain'}`,
              )
      }
    />
  );
}

const field = (
  fieldname: string,
  label: string,
  more?: Partial<CollectionField>,
): CollectionField => ({
  sensitivity: 'standard',
  fieldname,
  fieldtype: 'Data',
  label,
  component: null,
  choices: [],
  filterable: false,
  ...more,
});

// The record type leads each item. The record name is the `name` field, so it is not listed twice.
const definition = (m: Translate): CollectionDefinition => ({
  label: m('modules.approvals.listTitle'),
  sensitivity: 'standard',
  doctype: '',
  titleField: 'reference_doctype',
  columns: [
    field('reference_doctype', m('modules.common.doctype'), { nameOf: 'DocType' }),
    field('name', m('modules.common.record')),
    field('module', m('modules.approvals.module')),
    field('step', m('modules.approvals.step')),
    field('requested_by', m('modules.approvals.requestedBy')),
    field('requested_at', m('modules.approvals.requestedAt'), { fieldtype: 'Datetime' }),
  ],
});

const toRow = (item: PendingApproval) => ({
  name: item.reference_name,
  reference_doctype: item.reference_doctype,
  module: item.module,
  step: item.step,
  requested_by: item.requested_by,
  requested_at: item.requested_at,
});

export default function ApprovalsPage() {
  const m = useMessage();
  const module = useModule();
  const records = module?.client?.records;
  return (
    <ModuleFrame title={m('modules.approvals.title')} showContext={false}>
      {records ? <Approvals records={records} user={module.user} /> : null}
    </ModuleFrame>
  );
}

function Approvals({
  records,
  user,
}: {
  records: NonNullable<ModuleClient['records']>;
  user: string;
}) {
  const m = useMessage();
  const { token } = theme.useToken();
  const load = useCallback(
    (signal: AbortSignal) => listPendingApprovals(records, signal),
    [records],
  );
  const { state, refresh } = useRead(load, 'approvals');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Notice>();
  const [sendingBack, setSendingBack] = useState<PendingApproval>();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);

  // One request at a time; the server answer decides what the page shows.
  async function run(item: PendingApproval, action: string) {
    if (busy) return;
    setBusy(true);
    setResult(undefined);
    const name = item.reference_name;
    const outcome = await (action === APPROVE
      ? approvePending(records, item, action)
      : sendBackPending(records, item, action, reason, { email: user, name: user }));
    setBusy(false);
    // An empty reason keeps the modal open with its message; nothing was sent.
    if (outcome.kind === 'reason_required') return setMissing(true);
    setSendingBack(undefined);
    setResult({ name, action, result: outcome });
    // The list is read again, so it shows the server's current state. When someone else moved
    // the record on (`state_changed`), the action is not sent a second time.
    if (outcome.kind === 'done' || outcome.kind === 'state_changed') refresh();
  }

  const list = (
    <ResourceView state={state} retry={refresh}>
      {(items) =>
        items.length === 0 ? (
          <p role="status">{m('modules.approvals.empty')}</p>
        ) : (
          <div
            className="collection"
            data-layout="phone"
            // Outfit and the text size come from the theme tokens.
            style={{
              ...collectionVariables(token, isDarkColor(token.colorBgLayout) ? 'dark' : 'light'),
              fontFamily: token.fontFamily,
              fontSize: token.fontSize,
            }}
          >
            <CardView
              definition={definition(m)}
              rows={items.map(toRow)}
              selecting={false}
              selected={[]}
              onSelect={() => undefined}
              sheetActions={(row) => {
                const item = items.find((entry) => entry.reference_name === row.name);
                return (
                  item && (
                    <SheetActions
                      item={item}
                      approve={() => void run(item, APPROVE)}
                      sendBack={() => {
                        setReason('');
                        setMissing(false);
                        setSendingBack(item);
                      }}
                    />
                  )
                );
              }}
            />
          </div>
        )
      }
    </ResourceView>
  );

  return (
    <>
      <div aria-live="polite">{result && notice(m, result)}</div>
      <ActionDialog
        open={sendingBack !== undefined}
        title={m('modules.approvals.sendBack') + ' ' + sendingBack?.reference_name}
        confirmLabel={m('modules.approvals.sendBack')}
        cancelLabel={m('modules.common.cancel')}
        loading={busy}
        onConfirm={() => sendingBack && void run(sendingBack, SEND_BACK)}
        onCancel={() => setSendingBack(undefined)}
      >
        <label className="module-stack">
          {m('modules.approvals.reason')}
          <Input.TextArea
            value={reason}
            maxLength={140}
            autoSize
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {missing && <p role="alert">{m('modules.approvals.reasonRequired')}</p>}
      </ActionDialog>
      {list}
    </>
  );
}

// The sheet closes first, so the result and the send back modal are not under the modal sheet.
function SheetActions({
  item,
  approve,
  sendBack,
}: {
  item: PendingApproval;
  approve: () => void;
  sendBack: () => void;
}) {
  const m = useMessage();
  const close = useSheetClose();
  return (
    <div className="module-actions">
      {item.actions.includes(APPROVE) && (
        <Button type="primary" onClick={() => close(approve)}>
          {m('modules.approvals.approve')}
        </Button>
      )}
      {item.actions.includes(SEND_BACK) && (
        <Button onClick={() => close(sendBack)}>{m('modules.approvals.sendBack')}</Button>
      )}
    </div>
  );
}
