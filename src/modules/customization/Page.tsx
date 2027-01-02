/**
 * Customisation page (G-97 part 2, AJA-2492, AJA-2534).
 * A tenant administrator adds fields to a document type, renames or hides fields,
 * and hides or reorders workspaces in the side menu.
 * The record layer (`RecordView`) renders the add-field form from the DocType schema.
 * Field label, visibility and menu changes go through server endpoints (AJA-2516).
 * Fields and workspaces locked by the server cannot be modified; see `model.ts`.
 */
import { Alert, Button, Checkbox, Select, Tag } from 'antd';
import {
  type CSSProperties,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { localeBundle, useMessage } from '@/app/locale';
import { typeMatches, useDisplayNames } from '@/shell/display-names';
import { ThemeModeContext } from '@/app/theme-mode';
import { PlainInput as Input } from '@/components/controls';
import { duration } from '@/design/motion';
import { danger } from '@/design/tokens';
import {
  RecordApiError,
  RecordView,
  type RecordDataAdapter,
  type RecordErrorCode,
  type RecordLocale,
} from '@/views/record';

import { useModule } from '../context';
import { failureKind, useRead, type FailureKind, type Resource } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { BlockEditor } from './BlockEditor';
import type { CustomizationClient, WorkspaceRow } from './client';
import { useCustomizationCopy, type CustomizationCopy } from './messages';
import {
  CUSTOM_FIELD_DOCTYPE,
  fieldRows,
  scopedCustomizationAdapter,
  type FieldRow,
} from './model';
import './customization.css';

type Panel = { kind: 'add' } | { kind: 'rename'; field: FieldRow };

/** Callback that writes or clears a notice; only the most recently started operation may publish one. */
type Notify = (notice: Notice | undefined) => void;

type Notice =
  | { kind: 'done'; text: keyof CustomizationCopy }
  | { kind: 'error'; error: FailureKind }
  | { kind: 'refused' };

/** Shows a dedicated, clear message when the server rejects a write with HTTP 403. */
function writeFailure(error: unknown): Notice {
  const kind = failureKind(error, true);
  return kind === 'forbidden' ? { kind: 'refused' } : { kind: 'error', error: kind };
}

const RECORD_FAILURES: Partial<Record<RecordErrorCode, FailureKind>> = {
  session_expired: 'expired',
  not_found: 'notFound',
  conflict: 'conflict',
  validation: 'requestRejected',
  rate_limited: 'rateLimited',
};

/** Maps a record-layer error from a closed add-field form to a page notice. */
function recordFailure(error: unknown): Notice {
  if (error instanceof RecordApiError) {
    if (error.code === 'unauthorized') return { kind: 'refused' };
    return { kind: 'error', error: RECORD_FAILURES[error.code] ?? 'uncertain' };
  }
  return writeFailure(error);
}

/** Loads the customisation client chunk on demand when this page opens. */
function useCustomizationClient() {
  const load = useModule()?.client?.customization;
  const read = useCallback(async () => {
    if (!load) throw new Error('unavailable');
    return load();
  }, [load]);
  return useRead<CustomizationClient>(load ? read : null, 'customization-client');
}

/**
 * Delays the button loading icon so short requests never leave Ant Design's spinner stuck closing.
 * Controls and double-click locks still take effect immediately (see AJA-2493).
 */
function spinner(on: boolean): boolean | { delay: number } {
  return on ? { delay: duration.slow } : false;
}

/** True when no page control currently holds focus. */
function isUnfocused(element: Element | null): boolean {
  return (
    !element ||
    element === document.body ||
    element === document.documentElement ||
    !element.isConnected
  );
}

/**
 * Returns focus to the button that opened a form after React unmounts the form.
 * Falls back to a secondary button if the opener unmounted (for example the "Add field" button).
 * Leaves focus in place when the user has already moved outside the closing form
 * (for example typing into the menu order input while a delayed save closes its form).
 */
function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  const pending = useRef<{
    target: HTMLElement | null;
    fallback?: { current: HTMLElement | null } | undefined;
  }>();
  useEffect(() => {
    const next = pending.current;
    if (!next) return;
    pending.current = undefined;
    if (!isUnfocused(document.activeElement)) return;
    if (next.target?.isConnected) next.target.focus();
    else if (next.fallback?.current?.isConnected) next.fallback.current.focus();
  });
  const remember = (trigger?: HTMLElement | null) => {
    pending.current = undefined;
    opener.current =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  };
  const restore = (
    fallback?: { current: HTMLElement | null },
    scope?: { current: HTMLElement | null },
  ) => {
    // Decide at close time before unmounting drops focus inside the form back to `document.body`.
    const active = document.activeElement;
    const elsewhere =
      active instanceof HTMLElement && !isUnfocused(active) && !scope?.current?.contains(active);
    if (elsewhere) {
      pending.current = undefined;
      return;
    }
    pending.current = { target: opener.current, fallback };
  };
  return { remember, restore };
}

