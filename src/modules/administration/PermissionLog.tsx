import { Alert, Button } from 'antd';
import { useCallback, useState } from 'react';
import { appendUnique } from '../../api/request-order';
import { useModule } from '../context';
import { useRead } from '../data';
import { useMessage, type MessageKey } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';
import { DateValue } from '../shared';
import { parsePermissionLogs, type PermissionLogEntry } from './contracts';
import { AdminResource } from './shared';
import type { AdminClient } from '../runtime';

/** The change type of a log entry and its message. */
const LOG_STATUS: Record<'Added' | 'Updated' | 'Removed', MessageKey> = {
  Added: 'modules.log.status.added',
  Updated: 'modules.log.status.updated',
  Removed: 'modules.log.status.removed',
};

/** Changed fields whose value is the name of a record type. */
const TYPE_FIELDS = new Set(['allow', 'applicable_for', 'document_type', 'parent']);

const PAGE = 20;

function PermissionLogList({ admin }: { admin: AdminClient }) {
  const m = useMessage();
  const names = useDisplayNames();
  const shown = (field: string, value: string) =>
    TYPE_FIELDS.has(field) ? names.doctype(value) : field === 'role' ? names.role(value) : value;
  const [pages, setPages] = useState(1);
  // Pages are read in order. "Older records" adds one more page.
  const load = useCallback(
    async (signal: AbortSignal) => {
      const read: PermissionLogEntry[] = [];
      let hasMore = false;
      for (let page = 0; page < pages; page += 1) {
        const result = parsePermissionLogs(
          await admin.listPermissionLogs({ start: page * PAGE, page_length: PAGE }, { signal }),
        );
        read.push(...result.logs);
        hasMore = result.hasMore;
        if (!hasMore) break;
      }
      // A new entry can shift the next page by one record. Each record still shows once.
      return { logs: appendUnique([], read), hasMore };
    },
    [admin, pages],
  );
  const read = useRead(load, `permission-log:${pages}`);
  return (
    <AdminResource state={read.state} retry={read.refresh}>
      {({ logs, hasMore }) => (
        <div className="module-stack">
          {logs.length === 0 ? (
            <p>{m('modules.common.logEmpty')}</p>
          ) : (
            <ul className="module-records">
              {logs.map((entry) => (
                <li key={entry.name} className="module-stack">
                  <p>
                    <DateValue value={entry.changedAt} />
                  </p>
                  <p>{entry.changedBy ?? m('modules.common.systemUser')}</p>
                  <p>
                    {names.doctype(entry.forDoctype)}:{' '}
                    {names.record(entry.forDoctype, entry.forDocument)} (
                    {m(LOG_STATUS[entry.status])})
                  </p>
                  {entry.changes.length > 0 && (
                    <details>
                      <summary>{m('modules.common.detail')}</summary>
                      <dl>
                        {entry.changes.map((change) => (
                          <div key={change.field}>
                            <dt>{change.field}</dt>
                            <dd>
                              {m('modules.common.before')}:{' '}
                              {shown(change.field, change.from) || m('modules.common.nullValue')}
                            </dd>
                            <dd>
                              {m('modules.common.after')}:{' '}
                              {shown(change.field, change.to) || m('modules.common.nullValue')}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <div className="module-actions">
              <Button onClick={() => setPages((value) => value + 1)}>
                {m('modules.common.olderLogs')}
              </Button>
            </div>
          )}
        </div>
      )}
    </AdminResource>
  );
}

/** The "Change log" section. Read-only. */
export default function PermissionLog() {
  const env = useModule();
  const m = useMessage();
  const admin = env?.client?.admin;
  if (!admin) return <Alert type="info" message={m('modules.common.unavailable')} />;
  return <PermissionLogList admin={admin} />;
}
