import { Alert, Button, Select } from 'antd';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { ActionDialog } from '@/components/dialog';
import { useMessage } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';

import type { UserAdminClient, UserRecord } from '../runtime';
import { failureKind, type FailureKind, useMutation, useRead } from '../data';
import { ResourceView } from '../shared';

/** The answer of an assignment: the profiles and the roles the user has now. */
export interface Assigned {
  roleProfiles: string[];
  roles: string[];
}

/**
 * The check after a failed write (CW-P77). The dialog reads the user again before it allows
 * anything else. `idle`: no write failed yet. `checking`: the read runs. `applied`: the server
 * already has the profile, so nothing is sent again. `notApplied`: the fresh roles are the new
 * "before" and one more write needs a new confirmation. `forbidden`: the right is gone or the
 * server hides the roles. `failed`: the read did not answer. Writing stays closed in the last two.
 */
type Check =
  | { status: 'idle' | 'checking' | 'notApplied' | 'forbidden' | 'failed' }
  | { status: 'applied'; result: Assigned };

/** True when the user has exactly the sent profiles. Order does not matter. */
function hasProfiles(current: readonly string[], sent: readonly string[]) {
  return current.length === sent.length && sent.every((name) => current.includes(name));
}

/** A plain list of role names. An empty list says so. */
export function RoleList({ roles }: { roles: readonly string[] }) {
  const m = useMessage();
  const display = useDisplayNames();
  if (roles.length === 0) return <p>{m('modules.common.empty')}</p>;
  return (
    <ul className="users-roles">
      {roles.map((role) => (
        <li key={role}>{display.role(role)}</li>
      ))}
    </ul>
  );
}

/**
 * The assign button of one review. Its own `useMutation` sends at most one write. A new review
 * mounts a new button with a new `key`, so a retry always follows a fresh read and a new press.
 */
function AssignButton({
  label,
  disabled,
  focus,
  send,
  done,
  failed,
}: {
  label: string;
  disabled: boolean;
  /** Moves focus to the button when it appears after a check. */
  focus: boolean;
  send: (signal: AbortSignal) => Promise<Assigned>;
  done: (result: Assigned) => void;
  /** Gets the reason of the refused write, so the check can show it. */
  failed: (reason: FailureKind) => void;
}) {
  const assign = useMutation();
  const ref = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);
  const focused = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A disabled button cannot take focus. Focus moves once, when the fresh difference is ready.
  useEffect(() => {
    if (!focus || disabled || focused.current) return;
    focused.current = true;
    ref.current?.focus();
  }, [disabled, focus]);
  return (
    <Button
      ref={ref}
      type="primary"
      className="users-primary"
      disabled={disabled || assign.state.status === 'error'}
      loading={assign.state.status === 'pending'}
      onClick={async () => {
        if (assign.state.status !== 'idle') return;
        let reason: FailureKind = 'uncertain';
        const result = await assign.run(async (signal) => {
          try {
            return await send(signal);
          } catch (error) {
            reason = failureKind(error, true);
            throw error;
          }
        });
        if (result) done(result);
        else if (mounted.current) failed(reason);
      }}
    >
      {label}
    </Button>
  );
}

/** A button that takes focus when it appears, so keyboard users land on the next safe step. */
function FocusButton({ label, onClick }: { label: string; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Button ref={ref} className="users-primary" onClick={onClick}>
      {label}
    </Button>
  );
}

/**
 * Chooses and assigns a role profile of another user. Shows the roles before and after.
 * After a failed write it reads the user again without leaving the dialog (CW-P77). The
 * single-write guard of `useMutation` and the own-account block of the record stay in place.
 */
