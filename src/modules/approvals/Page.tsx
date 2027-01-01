// The "Approvals" page (CW-P83 part 4). It lists the records that wait for the session user's
// approval in every module. The shared phone list draws the items; a tap opens the bottom sheet.
// The server decides which items the user may approve (CC-P410). The page adds no rule of its own.
import { theme } from 'antd';
import { useCallback } from 'react';

import { listPendingApprovals, type PendingApproval } from '@/api/approvals';
import { useMessage } from '@/app/locale';
import { isDarkColor } from '@/shell/focus-dim/isDarkColor';
import { CardView } from '@/views/collection/CardView';
import { collectionVariables } from '@/views/collection/collection-tokens';
import type { CollectionDefinition, CollectionField } from '@/views/collection/types';
import '@/views/collection/collection.css';

import { useModule } from '../context';
import { useRead } from '../data';
import type { ModuleClient } from '../runtime';
import { ModuleFrame, ResourceView } from '../shared';

type Translate = ReturnType<typeof useMessage>;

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
    field('reference_doctype', m('modules.approvals.recordType'), { nameOf: 'DocType' }),
    field('name', m('modules.approvals.record')),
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
  const records = useModule()?.client?.records;
  return (
    <ModuleFrame title={m('modules.approvals.title')} showContext={false}>
      {records ? <Approvals records={records} /> : null}
    </ModuleFrame>
  );
}

function Approvals({ records }: { records: NonNullable<ModuleClient['records']> }) {
  const m = useMessage();
  const { token } = theme.useToken();
  const load = useCallback(
    (signal: AbortSignal) => listPendingApprovals(records, signal),
    [records],
  );
  const { state, refresh } = useRead(load, 'approvals');
  return (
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
            />
          </div>
        )
      }
    </ResourceView>
  );
}
