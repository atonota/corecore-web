import { Alert, Button, Checkbox, ConfigProvider, Select, Switch, Tabs, theme } from 'antd';
import { PlainInput as Input } from '@/components/controls';
import { useCallback, useId, useRef, useState, type ReactNode } from 'react';

import { ActionDialog } from '@/components/dialog';
import { useModule } from '../context';
import { failureKind, type FailureKind, useMutation, useRead } from '../data';
import { useMessage } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';
import type { AdminClient } from '../runtime';
import {
  SCOPES,
  parseAccessRules,
  parseRoles,
  parseUserPermissions,
  type Scope,
  type UserPermissionEntry,
} from './contracts';
import { AdminResource } from './shared';
import './admin.css';

const RULE_OPERATIONS = ['read', 'write', 'create', 'delete', 'submit', 'cancel'] as const;

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="module-stack">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

function UserPermissionForm({
  admin,
  close,
  saved,
}: {
  admin: AdminClient;
  close: () => void;
  saved: () => void;
}) {
  const m = useMessage();
  const names = useDisplayNames();
  const id = useId();
  const write = useMutation();
  const [user, setUser] = useState('');
  const [allow, setAllow] = useState('');
  const [forValue, setForValue] = useState('');
  const [applyAll, setApplyAll] = useState(true);
  const [applicableFor, setApplicableFor] = useState('');
  const [hideDescendants, setHideDescendants] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const ready =
    user.trim() && allow.trim() && forValue.trim() && (applyAll || applicableFor.trim());
  return (
    <form
      className="module-stack module-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void write
          .run((signal) =>
            admin.createUserPermission(
              {
                user: user.trim(),
                allow: names.find(allow),
                for_value: forValue.trim(),
                apply_to_all_doctypes: applyAll ? 1 : 0,
                ...(applyAll ? {} : { applicable_for: names.find(applicableFor) }),
                hide_descendants: hideDescendants ? 1 : 0,
                is_default: isDefault ? 1 : 0,
              },
              { signal },
            ),
          )
          .then((result) => {
            if (result !== undefined) saved();
          });
      }}
    >
      <Field id={`${id}-user`} label={m('modules.common.userField')}>
        <Input
          id={`${id}-user`}
          required
          maxLength={140}
          value={user}
          onChange={(event) => setUser(event.target.value)}
        />
      </Field>
      <Field id={`${id}-allow`} label={m('modules.common.doctype')}>
        <Input
          id={`${id}-allow`}
          required
          maxLength={140}
          value={allow}
          onChange={(event) => setAllow(event.target.value)}
        />
      </Field>
      <Field id={`${id}-value`} label={m('modules.common.permissionValue')}>
        <Input
          id={`${id}-value`}
          required
          maxLength={140}
          value={forValue}
          onChange={(event) => setForValue(event.target.value)}
        />
      </Field>
      <div className="admin-switch">
        <Switch id={`${id}-all`} checked={applyAll} onChange={setApplyAll} />
        <label htmlFor={`${id}-all`}>{m('modules.common.applyAll')}</label>
      </div>
      {!applyAll && (
        <Field id={`${id}-for`} label={m('modules.common.applicableFor')}>
          <Input
            id={`${id}-for`}
            required
            maxLength={140}
            value={applicableFor}
            onChange={(event) => setApplicableFor(event.target.value)}
          />
        </Field>
      )}
      <div className="admin-switch">
        <Switch id={`${id}-hide`} checked={hideDescendants} onChange={setHideDescendants} />
        <label htmlFor={`${id}-hide`}>{m('modules.common.hideDescendants')}</label>
      </div>
      <div className="admin-switch">
        <Switch id={`${id}-default`} checked={isDefault} onChange={setIsDefault} />
        <label htmlFor={`${id}-default`}>{m('modules.common.isDefault')}</label>
      </div>
      {write.state.status === 'error' && (
        <Alert
          role="alert"
          type="error"
          message={
            // Frappe refuses a second copy of the same permission with 409 (AJA-3611).
            write.state.code === 'DuplicateEntryError'
              ? m('modules.common.userPermissionExists')
              : m(`modules.common.${write.state.error}`)
          }
        />
      )}
      <div className="module-actions">
        <Button onClick={close}>{m('modules.common.formCancel')}</Button>
        <Button
          type="primary"
          htmlType="submit"
          disabled={!ready}
          loading={write.state.status === 'pending'}
        >
          {m('modules.common.savePermission')}
        </Button>
      </div>
    </form>
  );
}

