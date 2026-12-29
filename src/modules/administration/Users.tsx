import { Alert, Button } from 'antd';

import { PlainInput as Input } from '@/components/controls';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { InviteInput, InvitePreview, UserAdminClient, UserRecord } from '../runtime';
import { failureKind, useMutation, useRead, type FailureKind } from '../data';
import {
  isValidEmail,
  normalizeEmailInput,
  resolvePersonNameOrder,
  useFormat,
  useMessage,
} from '@/app/locale';
import { useModule } from '../context';
import { DateValue, Pager, ResourceView, Section } from '../shared';
import { RoleList, RoleProfileDialog } from './role-profile-dialog';
import './users.css';

/** `user_admin` raises this type when identity-sync is not set up or does not answer. */
const SERVICE_DOWN = 'IdentityServiceUnavailable';
const isServiceDown = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === SERVICE_DOWN;

type View = { kind: 'list' } | { kind: 'invite' } | { kind: 'record'; name: string };

/** Loads the user management client once. `null` means the endpoints are not connected. */
function useUserAdmin(): UserAdminClient | null | undefined {
  const load = useModule()?.client?.userAdmin;
  const [client, setClient] = useState<{ load: unknown; value: UserAdminClient | null }>();
  useEffect(() => {
    if (!load) return;
    let live = true;
    load().then(
      (value) => live && setClient({ load, value }),
      () => live && setClient({ load, value: null }),
    );
    return () => {
      live = false;
    };
  }, [load]);
  if (!load) return null;
  return client?.load === load ? client.value : undefined;
}

export function UsersSection() {
  const m = useMessage();
  const admin = useUserAdmin();
  const [view, setView] = useState<View>({ kind: 'list' });
  return (
    <Section title={m('modules.common.users')}>
      {admin === undefined ? (
        <p role="status">{m('modules.common.loading')}</p>
      ) : admin === null ? (
        <Alert type="info" message={m('modules.common.unavailable')} />
      ) : view.kind === 'invite' ? (
        <InviteForm admin={admin} close={() => setView({ kind: 'list' })} />
      ) : view.kind === 'record' ? (
        <UserRecordView admin={admin} name={view.name} back={() => setView({ kind: 'list' })} />
      ) : (
        <UserList
          admin={admin}
          invite={() => setView({ kind: 'invite' })}
          open={(name) => setView({ kind: 'record', name })}
        />
      )}
    </Section>
  );
}

function Status({ enabled }: { enabled: boolean }) {
  const m = useMessage();
  return (
    <span className="users-status" data-enabled={enabled}>
      {enabled ? m('modules.users.statusActive') : m('modules.users.statusDisabled')}
    </span>
  );
}

function UserList({
  admin,
  invite,
  open,
}: {
  admin: UserAdminClient;
  invite: () => void;
  open: (name: string) => void;
}) {
  const m = useMessage();
  const [start, setStart] = useState(0);
  const load = useCallback(
    (signal: AbortSignal) => admin.listUsers({ start }, { signal }),
    [admin, start],
  );
  const read = useRead(load, String(start));
  return (
    <div className="module-stack">
      <Button type="primary" className="users-primary" onClick={invite}>
        {m('modules.users.invite')}
      </Button>
      <ResourceView state={read.state} retry={read.refresh}>
        {({ users, hasNext }) =>
          users.length === 0 && start === 0 ? (
            <p>{m('modules.users.noUsers')}</p>
          ) : (
            <>
              <ul className="module-records" aria-label={m('modules.users.userList')}>
                {users.map((user) => (
                  <li key={user.name}>
                    <button type="button" className="users-row" onClick={() => open(user.name)}>
                      <span className="users-name">{user.fullName}</span>
                      <span className="users-email">{user.name}</span>
                      <Status enabled={user.enabled} />
                    </button>
                  </li>
                ))}
              </ul>
              {(hasNext || start > 0) && (
                <Pager
                  label={m('modules.users.userList')}
                  start={start}
                  hasNext={hasNext}
                  change={setStart}
                />
              )}
            </>
          )
        }
      </ResourceView>
    </div>
  );
}

/**
 * One-shot request with its own abort. The invitation preview only reads.
 * `cancel` drops the current request, so a stale answer never lands and a new one can start.
 */
