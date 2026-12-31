import { Alert, Button, Select } from 'antd';
import { PlainInput as Input } from '@/components/controls';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '@/api';
import type {
  ConnectionCheck,
  ProviderCatalog,
  ProviderDefinition,
  ProviderFieldDefinition,
  SavedConnection,
} from '@/api/provider-client';
import { useModule } from '../context';
import { useRead, type Resource } from '../data';
import { useMessage } from '@/app/locale';
import type { AiConnectionListing } from '../runtime';
import { DateValue, ModuleFrame, ResourceView, Section } from '../shared';
import { useProviderCopy } from './messages';
import {
  NEW_ACCOUNT,
  accountsFor,
  buildConnectionInput,
  checkFailureKey,
  joinConnections,
  saveFailureKey,
  statusKey,
  withoutSecrets,
  type RowStatus,
} from './model';
import './ai-providers.css';

type CheckState =
  | { phase: 'pending' }
  | { phase: 'done'; status: RowStatus; checkedAt: string }
  | { phase: 'error'; key: ReturnType<typeof checkFailureKey> };

type SaveKey = ReturnType<typeof saveFailureKey>;
type SaveCopyKey = Extract<SaveKey, `save${string}`>;
const isSaveCopyKey = (key: SaveKey): key is SaveCopyKey => key.startsWith('save');

/** Converts a Frappe datetime (`2026-11-20 09:05:00`) to a format every browser can parse. */
const isoDateTime = (value: string | null) => (value ? value.replace(' ', 'T') : value);

/** Manages live checks. Results are kept by connection name and survive a list refresh. */
function useChecks() {
  const env = useModule();
  const [checks, setChecks] = useState<Record<string, CheckState>>({});
  const load = env?.client?.aiProviders;
  const run = useCallback(
    async (api: string) => {
      if (!load) return;
      setChecks((current) => ({ ...current, [api]: { phase: 'pending' } }));
      let next: CheckState;
      try {
        const result: ConnectionCheck = await (await load()).checkProviderConnection(api, {});
        next = { phase: 'done', status: result.status, checkedAt: result.checked_at };
      } catch (error) {
        next = { phase: 'error', key: checkFailureKey(error) };
      }
      setChecks((current) => ({ ...current, [api]: next }));
    },
    [load],
  );
  return { checks, run, available: Boolean(load) };
}

function CheckButton({
  state,
  onCheck,
  marker = false,
}: {
  state: CheckState | undefined;
  onCheck: () => void;
  /** The button in the record panel. The panel finds the focus target by this marker. */
  marker?: boolean;
}) {
  const p = useProviderCopy();
  const pending = state?.phase === 'pending';
  return (
    <Button
      loading={pending}
      aria-busy={pending}
      onClick={pending ? undefined : onCheck}
      {...(marker ? { 'data-check': '' } : {})}
    >
      {pending ? p.checking : p.check}
    </Button>
  );
}

/** Plain message for a check result. A quota note sits next to "Connected". */
function CheckResult({ state }: { state: CheckState | undefined }) {
  const p = useProviderCopy();
  const m = useMessage();
  if (!state || state.phase === 'pending') return null;
  let body: ReactNode;
  if (state.phase === 'error') {
    const message =
      state.key === 'tooFrequent' || state.key === 'checkFailed'
        ? p[state.key]
        : m(`modules.common.${state.key}`);
    body = <Alert type="warning" message={message} />;
  } else if (state.status === 'connected') {
    body = <Alert type="success" message={p.connected} description={p.connectedNote} />;
  } else {
    body = <Alert type="error" message={p[statusKey(state.status)]} />;
  }
  return (
    <div role="status" aria-label={p.resultLabel}>
      {body}
    </div>
  );
}