export function RoleProfileDialog({
  admin,
  user,
  close,
  done,
}: {
  admin: UserAdminClient;
  user: UserRecord;
  close: () => void;
  done: (result: Assigned) => void;
}) {
  const m = useMessage();
  const display = useDisplayNames();
  const id = useId();
  const [selected, setSelected] = useState<string>();
  // The base of the difference. A check that finds no change replaces it with the fresh read.
  const [current, setCurrent] = useState<UserRecord>(user);
  const [review, setReview] = useState(0);
  const [check, setCheck] = useState<Check>({ status: 'idle' });
  const [reason, setReason] = useState<FailureKind>('uncertain');
  const sent = useRef<string[]>([]);
  const reading = useRef<AbortController | null>(null);
  useEffect(() => () => reading.current?.abort(), []);

  const loadProfiles = useCallback(
    (signal: AbortSignal) => admin.listRoleProfiles({ signal }),
    [admin],
  );
  const profiles = useRead(loadProfiles, 'profiles');
  const loadRoles = useCallback(
    (signal: AbortSignal) => admin.getRoleProfile(selected ?? '', { signal }),
    [admin, selected],
  );
  const roles = useRead(selected ? loadRoles : null, selected ?? '');
  const refreshRoles = roles.refresh;

  /** Reads the user again and decides what the failed write left behind. */
  const verify = useCallback(
    async (kind: FailureKind) => {
      reading.current?.abort();
      const controller = new AbortController();
      reading.current = controller;
      setCheck({ status: 'checking' });
      try {
        const fresh = await admin.getUser(user.name, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (fresh.roleProfiles === undefined || fresh.roles === undefined)
          setCheck({ status: 'forbidden' });
        else if (hasProfiles(fresh.roleProfiles, sent.current))
          setCheck({
            status: 'applied',
            result: { roleProfiles: fresh.roleProfiles, roles: fresh.roles },
          });
        else if (kind === 'forbidden') {
          // The server refused this account. Another confirmation would get the same answer.
          setCurrent(fresh);
          setCheck({ status: 'forbidden' });
        } else {
          setCurrent(fresh);
          setReview((value) => value + 1);
          refreshRoles();
          setCheck({ status: 'notApplied' });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setCheck({ status: failureKind(error) === 'forbidden' ? 'forbidden' : 'failed' });
      }
    },
    [admin, refreshRoles, user.name],
  );

  const applied = check.status === 'applied' ? check.result : undefined;
  // Closing after a confirmed write updates the record like a successful answer.
  const leave = applied ? () => done(applied) : close;
  const before = current.roles;

  return (
    <ActionDialog
      open
      title={m('modules.users.roleProfileChange')}
      onCancel={leave}
      destroyOnHidden
      width="min(100%, 40rem)"
    >
      <div className="module-stack">
        <ResourceView state={profiles.state} retry={profiles.refresh}>
          {(names) => (
            <div className="module-stack">
              <label htmlFor={`${id}-profile`}>{m('modules.users.roleProfile')}</label>
              <Select<string>
                id={`${id}-profile`}
                placeholder={m('modules.users.roleProfileSelect')}
                value={selected ?? null}
                onChange={setSelected}
                options={names.map((value) => ({ value, label: value }))}
              />
            </div>
          )}
        </ResourceView>
        <div aria-live="polite" className="module-stack">
          {check.status === 'checking' && <p role="status">{m('modules.users.assignChecking')}</p>}
          {check.status === 'applied' && (
            <Alert type="success" role="status" message={m('modules.users.assignApplied')} />
          )}
          {check.status === 'notApplied' && (
            <Alert
              type="warning"
              role="status"
              message={m('modules.users.assignNotApplied')}
              // A lost answer has no reason to show. The fresh read already says what happened.
              description={reason === 'uncertain' ? undefined : m(`modules.common.${reason}`)}
            />
          )}
        </div>
        {check.status === 'forbidden' && (
          <Alert
            type="error"
            role="alert"
            message={m('modules.users.assignForbidden')}
            description={m('modules.users.assignForbiddenNext')}
          />
        )}
        {check.status === 'failed' && (
          <Alert
            type="error"
            role="alert"
            message={m('modules.users.assignCheckFailed')}
            description={m('modules.users.assignCheckFailedNext')}
          />
        )}
        {selected && !applied && (
          <ResourceView state={roles.state} retry={roles.refresh}>
            {(profile) => (
              <div className="users-compare">
                <div className="module-stack">
                  <h4 className="users-subtitle">{m('modules.users.before')}</h4>
                  {before ? <RoleList roles={before} /> : <p>{m('modules.users.unknownRoles')}</p>}
                </div>
                <div className="module-stack">
                  <h4 className="users-subtitle">{m('modules.users.after')}</h4>
                  <ul className="users-roles">
                    {profile.roles.map((role) => (
                      <li key={role}>
                        <span>{display.role(role)}</span>
                        {before && !before.includes(role) && (
                          <span> {m('modules.users.added')}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {before
                    ?.filter((role) => !profile.roles.includes(role))
                    .map((role) => (
                      <p key={role}>{m('modules.users.removed', { role: display.role(role) })}</p>
                    ))}
                </div>
              </div>
            )}
          </ResourceView>
        )}
        {check.status === 'failed' && (
          <FocusButton
            label={m('modules.users.assignCheckAgain')}
            onClick={() => void verify(reason)}
          />
        )}
        {(check.status === 'applied' || check.status === 'forbidden') && (
          <FocusButton label={m('modules.users.assignClose')} onClick={leave} />
        )}
        {(check.status === 'idle' || check.status === 'notApplied') && (
          <AssignButton
            key={review}
            label={
              review === 0 ? m('modules.users.roleProfileAssign') : m('modules.users.assignAgain')
            }
            disabled={!selected || roles.state.status !== 'ready'}
            focus={review > 0}
            send={(signal) => {
              sent.current = selected ? [selected] : [];
              return admin.setRoleProfiles(user.name, sent.current, { signal });
            }}
            done={done}
            failed={(kind) => {
              setReason(kind);
              void verify(kind);
            }}
          />
        )}
      </div>
    </ActionDialog>
  );
}
