import { Alert, Button, Checkbox, Select } from 'antd';

import { ActionDialog } from '@/components/dialog';
import { PlainInput as Input } from '@/components/controls';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useModule } from '../context';
import { failureKind, useRead } from '../data';
import { useMessage } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';
import { BILLING_ACCESS, moduleRegistrations } from '../registry';
import type { AdminClient } from '../runtime';
import {
  LEVEL_RIGHTS,
  RIGHTS,
  parseRolePermissions,
  parseRoles,
  type PermissionRow,
  type Right,
} from './contracts';
import { AdminResource } from './shared';
import './admin.css';

/**
 * Record types asked for at the start: the business types that the panel pages read.
 * Platform types (`PLT ` prefix) are closed to the tenant admin.
 * The billing permission (`BILLING_ACCESS`) is not a record type.
 * The server decides which type is open (`tenant_admin.grantable_type`).
 * A type that gets 403 from the server is not shown in the matrix. For example, `Reseller Customer Link`.
 * A type that the server does not have gets 404. This type is not shown in the matrix either (AJA-3762).
 */
const STARTING_DOCTYPES = [
  ...new Set(
    moduleRegistrations
      .flatMap((entry) => entry.requires ?? [])
      .filter((doctype) => !doctype.startsWith('PLT ') && doctype !== BILLING_ACCESS),
  ),
];

type ChangeKey = `${string}|${number}|${Right}`;
const keyOf = (doctype: string, level: number, right: Right): ChangeKey =>
  `${doctype}|${level}|${right}`;

function rowsFor(doctype: string, rows: PermissionRow[]): PermissionRow[] {
  // With no row for this type, an empty level 0 row is shown. The admin grants access here.
  if (rows.length > 0) return rows;
  const rights = Object.fromEntries(
    RIGHTS.map((right) => [right, false]),
  ) as PermissionRow['rights'];
  return [{ doctype, permlevel: 0, rights }];
}