/**
 * After a save reloads the list and re-renders row buttons, returns focus to the button
 * with the matching `data-return-focus` attribute once the list settles.
 */
function useFocusAfterLoad(status: Resource<unknown>['status']) {
  const target = useRef<string | undefined>(undefined);
  useEffect(() => {
    const key = target.current;
    if (status === 'loading' || key === undefined) return;
    target.current = undefined;
    if (status !== 'ready') return;
    const element = document.querySelector<HTMLElement>(`[data-return-focus="${CSS.escape(key)}"]`);
    if (!element) return;
    // Restore focus only if focus was lost to the document; never steal focus from another control.
    if (!isUnfocused(document.activeElement)) return;
    element.focus();
  });
  return useMemo(
    () => ({
      /** Requests returning focus to the button with this key when the reloaded list is ready. */
      request(key: string) {
        target.current = key;
      },
      /** Returns true while a post-reload button focus request is still pending. */
      pending() {
        return target.current !== undefined;
      },
      /** Cancels any pending post-reload button focus request when a new form opens. */
      clear() {
        target.current = undefined;
      },
    }),
    [],
  );
}

function FormPanel({
  title,
  onClose,
  panelRef,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Root element of the form panel, used on close to check whether focus is still inside it. */
  panelRef?: React.RefObject<HTMLElement>;
  children: React.ReactNode;
}) {
  const c = useCustomizationCopy();
  const own = useRef<HTMLElement>(null);
  const root = panelRef ?? own;
  // Move focus to the first editable control when the form opens. The add-field form renders asynchronously;
  // keep focus in place if the user moves focus elsewhere in the meantime.
  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    const first = () =>
      panel.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly]), [role="combobox"]:not([disabled]):not([aria-disabled="true"])',
      );
    const initial = first();
    if (initial) {
      initial.focus();
      return;
    }
    // Focus at the moment the form opened; cancel delayed focus transfer if the user moves focus later.
    const start = document.activeElement;
    const userMoved = () => {
      const active = document.activeElement;
      return !isUnfocused(active) && active !== start;
    };
    const observer = new MutationObserver(() => {
      const target = first();
      if (!target) return;
      observer.disconnect();
      if (!userMoved()) target.focus();
    });
    observer.observe(panel, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [root]);
  return (
    <section
      ref={root}
      className="module-stack module-review customization-panel"
      aria-label={title}
    >
      <div className="module-actions">
        <Button onClick={onClose}>{c.closeForm}</Button>
      </div>
      {children}
    </section>
  );
}