function ConnectionList({
  listing,
  checks,
  onCheck,
  canCheck,
  resultShownElsewhere,
}: {
  listing: AiConnectionListing;
  checks: Record<string, CheckState>;
  onCheck: (api: string) => void;
  canCheck: boolean;
  /** This connection's result shows in the record panel. The list does not repeat the message. */
  resultShownElsewhere: string | undefined;
}) {
  const p = useProviderCopy();
  const rows = joinConnections(listing.apis, listing.accounts, listing.providers);
  if (rows.length === 0) return <p>{p.noConnections}</p>;
  return (
    <ul className="module-records" aria-label={p.connections}>
      {rows.map((row) => {
        const state = checks[row.name];
        const status = state?.phase === 'done' ? state.status : row.status;
        const checkedAt = state?.phase === 'done' ? state.checkedAt : row.checkedAt;
        return (
          <li key={row.name} className="module-stack ai-provider-row">
            <div className="module-record">
              <div className="module-stack">
                <p className="ai-provider-name">{row.apiName}</p>
                <dl className="ai-provider-facts">
                  <div>
                    <dt>{p.providerColumn}</dt>
                    <dd>{row.provider ?? p.unknownProvider}</dd>
                  </div>
                  <div>
                    <dt>{p.accountColumn}</dt>
                    <dd>{row.account}</dd>
                  </div>
                  <div>
                    <dt>{p.status}</dt>
                    <dd>{p[statusKey(status)]}</dd>
                  </div>
                  <div>
                    <dt>{p.checkedAt}</dt>
                    <dd>
                      {checkedAt ? <DateValue value={isoDateTime(checkedAt)} /> : p.neverChecked}
                    </dd>
                  </div>
                </dl>
              </div>
              {canCheck && <CheckButton state={state} onCheck={() => onCheck(row.name)} />}
            </div>
            {row.name !== resultShownElsewhere && <CheckResult state={state} />}
          </li>
        );
      })}
    </ul>
  );
}

interface FieldProps {
  id: string;
  field: ProviderFieldDefinition;
  value: string;
  invalid: boolean;
  /** Locks the field while a save is pending. The value stays readable (not `disabled`). */
  locked: boolean;
  onChange: (value: string) => void;
}

/** Renders one field by its defined type. A secret field is masked and not saved by the browser. */
function SchemaField({ id, field, value, invalid, locked, onChange }: FieldProps) {
  const p = useProviderCopy();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const common = {
    id,
    value,
    required: field.required,
    readOnly: locked,
    ...(invalid ? { status: 'error' as const } : {}),
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? `${hintId} ${errorId}` : hintId,
    maxLength: 4096,
    onChange: (event: { target: { value: string } }) => {
      if (!locked) onChange(event.target.value);
    },
  };
  return (
    <div className="module-stack ai-provider-field">
      <label htmlFor={id}>
        {field.label}{' '}
        <span className="ai-provider-muted">({field.required ? p.required : p.optional})</span>
      </label>
      {field.kind === 'secret' ? (
        <Input.Password {...common} autoComplete="new-password" spellCheck={false} />
      ) : (
        <Input
          {...common}
          type={field.kind === 'url' ? 'url' : 'text'}
          inputMode={field.kind === 'url' ? 'url' : undefined}
          autoComplete="off"
          spellCheck={false}
        />
      )}
      <p id={hintId} className="ai-provider-muted">
        {field.description}
        {field.kind === 'secret' ? ` ${p.secretNote}` : ''}
      </p>
      {invalid && (
        <p id={errorId} className="ai-provider-error">
          {p.fieldInvalid}
        </p>
      )}
    </div>
  );
}

/** Which connection, provider and account a save belongs to. No secret is kept here. */
export interface SaveTarget {
  connection: string;
  provider: string;
  account: string;
}

/** Names the connection, provider and account of one save request. */
function SaveTargetFacts({ target }: { target: SaveTarget }) {
  const p = useProviderCopy();
  return (
    <dl className="ai-provider-facts">
      <div>
        <dt>{p.connectionName}</dt>
        <dd>{target.connection}</dd>
      </div>
      <div>
        <dt>{p.providerColumn}</dt>
        <dd>{target.provider}</dd>
      </div>
      <div>
        <dt>{p.accountColumn}</dt>
        <dd>{target.account}</dd>
      </div>
    </dl>
  );
}