function UserPermissions({ admin }: { admin: AdminClient }) {
  const m = useMessage();
  const names = useDisplayNames();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<UserPermissionEntry>();
  // Only an explicit confirmation may delete. The synchronous lock also covers two
  // events before React commits the disabled button. ModuleProvider scopes it to the account.
  const requests = useRef(new Map<string, 'pending' | FailureKind>());
  const [results, setResults] = useState(new Map<string, 'pending' | FailureKind>());
  const pending = removing !== undefined && results.get(removing.name) === 'pending';
  const load = useCallback(
    async (signal: AbortSignal) =>
      parseUserPermissions(await admin.listUserPermissions({ signal })),
    [admin],
  );
  const read = useRead(load, 'user-permissions');
  async function remove() {
    if (!removing || requests.current.get(removing.name) === 'pending') return;
    const { name } = removing;
    requests.current.set(name, 'pending');
    setResults(new Map(requests.current));
    try {
      await admin.deleteUserPermission(name, {});
      requests.current.delete(name);
    } catch (error) {
      requests.current.set(name, failureKind(error, true));
    }
    setResults(new Map(requests.current));
    setRemoving((current) => (current === removing ? undefined : current));
    // Refresh on lost replies too. Only rows returned by the new read can be confirmed again.
    read.refresh();
  }
  return (
    <div className="module-stack">
      <div className="module-actions">
        <Button type="primary" onClick={() => setAdding(true)}>
          {m('modules.common.addPermission')}
        </Button>
      </div>
      <AdminResource state={read.state} retry={read.refresh}>
        {(list) =>
          list.length === 0 ? (
            <p>{m('modules.common.userPermissionsEmpty')}</p>
          ) : (
            <ul className="module-records">
              {list.map((entry) => {
                const result = results.get(entry.name);
                return (
                  <li key={entry.name} className="module-record">
                    <div>
                      <p>{entry.user}</p>
                      <p>
                        {names.doctype(entry.allow)}: {names.record(entry.allow, entry.forValue)}
                      </p>
                      <p>
                        {entry.applicableFor
                          ? m('modules.common.onlyDoctype', {
                              doctype: names.doctype(entry.applicableFor),
                            })
                          : m('modules.common.allDoctypes')}
                      </p>
                      {result && result !== 'pending' && (
                        <Alert
                          role="alert"
                          type="warning"
                          message={m(
                            `modules.common.${result === 'uncertain' ? 'failed' : result}`,
                          )}
                        />
                      )}
                    </div>
                    <Button
                      danger
                      aria-disabled={result === 'pending'}
                      onClick={() => {
                        if (result !== 'pending') setRemoving(entry);
                      }}
                    >
                      {m('modules.common.remove')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )
        }
      </AdminResource>
      <ActionDialog
        open={adding}
        title={m('modules.common.addPermission')}
        destroyOnHidden
        onCancel={() => setAdding(false)}
      >
        <UserPermissionForm
          admin={admin}
          close={() => setAdding(false)}
          saved={() => {
            setAdding(false);
            read.refresh();
          }}
        />
      </ActionDialog>
      <ActionDialog
        open={removing !== undefined}
        title={m('modules.common.removePermission')}
        onCancel={() => setRemoving(undefined)}
        cancelLabel={m('modules.common.formCancel')}
        confirmLabel={m('modules.common.removePermission')}
        danger
        confirmButtonProps={{ disabled: pending }}
        onConfirm={() => void remove()}
      >
        {removing && (
          <p>
            {m('modules.common.removeConfirm', {
              user: removing.user,
              allow: names.doctype(removing.allow),
              value: names.record(removing.allow, removing.forValue),
            })}
          </p>
        )}
        <p role="status">{pending && m('modules.common.processing')}</p>
      </ActionDialog>
    </div>
  );
}

function AccessRuleForm({
  admin,
  close,
  saved,
}: {
  admin: AdminClient;
  close: () => void;
  saved: () => void;
}) {
  const m = useMessage();
  const names = useDisplayNames();
  const id = useId();
  const write = useMutation();
  const loadRoles = useCallback(
    async (signal: AbortSignal) => parseRoles(await admin.listRoles({ signal })),
    [admin],
  );
  const roles = useRead(loadRoles, 'rule-roles');
  const [title, setTitle] = useState('');
  const [active, setActive] = useState(true);
  const [documentType, setDocumentType] = useState('');
  const [role, setRole] = useState<string>();
  const [scope, setScope] = useState<Scope>();
  const [operations, setOperations] = useState<Set<string>>(new Set());
  const ready = title.trim() && documentType.trim() && role && scope;
  return (
    <form
      className="module-stack module-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void write
          .run((signal) =>
            admin.createAccessRule(
              {
                title: title.trim(),
                is_active: active ? 1 : 0,
                document_type: names.find(documentType),
                role,
                scope,
                ...Object.fromEntries(
                  RULE_OPERATIONS.map((operation) => [
                    `allow_${operation}`,
                    operations.has(operation) ? 1 : 0,
                  ]),
                ),
              },
              { signal },
            ),
          )
          .then((result) => {
            if (result !== undefined) saved();
          });
      }}
    >
      <Field id={`${id}-title`} label={m('modules.rule.title')}>
        <Input
          id={`${id}-title`}
          required
          maxLength={140}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <div className="admin-switch">
        <Switch id={`${id}-active`} checked={active} onChange={setActive} />
        <label htmlFor={`${id}-active`}>{m('modules.rule.active')}</label>
      </div>
      <Field id={`${id}-doctype`} label={m('modules.common.doctype')}>
        <Input
          id={`${id}-doctype`}
          required
          maxLength={140}
          value={documentType}
          onChange={(event) => setDocumentType(event.target.value)}
        />
      </Field>
      <Field id={`${id}-role`} label={m('modules.rule.roleField')}>
        <Select<string>
          id={`${id}-role`}
          value={role ?? null}
          onChange={setRole}
          loading={roles.state.status === 'loading'}
          options={
            roles.state.status === 'ready'
              ? names.roleOptions(roles.state.data.map((entry) => entry.name))
              : []
          }
        />
      </Field>
      <Field id={`${id}-scope`} label={m('modules.common.scope')}>
        <Select<Scope>
          id={`${id}-scope`}
          value={scope ?? null}
          onChange={setScope}
          options={SCOPES.map((value) => ({ value, label: m(`modules.common.${value}`) }))}
        />
      </Field>
      <fieldset className="admin-checks">
        <legend>{m('modules.common.allowedOperations')}</legend>
        {RULE_OPERATIONS.map((operation) => (
          <Checkbox
            key={operation}
            checked={operations.has(operation)}
            onChange={(event) =>
              setOperations((current) => {
                const next = new Set(current);
                if (event.target.checked) next.add(operation);
                else next.delete(operation);
                return next;
              })
            }
          >
            {m(`modules.common.${operation}`)}
          </Checkbox>
        ))}
      </fieldset>
      <section className="module-stack" aria-label={m('modules.common.preview')}>
        <h3>{m('modules.common.preview')}</h3>
        <p>{m('modules.common.previewUnavailable')}</p>
      </section>
      {write.state.status === 'error' && (
        <Alert role="alert" type="error" message={m(`modules.common.${write.state.error}`)} />
      )}
      <div className="module-actions">
        <Button onClick={close}>{m('modules.common.formCancel')}</Button>
        <Button
          type="primary"
          htmlType="submit"
          disabled={!ready}
          loading={write.state.status === 'pending'}
        >
          {m('modules.common.saveRule')}
        </Button>
      </div>
    </form>
  );
}

function AccessRules({ admin }: { admin: AdminClient }) {
  const m = useMessage();
  const names = useDisplayNames();
  const [adding, setAdding] = useState(false);
  const load = useCallback(
    async (signal: AbortSignal) => parseAccessRules(await admin.listAccessRules({ signal })),
    [admin],
  );
  const read = useRead(load, 'access-rules');
  return (
    <div className="module-stack">
      <div className="module-actions">
        <Button type="primary" onClick={() => setAdding(true)}>
          {m('modules.common.addRule')}
        </Button>
      </div>
      <AdminResource state={read.state} retry={read.refresh}>
        {(list) =>
          list.length === 0 ? (
            <p>{m('modules.common.rulesEmpty')}</p>
          ) : (
            <ul className="module-records">
              {list.map((rule) => (
                <li key={rule.name} className="module-record">
                  <div>
                    <p>{rule.title}</p>
                    <dl className="module-context">
                      <div>
                        <dt>{m('modules.common.doctype')}</dt>
                        <dd>{names.doctype(rule.documentType)}</dd>
                      </div>
                      <div>
                        <dt>{m('modules.rule.role')}</dt>
                        <dd>{names.role(rule.role)}</dd>
                      </div>
                      <div>
                        <dt>{m('modules.common.scope')}</dt>
                        <dd>{m(`modules.common.${rule.scope}`)}</dd>
                      </div>
                    </dl>
                    <p>{rule.active ? m('modules.common.active') : m('modules.common.inactive')}</p>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </AdminResource>
      <ActionDialog
        open={adding}
        title={m('modules.common.addRule')}
        destroyOnHidden
        onCancel={() => setAdding(false)}
      >
        <AccessRuleForm
          admin={admin}
          close={() => setAdding(false)}
          saved={() => {
            setAdding(false);
            read.refresh();
          }}
        />
      </ActionDialog>
    </div>
  );
}

/** The "User permissions and rules" section. It has two tabs. */
export default function PermissionsAndRules() {
  const env = useModule();
  const m = useMessage();
  const admin = env?.client?.admin;
  const { token } = theme.useToken();
  if (!admin) return <Alert type="info" message={m('modules.common.unavailable')} />;
  // antd writes the selected tab in the primary colour. In the light theme it does not reach 4.5:1.
  // The tab text uses the project's link colour (derived decision 2).
  const tabs = {
    itemSelectedColor: token.colorLink,
    itemActiveColor: token.colorLinkActive,
    itemHoverColor: token.colorLinkHover,
    inkBarColor: token.colorLink,
    // Both tabs stay in view on a 320 px screen, so antd does not add its overflow button.
    // antd puts that button inside the tab list, where assistive technology does not expect it.
    horizontalItemGutter: token.margin,
  };
  return (
    <ConfigProvider theme={{ components: { Tabs: tabs } }}>
      <Tabs
        items={[
          {
            key: 'permissions',
            label: m('modules.common.userPermissions'),
            children: <UserPermissions admin={admin} />,
          },
          {
            key: 'rules',
            label: m('modules.common.accessRules'),
            children: <AccessRules admin={admin} />,
          },
        ]}
      />
    </ConfigProvider>
  );
}