function useRequest() {
  const controller = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => () => controller.current?.abort(), []);
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setPending(false);
  }
  async function run<T>(action: (signal: AbortSignal) => Promise<T>) {
    if (controller.current) return { ok: false as const, error: undefined };
    const current = new AbortController();
    controller.current = current;
    setPending(true);
    try {
      const value = await action(current.signal);
      // A request cancelled by an edit may still answer. Its value belongs to the old form.
      if (current.signal.aborted) return { ok: false as const, error: undefined };
      return { ok: true as const, value };
    } catch (error) {
      return { ok: false as const, error: current.signal.aborted ? undefined : error };
    } finally {
      if (!current.signal.aborted) {
        controller.current = null;
        setPending(false);
      }
    }
  }
  return { pending, run, cancel };
}

/** The name the confirmation shows. Empty when the form has no name. */
const fullName = (input: InviteInput) =>
  [input.firstName, input.lastName].filter(Boolean).join(' ');

function InviteForm({ admin, close }: { admin: UserAdminClient; close: () => void }) {
  const env = useModule();
  const format = useFormat();
  const m = useMessage();
  const id = useId();
  const [input, setInput] = useState<InviteInput>({
    email: '',
    firstName: '',
    lastName: '',
    pronunciation: '',
  });
  const [emailError, setEmailError] = useState<string>();
  const [preview, setPreview] = useState<{ input: InviteInput; value: InvitePreview }>();
  const [previewError, setPreviewError] = useState<FailureKind | 'serviceDown'>();
  const request = useRequest();
  // One write per preview. A new preview needs a new form (G-98, approval digest).
  const send = useMutation();
  const nameOrder = resolvePersonNameOrder({
    nameOrder: env?.nameOrder,
    region: env?.countryCode !== undefined ? env.countryCode : format.countryCode,
    language: env?.locale ?? format.language,
  });

  async function submit() {
    const email = normalizeEmailInput(input.email);
    if (!isValidEmail(email)) {
      setEmailError(m('modules.users.emailInvalid'));
      return;
    }
    setEmailError(undefined);
    setPreviewError(undefined);
    const pronunciation = (input.pronunciation ?? '').trim();
    const clean: InviteInput = {
      email,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      ...(pronunciation ? { pronunciation } : {}),
    };
    const result = await request.run((signal) => admin.previewInvite(clean, { signal }));
    if (result.ok) setPreview({ input: clean, value: result.value });
    else if (result.error !== undefined) {
      const kind = failureKind(result.error);
      if (kind === 'requestRejected') setEmailError(m('modules.users.emailInvalid'));
      // The server has no invitation service (503, AJA-3611). Reading again does not help.
      else if (isServiceDown(result.error)) setPreviewError('serviceDown');
      else setPreviewError(kind);
    }
  }

  // Every edit makes the old preview, its pending answer and its error stale (CW-P69).
  const change = (field: keyof InviteInput) => (event: { target: { value: string } }) => {
    setInput((value) => ({ ...value, [field]: event.target.value }));
    request.cancel();
    setPreview(undefined);
    setPreviewError(undefined);
    setEmailError(undefined);
  };

  if (send.state.status === 'success')
    return (
      <div className="module-stack">
        <Alert type="success" role="status" message={m('modules.users.inviteSent')} />
        <p>{m('modules.users.inviteAfter')}</p>
        <Button className="users-primary" onClick={close}>
          {m('modules.users.backToList')}
        </Button>
      </div>
    );

  return (
    <div className="module-stack">
      <Button type="text" className="users-back" onClick={close}>
        ‹ {m('modules.users.inviteCancel')}
      </Button>
      <h3 className="users-title">{m('modules.users.inviteTitle')}</h3>
      <p>{m('modules.users.inviteNote')}</p>
      <form
        className="module-stack module-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={`${id}-email`}>{m('modules.users.email')}</label>
        <Input
          id={`${id}-email`}
          type="text"
          inputMode="email"
          autoComplete="off"
          maxLength={254}
          value={input.email}
          status={emailError ? 'error' : ''}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? `${id}-email-error` : undefined}
          onChange={change('email')}
        />
        {emailError && (
          <p id={`${id}-email-error`} className="users-field-error" role="alert">
            {emailError}
          </p>
        )}
        {(nameOrder === 'family_first'
          ? (['lastName', 'firstName'] as const)
          : (['firstName', 'lastName'] as const)
        ).map((part) => {
          const fieldId = part === 'firstName' ? `${id}-first` : `${id}-last`;
          const fieldLabel =
            part === 'firstName' ? m('modules.users.firstName') : m('modules.users.lastName');
          return (
            <div key={part} className="module-stack">
              <label htmlFor={fieldId}>{fieldLabel}</label>
              <Input id={fieldId} maxLength={150} value={input[part]} onChange={change(part)} />
            </div>
          );
        })}
        <label htmlFor={`${id}-pronunciation`}>{m('modules.users.pronunciation')}</label>
        <Input
          id={`${id}-pronunciation`}
          maxLength={150}
          value={input.pronunciation ?? ''}
          onChange={change('pronunciation')}
        />
        {previewError && (
          <Alert
            type="error"
            role="alert"
            message={
              previewError === 'serviceDown'
                ? m('modules.users.inviteUnavailable')
                : previewError === 'conflict'
                  ? m('modules.users.userExists')
                  : m(`modules.common.${previewError}`)
            }
          />
        )}
        {!preview && (
          <Button
            type="primary"
            htmlType="submit"
            className="users-primary"
            loading={request.pending}
          >
            {m('modules.users.inviteSend')}
          </Button>
        )}
      </form>
      {preview && (
        <div className="module-stack module-review">
          <p>{m('modules.users.inviteRecipient', { email: preview.input.email })}</p>
          {fullName(preview.input) && (
            <p>{m('modules.users.inviteRecipientName', { name: fullName(preview.input) })}</p>
          )}
          <p>{m('modules.users.invitePreview')}</p>
          <ul>
            {preview.value.operations.map((item, index) => (
              <li key={`${item.operation}-${index}`}>
                {item.operation}
                {item.target ? `: ${item.target}` : ''}
              </li>
            ))}
          </ul>
          {send.state.status === 'error' && (
            <Alert
              type="error"
              role="alert"
              message={
                // The preview passed, then identity-sync stopped (503, AJA-3680).
                send.state.code === SERVICE_DOWN
                  ? m('modules.users.inviteUnavailable')
                  : send.state.error === 'conflict'
                    ? m('modules.users.inviteChanged')
                    : m(`modules.common.${send.state.error}`)
              }
            />
          )}
          {send.state.status !== 'error' && (
            <Button
              type="primary"
              className="users-primary"
              loading={send.state.status === 'pending'}
              onClick={() =>
                void send.run((signal) =>
                  admin.sendInvite(preview.input, preview.value.digest, { signal }),
                )
              }
            >
              {m('modules.users.inviteConfirm')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function UserRecordView({
  admin,
  name,
  back,
}: {
  admin: UserAdminClient;
  name: string;
  back: () => void;
}) {
  const env = useModule();
  const m = useMessage();
  const load = useCallback((signal: AbortSignal) => admin.getUser(name, { signal }), [admin, name]);
  const read = useRead(load, name);
  // The answer of the assignment. The record read may hide the profile (permission level 1).
  const [assigned, setAssigned] = useState<{ roleProfiles: string[]; roles: string[] }>();
  const [changing, setChanging] = useState(false);
  const self = env?.user === name;
  return (
    <div className="module-stack">
      <Button type="text" className="users-back" onClick={back}>
        ‹ {m('modules.users.backToUsers')}
      </Button>
      <ResourceView state={read.state} retry={read.refresh}>
        {(loaded) => {
          const record: UserRecord = assigned ? { ...loaded, ...assigned } : loaded;
          return (
            <div className="module-stack">
              <h3 className="users-title">{record.fullName}</h3>
              <p className="users-email">{record.name}</p>
              <Status enabled={record.enabled} />
              {record.lastLogin && (
                <p>
                  {m('modules.users.lastLogin')}: <DateValue value={record.lastLogin} />
                </p>
              )}
              {assigned && (
                <Alert
                  type="success"
                  role="status"
                  message={m('modules.users.roleProfileAssigned')}
                />
              )}
              <h4 className="users-subtitle">{m('modules.users.roleProfile')}</h4>
              {record.roleProfiles === undefined ? (
                <p>{m('modules.users.roleProfileHidden')}</p>
              ) : (
                <p>
                  {record.roleProfiles.length
                    ? record.roleProfiles.join(', ')
                    : m('modules.users.noRoleProfile')}
                </p>
              )}
              <Button
                className="users-primary"
                disabled={self}
                aria-describedby={self ? `${name}-self` : undefined}
                onClick={() => setChanging(true)}
              >
                {m('modules.users.roleProfileChange')}
              </Button>
              {self && <p id={`${name}-self`}>{m('modules.users.roleProfileSelf')}</p>}
              {record.roles && (
                <>
                  <h4 className="users-subtitle">{m('modules.users.profileRoles')}</h4>
                  <RoleList roles={record.roles} />
                </>
              )}
              {changing && !self && (
                <RoleProfileDialog
                  admin={admin}
                  user={record}
                  close={() => setChanging(false)}
                  done={(result) => {
                    setAssigned(result);
                    setChanging(false);
                  }}
                />
              )}
            </div>
          );
        }}
      </ResourceView>
    </div>
  );
}