export function RoleMatrix({ admin }: { admin: AdminClient }) {
  const m = useMessage();
  const names = useDisplayNames();
  const id = useId();
  const [role, setRole] = useState<string>();
  const [doctypes, setDoctypes] = useState<string[]>(STARTING_DOCTYPES);
  const [draftDoctype, setDraftDoctype] = useState('');
  // Starting types the admin typed into the add-record-type form (AJA-3947).
  const [askedStarting, setAskedStarting] = useState<string[]>([]);
  const [changes, setChanges] = useState<Map<ChangeKey, boolean>>(new Map());
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  // A save result belongs to the role it started on. Another role never shows it.
  const [outcome, setOutcome] = useState<{ role: string; saved: boolean; failed: string[] }>();
  // The role the admin asked to open while the current role still has unsaved changes.
  const [pendingRole, setPendingRole] = useState<string>();
  const roleRef = useRef<string>();
  const loadRoles = useCallback(
    async (signal: AbortSignal) => parseRoles(await admin.listRoles({ signal })),
    [admin],
  );
  const roles = useRead(loadRoles, 'roles');
  const loadMatrix = useCallback(
    async (signal: AbortSignal) => {
      if (!role) return { rows: [], closed: [], missing: [] };
      const tables = await Promise.allSettled(
        doctypes.map(async (doctype) =>
          rowsFor(
            doctype,
            parseRolePermissions(await admin.listRolePermissions(doctype, { signal }), role),
          ),
        ),
      );
      // 403 and 404 hide only that type. Any other error fails the whole matrix.
      // For example, a 500 error does not show a partial matrix.
      const closed: string[] = [];
      const missing: string[] = [];
      const rows: PermissionRow[] = [];
      let firstForbidden: unknown;
      tables.forEach((table, index) => {
        if (table.status === 'fulfilled') rows.push(...table.value);
        else {
          const kind = failureKind(table.reason);
          if (kind === 'forbidden') {
            closed.push(doctypes[index] ?? '');
            firstForbidden ??= table.reason;
          } else if (kind === 'notFound') missing.push(doctypes[index] ?? '');
          else throw table.reason;
        }
      });
      // If there are no rows and at least one type is closed, the section shows the "no permission" box.
      // If the types are all merely missing, the matrix opens empty. The admin can add another type.
      if (rows.length === 0 && closed.length > 0) throw firstForbidden;
      return { rows, closed, missing };
    },
    [admin, doctypes, role],
  );
  const matrix = useRead(role ? loadMatrix : null, `${role ?? ''}:${doctypes.join('|')}`);
  const roleInfo =
    roles.state.status === 'ready'
      ? roles.state.data.find((entry) => entry.name === role)
      : undefined;
  const roleOptions = names.roleOptions(
    roles.state.status === 'ready' ? roles.state.data.map((entry) => entry.name) : [],
  );
  const readOnly = roleInfo?.standard ?? true;
  const rows = matrix.state.status === 'ready' ? matrix.state.data.rows : [];
  // Show a note only for a closed or missing type the admin added.
  const added = (list: string[]) => list.filter((doctype) => !STARTING_DOCTYPES.includes(doctype));
  const closedAdded = matrix.state.status === 'ready' ? added(matrix.state.data.closed) : [];
  // A missing type from the starting list is hidden silently. If the admin types that name, show a note.
  const missingAdded =
    matrix.state.status === 'ready'
      ? matrix.state.data.missing.filter(
          (doctype) => !STARTING_DOCTYPES.includes(doctype) || askedStarting.includes(doctype),
        )
      : [];

  const scroller = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => setScrolls(element.scrollWidth > element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [rows.length, role]);

  /**
   * While the box has focus, the left and right arrow keys scroll it. WebKit does not do this.
   * It works only when the box itself has focus. Arrow keys on a checkbox are not affected.
   */
  function scrollByKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.currentTarget.clientWidth / 4;
    event.currentTarget.scrollBy({ left: event.key === 'ArrowRight' ? step : -step });
  }
  const value = (row: PermissionRow, right: Right) =>
    changes.get(keyOf(row.doctype, row.permlevel, right)) ?? row.rights[right];
  function toggle(row: PermissionRow, right: Right, checked: boolean) {
    setOutcome(undefined);
    setChanges((current) => {
      const next = new Map(current);
      const key = keyOf(row.doctype, row.permlevel, right);
      if (checked === row.rights[right]) next.delete(key);
      else next.set(key, checked);
      return next;
    });
  }
  const changeList = useMemo(
    () =>
      [...changes.entries()].map(([key, after]) => {
        const [doctype = '', level = '0', right = 'read'] = key.split('|');
        return { doctype, level: Number(level), right: right as Right, after };
      }),
    [changes],
  );

  /**
   * Sends the draft of the role it started on. Successful rows leave the draft; failed rows
   * stay for a retry on the same role. A result that returns after a role switch is dropped.
   */
  async function save() {
    if (!role || saving) return;
    const savedRole = role;
    setSaving(true);
    const groups = new Map<
      string,
      { doctype: string; permlevel: number; permissions: Record<string, boolean> }
    >();
    for (const change of changeList) {
      const key = `${change.doctype}|${change.level}`;
      const group = groups.get(key) ?? {
        doctype: change.doctype,
        permlevel: change.level,
        permissions: {},
      };
      group.permissions[change.right] = change.after;
      groups.set(key, group);
    }
    const results = await Promise.allSettled(
      [...groups.values()].map((group) =>
        admin.setRolePermission({ role: savedRole, ...group }, {}),
      ),
    );
    setSaving(false);
    if (roleRef.current !== savedRole) return;
    const failed: string[] = [];
    const sent: [ChangeKey, boolean][] = [];
    [...groups.values()].forEach((group, index) => {
      if (results[index]?.status === 'fulfilled') {
        for (const [right, after] of Object.entries(group.permissions))
          sent.push([keyOf(group.doctype, group.permlevel, right as Right), after]);
      } else
        failed.push(
          m('modules.common.rowFailed', {
            doctype: names.doctype(group.doctype),
            level: group.permlevel,
          }),
        );
    });
    setChanges((current) => {
      const next = new Map(current);
      // Remove only the value that was sent. A newer edit of the same box stays in the draft.
      for (const [key, after] of sent) if (next.get(key) === after) next.delete(key);
      return next;
    });
    setReviewing(false);
    setOutcome({ role: savedRole, saved: failed.length === 0, failed });
    matrix.refresh();
  }

  function openRole(next: string) {
    roleRef.current = next;
    setRole(next);
    setChanges(new Map());
    setOutcome(undefined);
    setReviewing(false);
    setPendingRole(undefined);
  }

  /** With unsaved changes the admin decides first. The draft is never deleted silently. */
  function chooseRole(next: string) {
    if (saving || next === role) return;
    if (changes.size > 0) setPendingRole(next);
    else openRole(next);
  }

  const shownOutcome = outcome && outcome.role === role ? outcome : undefined;

  return (
    <AdminResource state={roles.state} retry={roles.refresh}>
      {() => (
        <div className="module-stack">
          <label htmlFor={`${id}-role`}>{m('modules.common.role')}</label>
          <Select<string>
            id={`${id}-role`}
            value={role ?? null}
            onChange={chooseRole}
            disabled={saving}
            options={roleOptions}
          />
          {role && readOnly && <p>{m('modules.common.standardRole')}</p>}
          {role && (
            <AdminResource state={matrix.state} retry={matrix.refresh}>
              {() => (
                <div className="module-stack">
                  {closedAdded.length > 0 && (
                    <Alert
                      role="status"
                      type="info"
                      message={m('modules.common.doctypeClosed', {
                        doctypes: closedAdded.map((name) => names.doctype(name)).join(', '),
                      })}
                    />
                  )}
                  {missingAdded.length > 0 && (
                    <Alert
                      role="status"
                      type="info"
                      message={m('modules.common.doctypeMissing', {
                        doctypes: missingAdded.map((name) => names.doctype(name)).join(', '),
                      })}
                    />
                  )}
                  {rows.length === 0 && <p>{m('modules.matrix.noDoctypes')}</p>}
                  {scrolls && <p>{m('modules.matrix.scrolls')}</p>}
                  <div
                    ref={scroller}
                    className="module-scroll"
                    data-scroll-x
                    role="region"
                    tabIndex={0}
                    aria-label={m('modules.matrix.label', {
                      role:
                        roleOptions.find((option) => option.value === role)?.label ??
                        names.role(role),
                    })}
                    onKeyDown={scrollByKeyboard}
                  >
                    <table className="module-table admin-matrix-table">
                      <thead>
                        <tr>
                          <th scope="col">{m('modules.common.doctype')}</th>
                          <th scope="col">{m('modules.common.permlevel')}</th>
                          {RIGHTS.map((right) => (
                            <th scope="col" key={right}>
                              {m(`modules.common.${right}`)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr key={`${row.doctype}|${row.permlevel}`}>
                            <th scope="row">{names.doctype(row.doctype)}</th>
                            <td>{row.permlevel}</td>
                            {RIGHTS.map((right) =>
                              row.permlevel > 0 && !LEVEL_RIGHTS.includes(right) ? (
                                <td key={right}>
                                  <span aria-hidden="true">—</span>
                                  <span className="admin-hidden">
                                    {m('modules.common.rightMissing')}
                                  </span>
                                </td>
                              ) : (
                                <td key={right}>
                                  <Checkbox
                                    aria-label={m('modules.common.rowLabel', {
                                      doctype: names.doctype(row.doctype),
                                      level: row.permlevel,
                                      right: m(`modules.common.${right}`),
                                    })}
                                    checked={value(row, right)}
                                    disabled={readOnly || saving}
                                    onChange={(event) => toggle(row, right, event.target.checked)}
                                  />
                                </td>
                              ),
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!readOnly && (
                    <form
                      className="admin-inline"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const doctype = names.find(draftDoctype);
                        if (doctype && !doctypes.includes(doctype))
                          setDoctypes([...doctypes, doctype]);
                        if (STARTING_DOCTYPES.includes(doctype) && !askedStarting.includes(doctype))
                          setAskedStarting([...askedStarting, doctype]);
                        setDraftDoctype('');
                      }}
                    >
                      <div className="module-stack">
                        <label htmlFor={`${id}-doctype`}>{m('modules.common.addDoctype')}</label>
                        <Input
                          id={`${id}-doctype`}
                          maxLength={140}
                          value={draftDoctype}
                          onChange={(event) => setDraftDoctype(event.target.value)}
                        />
                      </div>
                      <Button htmlType="submit" disabled={!draftDoctype.trim()}>
                        {m('modules.common.added')}
                      </Button>
                    </form>
                  )}
                </div>
              )}
            </AdminResource>
          )}
          {role && shownOutcome?.saved && (
            <Alert
              role="status"
              type="success"
              message={m('modules.matrix.saved', { role: names.role(role) })}
            />
          )}
          {role && shownOutcome && shownOutcome.failed.length > 0 && (
            <Alert
              role="alert"
              type="error"
              message={m('modules.matrix.failed', { role: names.role(role) })}
              description={
                <ul>
                  {shownOutcome.failed.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              }
            />
          )}
          {role && changes.size > 0 && (
            <div className="admin-bar">
              <p>{m('modules.common.changesCount', { n: changes.size })}</p>
              <div className="module-actions">
                <Button disabled={saving} onClick={() => setChanges(new Map())}>
                  {m('modules.matrix.discardDraft', { role: names.role(role) })}
                </Button>
                <Button type="primary" disabled={saving} onClick={() => setReviewing(true)}>
                  {m('modules.common.save')}
                </Button>
              </div>
            </div>
          )}
          {role && pendingRole && (
            <ActionDialog
              open
              title={m('modules.matrix.switchTitle', { role: names.role(role) })}
              onCancel={() => setPendingRole(undefined)}
              cancelLabel={m('modules.matrix.stayOnRole', { role: names.role(role) })}
              confirmLabel={m('modules.matrix.discardAndSwitch', { role: names.role(pendingRole) })}
              danger
              onConfirm={() => openRole(pendingRole)}
            >
              <p>
                {m('modules.matrix.switchBody', {
                  role: names.role(role),
                  n: changes.size,
                  next: names.role(pendingRole),
                })}
              </p>
            </ActionDialog>
          )}
          {reviewing && (
            <ActionDialog
              open
              title={m('modules.common.reviewChanges')}
              // While the request waits, the review stays open so its result has a place.
              onCancel={() => {
                if (!saving) setReviewing(false);
              }}
              cancelLabel={m('modules.common.keepEditing')}
              confirmLabel={m('modules.common.saveChanges')}
              loading={saving}
              onConfirm={() => void save()}
            >
              {role && saving && (
                <p role="status">{m('modules.matrix.saving', { role: names.role(role) })}</p>
              )}
              <ul>
                {changeList.map((change) => (
                  <li key={keyOf(change.doctype, change.level, change.right)}>
                    {m('modules.common.changeLine', {
                      doctype:
                        change.level > 0
                          ? m('modules.matrix.doctypeLevel', {
                              doctype: names.doctype(change.doctype),
                              level: change.level,
                            })
                          : names.doctype(change.doctype),
                      right: m(`modules.common.${change.right}`),
                      before: change.after ? m('modules.common.off') : m('modules.common.on'),
                      after: change.after ? m('modules.common.on') : m('modules.common.off'),
                    })}
                  </li>
                ))}
              </ul>
            </ActionDialog>
          )}
        </div>
      )}
    </AdminResource>
  );
}

/** Role section. If there is no endpoint, it shows "This service is not connected yet." */
export default function RolesSection() {
  const env = useModule();
  const m = useMessage();
  const admin = env?.client?.admin;
  if (!admin) return <Alert type="info" message={m('modules.common.unavailable')} />;
  return <RoleMatrix admin={admin} />;
}