interface FormProps {
  catalog: ProviderCatalog;
  listing: Resource<AiConnectionListing>;
  onSaved: (saved: SavedConnection, target: SaveTarget) => void;
  /** The result is unknown or there is a conflict. The page re-reads the connection list. */
  onUncertain: () => void;
}

/** The "API ekle" form. Fields are rendered from the selected provider's definition. */
function ConnectionForm({ catalog, listing, onSaved, onUncertain }: FormProps) {
  const env = useModule();
  const p = useProviderCopy();
  const m = useMessage();
  const id = useId();
  const [category, setCategory] = useState<string>();
  const [providerId, setProviderId] = useState<string>();
  const [account, setAccount] = useState(NEW_ACCOUNT);
  const [accountName, setAccountName] = useState('');
  const [apiName, setApiName] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  // Guards against a second submit before React re-renders with `saving`.
  const inFlight = useRef(false);
  // The save that is pending, or whose outcome the failure message describes.
  const [target, setTarget] = useState<SaveTarget>();
  const [failure, setFailure] = useState<ReactNode>();

  const providers = catalog.providers.filter((item) => item.category === category);
  const provider: ProviderDefinition | undefined = providers.find((item) => item.id === providerId);
  const accounts =
    provider && listing.status === 'ready'
      ? accountsFor(provider.id, listing.data.accounts, listing.data.providers)
      : [];
  const isNew = account === NEW_ACCOUNT;
  // While a save is pending the pickers stay readable but cannot open or change.
  const lockSelect = saving ? { open: false } : {};

  const reset = (nextProvider: string | undefined) => {
    if (saving) return;
    setTarget(undefined);
    setProviderId(nextProvider);
    setAccount(NEW_ACCOUNT);
    setValues({});
    setInvalid(new Set());
    setFailure(undefined);
  };

  const commonValue = (name: string) =>
    name === 'account_name' ? accountName : name === 'api_name' ? apiName : '';
  const setCommon = (name: string, value: string) => {
    if (name === 'account_name') setAccountName(value);
    if (name === 'api_name') setApiName(value);
  };
  const visibleCommon = (provider?.common_fields ?? []).filter(
    (field) => (field.name === 'account_name' && isNew) || field.name === 'api_name',
  );
  const visibleFields = (provider?.fields ?? []).filter(
    (field) => isNew || field.scope !== 'account',
  );

  async function submit() {
    const load = env?.client?.aiProviders;
    if (!provider || !load || inFlight.current) return;
    const missing = new Set<string>();
    for (const field of visibleCommon)
      if (field.required && commonValue(field.name).trim() === '') missing.add(field.name);
    for (const field of visibleFields)
      if (field.required && (values[field.name] ?? '').trim() === '') missing.add(field.name);
    setInvalid(missing);
    setTarget(undefined);
    if (missing.size > 0) {
      setFailure(p.formInvalid);
      return;
    }
    // The draft is frozen into this request. The fields stay locked until the answer.
    const draft = { account, accountName, apiName, values };
    const pending: SaveTarget = {
      connection: apiName.trim(),
      provider: provider.label,
      account: isNew
        ? accountName.trim()
        : (accounts.find((item) => item.name === account)?.label ?? account),
    };
    inFlight.current = true;
    setSaving(true);
    setTarget(pending);
    setFailure(undefined);
    let providers;
    try {
      providers = await load();
    } catch {
      // The request was never sent. The result is not unknown.
      setTarget(undefined);
      setFailure(p.loadFailed);
      inFlight.current = false;
      setSaving(false);
      return;
    }
    try {
      const saved = await providers.saveProviderConnection(
        buildConnectionInput(provider, draft),
        {},
      );
      // From this point on the secret is not kept in state.
      setValues({});
      onSaved(saved, pending);
    } catch (error) {
      if (error instanceof ApiError && error.fields && error.fields.length > 0) {
        setInvalid(new Set(error.fields));
        setTarget(undefined);
        setFailure(p.formInvalid);
      } else {
        const key = saveFailureKey(error);
        setFailure(isSaveCopyKey(key) ? p[key] : m(`modules.common.${key}`));
        // If the result is unknown, the record may have been written. The secret leaves the form.
        // The secret field is required. No second save request goes out until the admin re-enters
        // the secret.
        if (key === 'saveUncertain') setValues((current) => withoutSecrets(current, provider));
        if (key === 'saveUncertain' || key === 'saveConflict') onUncertain();
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      className="module-stack ai-provider-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="module-stack ai-provider-field">
        <label htmlFor={`${id}-category`}>{p.category}</label>
        <Select<string>
          id={`${id}-category`}
          value={category ?? null}
          placeholder={p.categoryPlaceholder}
          {...lockSelect}
          onChange={(value) => {
            if (saving) return;
            setCategory(value);
            reset(undefined);
          }}
          options={catalog.categories.map((item) => ({ value: item.id, label: item.label }))}
        />
      </div>
      {category && (
        <div className="module-stack ai-provider-field">
          <label htmlFor={`${id}-provider`}>{p.provider}</label>
          <Select<string>
            id={`${id}-provider`}
            value={providerId ?? null}
            placeholder={p.providerPlaceholder}
            {...lockSelect}
            onChange={reset}
            options={providers.map((item) => ({ value: item.id, label: item.label }))}
          />
          {provider && <p className="ai-provider-muted">{provider.description}</p>}
        </div>
      )}
      {provider && (
        <>
          <div className="module-stack ai-provider-field">
            <label htmlFor={`${id}-account`}>{p.account}</label>
            <Select<string>
              id={`${id}-account`}
              value={account}
              {...lockSelect}
              {...(invalid.has('account')
                ? {
                    status: 'error' as const,
                    'aria-invalid': true,
                    'aria-describedby': `${id}-account-error`,
                  }
                : {})}
              onChange={(value) => {
                if (saving) return;
                setTarget(undefined);
                setAccount(value);
                setInvalid(new Set());
              }}
              options={[
                { value: NEW_ACCOUNT, label: p.newAccount },
                ...accounts.map((item) => ({ value: item.name, label: item.label })),
              ]}
            />
            {invalid.has('account') && (
              <p id={`${id}-account-error`} className="ai-provider-error">
                {p.fieldInvalid}
              </p>
            )}
            {!isNew && <p className="ai-provider-muted">{p.existingAccountNote}</p>}
          </div>
          {visibleCommon.map((field) => (
            <SchemaField
              key={field.name}
              id={`${id}-common-${field.name}`}
              field={field}
              value={commonValue(field.name)}
              invalid={invalid.has(field.name)}
              locked={saving}
              onChange={(value) => setCommon(field.name, value)}
            />
          ))}
          {visibleFields.map((field) => (
            <SchemaField
              key={field.name}
              id={`${id}-field-${field.name}`}
              field={field}
              value={values[field.name] ?? ''}
              invalid={invalid.has(field.name) || invalid.has('fields')}
              locked={saving}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
            />
          ))}
          {saving && target && (
            <div role="status" aria-label={p.saveStatusLabel}>
              {/* The wrapper is the live region; the inner alert must not announce twice. */}
              <Alert
                role="none"
                type="info"
                message={p.savingNote}
                description={<SaveTargetFacts target={target} />}
              />
            </div>
          )}
          {failure && (
            <Alert
              role="alert"
              type="error"
              message={failure}
              {...(target ? { description: <SaveTargetFacts target={target} /> } : {})}
            />
          )}
          <div className="module-actions">
            <Button htmlType="submit" type="primary" loading={saving} aria-busy={saving}>
              {saving ? p.saving : p.save}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

/** Summary of the saved connection. The secret is not here. "Test connection" is a later step. */
export function SavedPanel({
  target,
  state,
  onCheck,
  canCheck,
}: {
  target: SaveTarget;
  state: CheckState | undefined;
  onCheck: () => void;
  canCheck: boolean;
}) {
  const p = useProviderCopy();
  const panel = useRef<HTMLDivElement>(null);
  // Focus must not be lost when the form goes: it moves to the "Test connection" button, or
  // to the panel if there is no button.
  // This is a programmatic focus move; if keyboard mode is on, the visible indicator stays.
  useEffect(() => {
    const target = panel.current?.querySelector<HTMLElement>('[data-check]') ?? panel.current;
    target?.focus();
  }, []);
  return (
    <div className="module-stack" ref={panel} tabIndex={-1}>
      <div role="status" aria-label={p.saveResultLabel}>
        <Alert
          role="none"
          type="success"
          message={p.saved}
          description={<SaveTargetFacts target={target} />}
        />
      </div>
      {/* The check is a separate step with its own message. */}
      {!state && <p>{p.notCheckedYet}</p>}
      {canCheck && (
        <div className="module-actions">
          <CheckButton state={state} onCheck={onCheck} marker />
        </div>
      )}
      <CheckResult state={state} />
    </div>
  );
}

export default function AiProvidersPage() {
  const env = useModule();
  const p = useProviderCopy();
  // The provider client is in a separate chunk. The first read loads it; the browser downloads
  // the chunk once.
  const load = env?.client?.aiProviders;
  // Without an endpoint `useRead` never calls the loader; the rejection exists only for the type.
  const client = useCallback(
    () => (load ? load() : Promise.reject(new Error('unavailable'))),
    [load],
  );
  const loadCatalog = useCallback(
    async (signal: AbortSignal) => (await client()).listProviderCatalog({ signal }),
    [client],
  );
  const loadConnections = useCallback(
    async (signal: AbortSignal) => (await client()).listAiConnections({ signal }),
    [client],
  );
  const catalog = useRead(load ? loadCatalog : null, 'catalog');
  const connections = useRead(load ? loadConnections : null, 'connections');
  const { checks, run, available } = useChecks();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<{ api: string; target: SaveTarget }>();
  const [formKey, setFormKey] = useState(0);
  // The form instance whose answers may still change the screen. Closing the form retires it.
  const activeForm = useRef(0);
  // When the form closes, focus returns to the "API ekle" button (programmatic return focus).
  const returnFocus = useRef(false);
  const focusAdd = useCallback((node: HTMLButtonElement | null) => {
    if (node && returnFocus.current) {
      returnFocus.current = false;
      node.focus();
    }
  }, []);

  const closeForm = () => {
    returnFocus.current = true;
    activeForm.current += 1;
    setOpen(false);
    setSaved(undefined);
    setFormKey((value) => value + 1);
  };

  // Captured at render: the form rendered now belongs to this generation.
  const formOwner = activeForm.current;
  let adder: ReactNode;
  if (catalog.state.status === 'error' && catalog.state.error === 'forbidden') {
    adder = <Alert type="info" message={p.catalogForbidden} />;
  } else {
    adder = (
      <ResourceView state={catalog.state} retry={catalog.refresh}>
        {(data) =>
          !open ? (
            <div className="module-actions">
              <Button type="primary" ref={focusAdd} onClick={() => setOpen(true)}>
                {p.add}
              </Button>
            </div>
          ) : (
            <Section title={p.formTitle}>
              {saved ? (
                <SavedPanel
                  target={saved.target}
                  state={checks[saved.api]}
                  canCheck={available}
                  onCheck={() => void run(saved.api)}
                />
              ) : (
                <ConnectionForm
                  key={formKey}
                  catalog={data}
                  listing={connections.state}
                  onSaved={(result, target) => {
                    // The list always shows the written record. A retired form's answer does not
                    // replace the new draft or look like its success.
                    connections.refresh();
                    if (formOwner === activeForm.current) setSaved({ api: result.api, target });
                  }}
                  onUncertain={connections.refresh}
                />
              )}
              <div className="module-actions">
                <Button onClick={closeForm}>{p.closeForm}</Button>
              </div>
            </Section>
          )
        }
      </ResourceView>
    );
  }

  return (
    <ModuleFrame title={p.title}>
      <p>{p.intro}</p>
      {adder}
      <Section title={p.connections}>
        <ResourceView state={connections.state} retry={connections.refresh}>
          {(listing) => (
            <ConnectionList
              listing={listing}
              checks={checks}
              canCheck={available}
              onCheck={(api) => void run(api)}
              resultShownElsewhere={open ? saved?.api : undefined}
            />
          )}
        </ResourceView>
      </Section>
    </ModuleFrame>
  );
}