function FieldList({
  rows,
  busy,
  formOpen,
  pending,
  onRename,
  onToggle,
}: {
  rows: FieldRow[];
  busy: string | undefined;
  /** Disable opening a rename form while another form is open so unsaved drafts are not lost. */
  formOpen: boolean;
  /** Fields with an in-flight write; locked until the server responds. */
  pending: (fieldname: string) => boolean;
  onRename: (row: FieldRow, trigger: HTMLElement) => void;
  onToggle: (row: FieldRow) => void;
}) {
  const c = useCustomizationCopy();
  if (rows.length === 0) return <p>{c.noFields}</p>;
  return (
    <ul className="module-records" aria-label={c.fields}>
      {rows.map((row) => (
        <li className="module-record customization-row" key={row.fieldname}>
          <div>
            <p className="customization-label">{row.label}</p>
            <p className="customization-meta">
              <code>{row.fieldname}</code> {row.fieldtype}
            </p>
            {row.hidden && <Tag>{c.hiddenTag}</Tag>}
            {row.system && <p className="customization-meta">{c.system}</p>}
            {!row.system && row.labelLocked && row.hiddenLocked && (
              <p className="customization-meta">{c.lockedField}</p>
            )}
          </div>
          {!(row.labelLocked && row.hiddenLocked) && (
            <div className="module-actions">
              {!row.labelLocked && (
                <Button
                  data-return-focus={`rename:${row.fieldname}`}
                  onClick={(event) => onRename(row, event.currentTarget)}
                  disabled={busy !== undefined || formOpen || pending(row.fieldname)}
                >
                  {c.rename}
                </Button>
              )}
              {!row.hiddenLocked && (
                <Button
                  data-return-focus={`toggle:${row.fieldname}`}
                  onClick={() => onToggle(row)}
                  loading={spinner(busy === row.fieldname)}
                  aria-busy={busy === row.fieldname || undefined}
                  disabled={
                    busy !== row.fieldname && (busy !== undefined || pending(row.fieldname))
                  }
                >
                  {row.hidden ? c.show : c.hide}
                </Button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Rename form: collects only the new label and writes via the server endpoint. */
function RenameForm({ field, save }: { field: FieldRow; save: (label: string) => Promise<void> }) {
  const c = useCustomizationCopy();
  const id = useId();
  const [value, setValue] = useState(field.label);
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  const [empty, setEmpty] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (savingLock.current) return;
    const label = value.trim();
    if (!label) {
      setEmpty(true);
      return;
    }
    savingLock.current = true;
    setSaving(true);
    try {
      await save(label);
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }
  return (
    <form
      className="module-stack customization-form"
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <h3>{c.renameTitle}</h3>
      <p className="customization-meta">
        <code>{field.fieldname}</code>
      </p>
      <label htmlFor={`${id}-label`}>{c.newName}</label>
      <Input
        id={`${id}-label`}
        value={value}
        // Keep the submitted label read-only on screen while the save request is in flight.
        readOnly={saving}
        maxLength={140}
        required
        aria-invalid={empty || undefined}
        aria-describedby={empty ? `${id}-error` : undefined}
        status={empty ? 'error' : ''}
        onChange={(event) => {
          setEmpty(false);
          setValue(event.target.value);
        }}
      />
      {empty && (
        <p id={`${id}-error`} className="customization-error" role="alert">
          {c.nameRequired}
        </p>
      )}
      <div className="module-actions">
        <Button
          type="primary"
          htmlType="submit"
          loading={spinner(saving)}
          aria-busy={saving || undefined}
        >
          {c.saveName}
        </Button>
      </div>
    </form>
  );
}

function AddFieldForm({
  owner,
  baseAdapter,
  locale,
  mode,
  beginNotice,
  openPanel,
  report,
  onSaved,
}: {
  owner: Panel;
  baseAdapter: RecordDataAdapter;
  locale: RecordLocale;
  mode: 'light' | 'dark';
  beginNotice: () => Notify;
  openPanel: React.RefObject<Panel | undefined>;
  report: (notify: Notify, notice: Notice | undefined) => void;
  onSaved: (owner: Panel, notify: Notify) => void;
}) {
  const c = useCustomizationCopy();
  // Reserve the add-field notice slot when saving starts so a menu save started later wins.
  // Each mounted add-field form owns its own ref so concurrent saves never collide on record names.
  const noticeRef = useRef<Notify>();
  const adapter: RecordDataAdapter = useMemo(
    () => ({
      ...baseAdapter,
      saveRecord: async (params) => {
        const notify = beginNotice();
        noticeRef.current = notify;
        try {
          return await baseAdapter.saveRecord(params);
        } catch (error) {
          if (noticeRef.current === notify) noticeRef.current = undefined;
          if (openPanel.current === undefined) report(notify, recordFailure(error));
          else if (openPanel.current === owner) report(notify, undefined);
          throw error;
        }
      },
    }),
    [baseAdapter, beginNotice, openPanel, owner, report],
  );
  return (
    <RecordView
      doctype={CUSTOM_FIELD_DOCTYPE}
      createMode
      title={c.newField}
      // The form opens inside this page. A path would only show the technical type name.
      breadcrumbs={[]}
      saveActionLabel={c.saveField}
      adapter={adapter}
      locale={locale}
      themeMode={mode}
      onSaved={() => {
        // Do not allocate a new notice if none was stored; doing so would overwrite a newer operation's notice.
        const notify = noticeRef.current ?? (() => undefined);
        noticeRef.current = undefined;
        onSaved(owner, notify);
      }}
    />
  );
}

function DoctypeFields({
  client,
  doctype,
  mode,
  revision,
  beginNotice,
  pendingFields,
  markField,
  changed,
}: {
  client: CustomizationClient;
  doctype: string;
  mode: 'light' | 'dark';
  /** Fields with an in-flight write, tracked at page level so locks survive DocType switches. */
  pendingFields: ReadonlySet<string>;
  markField: (key: string, on: boolean) => void;
  revision: number;
  beginNotice: () => Notify;
  changed: () => void;
}) {
  const c = useCustomizationCopy();
  const locale = useModule()?.locale ?? 'tr';
  // Switching the selected DocType unmounts this section; suppress delayed notices from the old DocType.
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const report = useCallback((notify: Notify, notice: Notice | undefined) => {
    if (active.current) notify(notice);
  }, []);
  // Keep a stable base adapter for the `Custom Field` schema while creating a fresh reader per revision
  // so target DocType metadata reads always start with an empty cache after a change.
  const formBase = useMemo(() => client.createAdapter(locale), [client, locale]);
  const load = useCallback(
    async (signal: AbortSignal) => {
      void revision;
      const reader = client.createAdapter(locale);
      const [meta, custom, state] = await Promise.all([
        reader.getDocTypeMeta({ doctype, language: locale, signal }),
        client.listCustomFieldnames(doctype, { signal }),
        client.listFieldProperties(doctype, { signal }),
      ]);
      return fieldRows(meta, custom, state);
    },
    [client, doctype, locale, revision],
  );
  const read = useRead(load, `${doctype}:${revision}`);
  const focusAfterLoad = useFocusAfterLoad(read.state.status);
  const [panel, setPanelState] = useState<Panel>();
  // Track the currently open form so a delayed save response closes only its own form.
  const openPanel = useRef<Panel>(undefined);
  const setPanel = (next: Panel | undefined) => {
    if (next !== undefined) focusAfterLoad.clear();
    openPanel.current = next;
    setPanelState(next);
  };
  const [busy, setBusy] = useState<string>();
  const toggleLock = useRef(false);
  const fieldKey = (fieldname: string) => `${doctype}\u001f${fieldname}`;
  const focus = useReturnFocus();
  const baseAdapter = useMemo(
    () => scopedCustomizationAdapter(formBase, { doctype, locale }),
    [formBase, doctype, locale],
  );

  const addButton = useRef<HTMLButtonElement>(null);
  const panelRoot = useRef<HTMLElement>(null);
  const close = () => {
    // Skip fallback focus restoration when a specific row button is already waiting for focus after reload.
    if (!focusAfterLoad.pending()) focus.restore(addButton, panelRoot);
    setPanel(undefined);
  };
  const saved = (text: keyof CustomizationCopy, owner: Panel | undefined, notify: Notify) => {
    // If this DocType view unmounted, refresh revision state without publishing notices or moving focus.
    if (!active.current) {
      changed();
      return;
    }
    // Suppress the old form's notice when another form has been opened in the meantime.
    const current = openPanel.current;
    if (current === undefined || current === owner) notify({ kind: 'done', text });
    if (owner !== undefined && current === owner) close();
    changed();
  };
  async function toggle(row: FieldRow) {
    const key = fieldKey(row.fieldname);
    if (toggleLock.current || pendingFields.has(key)) return;
    toggleLock.current = true;
    const panelAtStart = openPanel.current;
    const notify = beginNotice();
    setBusy(row.fieldname);
    markField(key, true);
    try {
      await client.setFieldProperty(
        { doctype, fieldname: row.fieldname, property: 'hidden', value: !row.hidden },
        {},
      );
      // If this DocType view unmounted, refresh revision state without publishing notices or moving focus.
      if (!active.current) {
        changed();
        return;
      }
      notify({ kind: 'done', text: row.hidden ? 'shownDone' : 'hiddenDone' });
      // Return focus to the same field's toggle button unless a different form opened in the meantime.
      if (openPanel.current === panelAtStart) focusAfterLoad.request(`toggle:${row.fieldname}`);
      changed();
    } catch (error) {
      report(notify, writeFailure(error));
    } finally {
      toggleLock.current = false;
      markField(key, false);
      if (active.current) setBusy(undefined);
    }
  }

  return (
    <Section title={c.fields}>
      {!panel && (
        <div className="module-actions">
          <Button
            ref={addButton}
            type="primary"
            onClick={(event) => {
              focus.remember(event.currentTarget);
              setPanel({ kind: 'add' });
            }}
          >
            {c.addField}
          </Button>
        </div>
      )}
      {panel?.kind === 'add' && (
        <FormPanel title={c.newField} onClose={close} panelRef={panelRoot}>
          <AddFieldForm
            owner={panel}
            baseAdapter={baseAdapter}
            locale={locale}
            mode={mode}
            beginNotice={beginNotice}
            openPanel={openPanel}
            report={report}
            onSaved={(owner, notify) => saved('fieldAdded', owner, notify)}
          />
        </FormPanel>
      )}
      {panel?.kind === 'rename' && (
        <FormPanel title={c.renameTitle} onClose={close} panelRef={panelRoot}>
          <RenameForm
            key={panel.field.fieldname}
            field={panel.field}
            save={async (label) => {
              const notify = beginNotice();
              const fieldname = panel.field.fieldname;
              markField(fieldKey(fieldname), true);
              try {
                await client.setFieldProperty(
                  { doctype, fieldname: panel.field.fieldname, property: 'label', value: label },
                  {},
                );
                if (active.current && openPanel.current === panel)
                  focusAfterLoad.request(`rename:${panel.field.fieldname}`);
                saved('renamed', panel, notify);
              } catch (error) {
                if (openPanel.current === undefined || openPanel.current === panel)
                  report(notify, writeFailure(error));
              } finally {
                markField(fieldKey(fieldname), false);
              }
            }}
          />
        </FormPanel>
      )}
      <ResourceView state={read.state} retry={read.refresh}>
        {(rows) => (
          <FieldList
            rows={rows}
            busy={busy}
            formOpen={panel !== undefined}
            pending={(fieldname) => pendingFields.has(fieldKey(fieldname))}
            onRename={(field, trigger) => {
              focus.remember(trigger);
              setPanel({ kind: 'rename', field });
            }}
            onToggle={(row) => void toggle(row)}
          />
        )}
      </ResourceView>
    </Section>
  );
}

/** Workspace menu form: edits only visibility and order via the server endpoint. */
function WorkspaceForm({
  row,
  save,
  reset,
}: {
  row: WorkspaceRow;
  save: (hidden: boolean, sequence: number) => Promise<void>;
  reset: () => Promise<void>;
}) {
  const c = useCustomizationCopy();
  const id = useId();
  const [hidden, setHidden] = useState(row.hidden);
  const [order, setOrder] = useState(String(row.sequence));
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState<'save' | 'reset'>();
  const busyLock = useRef(false);
  async function run(kind: 'save' | 'reset', action: () => Promise<void>) {
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(kind);
    try {
      await action();
    } finally {
      busyLock.current = false;
      setBusy(undefined);
    }
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busyLock.current) return;
    const trimmed = order.trim();
    const sequence = /^\d+(?:[.,]\d+)?$/.test(trimmed)
      ? Number(trimmed.replace(',', '.'))
      : Number.NaN;
    if (!Number.isFinite(sequence) || sequence < 0) {
      setInvalid(true);
      return;
    }
    void run('save', () => save(hidden, sequence));
  }
  return (
    <form className="module-stack customization-form" onSubmit={submit} noValidate>
      {/* Keep controls locked while a request is in flight so the submitted values stay visible. */}
      <Checkbox
        checked={hidden}
        disabled={busy !== undefined}
        onChange={(event) => setHidden(event.target.checked)}
      >
        {c.hideInMenu}
      </Checkbox>
      <label htmlFor={`${id}-order`}>{c.order}</label>
      <Input
        id={`${id}-order`}
        inputMode="decimal"
        value={order}
        readOnly={busy !== undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        status={invalid ? 'error' : ''}
        onChange={(event) => {
          setInvalid(false);
          setOrder(event.target.value);
        }}
      />
      {invalid && (
        <p id={`${id}-error`} className="customization-error" role="alert">
          {c.orderInvalid}
        </p>
      )}
      <div className="module-actions">
        <Button
          type="primary"
          htmlType="submit"
          loading={spinner(busy === 'save')}
          aria-busy={busy === 'save' || undefined}
          disabled={busy === 'reset'}
        >
          {c.saveMenu}
        </Button>
        <Button
          loading={spinner(busy === 'reset')}
          aria-busy={busy === 'reset' || undefined}
          disabled={busy === 'save'}
          onClick={() => void run('reset', reset)}
        >
          {c.resetMenu}
        </Button>
      </div>
    </form>
  );
}

function SideMenu({
  client,
  beginNotice,
}: {
  client: CustomizationClient;
  beginNotice: () => Notify;
}) {
  const c = useCustomizationCopy();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) => {
      void revision;
      return client.listWorkspaces({ signal });
    },
    [client, revision],
  );
  const read = useRead(load, `workspaces:${revision}`);
  const focusAfterLoad = useFocusAfterLoad(read.state.status);
  const [editing, setEditingState] = useState<WorkspaceRow>();
  // Track the open session so a delayed save closes only its own form, even if the same workspace reopens.
  const session = useRef(0);
  const formOpen = useRef(false);
  const setEditing = (next: WorkspaceRow | undefined) => {
    if (next !== undefined) focusAfterLoad.clear();
    session.current += 1;
    formOpen.current = next !== undefined;
    setEditingState(next);
  };
  const focus = useReturnFocus();
  // Workspaces with an in-flight write cannot be reopened until the server responds.
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const panelRoot = useRef<HTMLElement>(null);
  const close = () => {
    if (!focusAfterLoad.pending()) focus.restore(undefined, panelRoot);
    setEditing(undefined);
  };
  async function write(text: keyof CustomizationCopy, name: string, action: () => Promise<void>) {
    const owner = session.current;
    const notify = beginNotice();
    setSaving((current) => new Set(current).add(name));
    // Suppress the old form's notice if another workspace form has been opened in the meantime.
    const mine = () => session.current === owner || !formOpen.current;
    try {
      await action();
      if (!active.current) return;
      if (mine()) notify({ kind: 'done', text });
      if (session.current === owner) {
        // Return focus to the same row's "Edit" button once the refreshed workspace list renders.
        focusAfterLoad.request(`menu:${name}`);
        close();
      }
      setRevision((value) => value + 1);
    } catch (error) {
      if (active.current && mine()) notify(writeFailure(error));
    } finally {
      if (active.current) {
        setSaving((current) => {
          const next = new Set(current);
          next.delete(name);
          return next;
        });
      }
    }
  }
  return (
    <Section title={c.menu}>
      {editing && (
        <FormPanel title={editing.title} onClose={close} panelRef={panelRoot}>
          <WorkspaceForm
            key={editing.name}
            row={editing}
            save={(hidden, sequence) =>
              write('menuSaved', editing.name, () =>
                client.setWorkspaceLayout(editing.name, { hidden, sequence }, {}),
              )
            }
            reset={() =>
              write('menuReset', editing.name, () => client.resetWorkspaceLayout(editing.name, {}))
            }
          />
          {client.blocks && <BlockEditor client={client.blocks} workspace={editing.name} />}
        </FormPanel>
      )}
      <ResourceView state={read.state} retry={read.refresh}>
        {(rows) =>
          rows.length === 0 ? (
            <p>{c.noWorkspaces}</p>
          ) : (
            <ul className="module-records" aria-label={c.workspaces}>
              {rows.map((row) => (
                <li className="module-record customization-row" key={row.name}>
                  <div>
                    <p className="customization-label">{row.title}</p>
                    {row.hidden && <Tag>{c.hiddenTag}</Tag>}
                    {row.locked && <p className="customization-meta">{c.operatorOnly}</p>}
                  </div>
                  {!row.locked && (
                    <Button
                      data-return-focus={`menu:${row.name}`}
                      disabled={editing !== undefined || saving.has(row.name)}
                      onClick={(event) => {
                        focus.remember(event.currentTarget);
                        setEditing(row);
                      }}
                    >
                      {c.edit}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </ResourceView>
    </Section>
  );
}

function NoticeLine({ notice }: { notice: Notice | undefined }) {
  const c = useCustomizationCopy();
  const m = useMessage();
  return (
    <>
      <p role="status" className="customization-status">
        {notice?.kind === 'done' ? c[notice.text] : ''}
      </p>
      {notice?.kind === 'error' && (
        <Alert role="alert" type="error" message={m(`modules.common.${notice.error}`)} />
      )}
      {notice?.kind === 'refused' && <Alert role="alert" type="error" message={c.refused} />}
    </>
  );
}

export default function CustomizationPage() {
  const c = useCustomizationCopy();
  const names = useDisplayNames();
  const id = useId();
  const mode = useContext(ThemeModeContext)?.resolved ?? 'light';
  // Inline form errors use the central `danger` text colour (at least 4.5:1 on every surface).
  // `--danger-text` is white text for solid danger buttons and must not be used on panel surfaces.
  const pageStyle = { '--customization-error': danger[mode].color } as CSSProperties;
  const intl = localeBundle(useModule()?.locale ?? 'tr').intl;
  const clientRead = useCustomizationClient();
  const client = clientRead.state.status === 'ready' ? clientRead.state.data : undefined;
  const doctypesLoad = useCallback(
    async (signal: AbortSignal) => (client ? client.listDocTypes({ signal }) : []),
    [client],
  );
  const doctypes = useRead(client ? doctypesLoad : null, 'doctypes');
  const [doctype, setDoctype] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<Notice>();
  // In-flight field writes keyed by DocType and fieldname.
  const [pendingFields, setPendingFields] = useState<ReadonlySet<string>>(new Set());
  const markField = useCallback((key: string, on: boolean) => {
    setPendingFields((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  // Assign a monotonic sequence to every write so late responses from older writes cannot overwrite newer notices.
  const latestNotice = useRef(0);
  const beginNotice = useCallback((): Notify => {
    latestNotice.current += 1;
    const id = latestNotice.current;
    return (next) => {
      if (latestNotice.current === id) setNotice(next);
    };
  }, []);

  return (
    <ModuleFrame title={c.title}>
      <div className="module-stack" style={pageStyle}>
        <p>{c.intro}</p>
        <p className="customization-note">{c.hidingNote}</p>
        <NoticeLine notice={notice} />
        <ResourceView state={clientRead.state} retry={clientRead.refresh}>
          {(ready) => (
            <>
              <Section title={c.pickTitle}>
                <ResourceView state={doctypes.state} retry={doctypes.refresh}>
                  {(types) => (
                    <div className="module-stack customization-picker">
                      <label htmlFor={`${id}-doctype`}>{c.doctype}</label>
                      <Select<string>
                        id={`${id}-doctype`}
                        className="customization-select"
                        value={doctype ?? null}
                        placeholder={c.chooseDoctype}
                        showSearch
                        // antd's built-in filter ignores the active user language (GILT 10).
                        filterOption={(input, option) => typeMatches(input, option, intl)}
                        options={names.options(types)}
                        onChange={(value) => {
                          // Clear stale notices on DocType switch; `DoctypeFields` suppresses late field responses
                          // from the previous DocType while pending menu writes still publish their outcome.
                          setNotice(undefined);
                          setDoctype(value);
                        }}
                      />
                    </div>
                  )}
                </ResourceView>
              </Section>
              {doctype ? (
                <DoctypeFields
                  key={doctype}
                  client={ready}
                  doctype={doctype}
                  mode={mode}
                  revision={revision}
                  beginNotice={beginNotice}
                  pendingFields={pendingFields}
                  markField={markField}
                  changed={() => setRevision((value) => value + 1)}
                />
              ) : (
                <p>{c.chooseDoctype}</p>
              )}
              <SideMenu client={ready} beginNotice={beginNotice} />
            </>
          )}
        </ResourceView>
      </div>
    </ModuleFrame>
  );
}
