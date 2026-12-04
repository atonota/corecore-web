/**
 * "Özelleştirme" sayfası (G-97 parça 2, AJA-2492, AJA-2534).
 * Kiracı yöneticisi bir belge türüne alan ekler. Alanı yeniden adlandırır ya da gizler.
 * Kenar menüsündeki çalışma alanlarını gizler ya da sıralar.
 * Alan ekleme formunu kayıt katmanı (`RecordView`) türün tanımından çizer.
 * Ad, gizlilik ve menü değişikliği sunucu uçlarından geçer (AJA-2516 kararı).
 * Sunucunun kilitlediği alan ve sayfa değiştirilemez. Kural `model.ts` dosyasındadır.
 */
import { Alert, Button, Checkbox, Input, Select, Tag } from 'antd';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { localeBundle, textMatches } from '@/app/locale';
import { RecordView, type RecordDataAdapter } from '@/views/record';

import { useModule } from '../context';
import { failureKind, useRead, type FailureKind } from '../data';
import { useCopy } from '../messages';
import { ModuleFrame, ResourceView, Section } from '../shared';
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

/** Bildirim yazan işlev. Yalnız en son başlayan işlem bildirim yazar. */
type Notify = (notice: Notice) => void;

type Notice =
  | { kind: 'done'; text: keyof CustomizationCopy }
  | { kind: 'error'; error: FailureKind }
  | { kind: 'refused' };

/** Sunucunun yazma reddi (403) ayrı ve anlaşılır bir iletiyle gösterilir. */
function writeFailure(error: unknown): Notice {
  const kind = failureKind(error, true);
  return kind === 'forbidden' ? { kind: 'refused' } : { kind: 'error', error: kind };
}

/** İstemci ayrı parçadadır. Yalnız bu sayfa açılınca iner. */
function useCustomizationClient() {
  const load = useModule()?.client?.customization;
  const read = useCallback(async () => {
    if (!load) throw new Error('unavailable');
    return load();
  }, [load]);
  return useRead<CustomizationClient>(load ? read : null, 'customization-client');
}

/**
 * Odağı açan düğmeye geri verir.
 * Düğme sayfadan kalktıysa odak yedek düğmeye gider. Örneğin "Alan ekle" düğmesi yeniden çizilir.
 * Kullanıcı kapanan formun dışında bir öğedeyse odak yerinde kalır.
 * Örneğin geciken kayıt formu kapatırken kullanıcı menü sırası kutusunda yazıyor olabilir.
 */
function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  const remember = () => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  const restore = (
    fallback?: { current: HTMLElement | null },
    scope?: { current: HTMLElement | null },
  ) => {
    const target = opener.current;
    // Karar kapanış anında verilir. Form kalkınca içindeki odak sayfanın gövdesine düşer.
    const active = document.activeElement;
    const elsewhere =
      active instanceof HTMLElement &&
      active !== document.body &&
      active.isConnected &&
      !scope?.current?.contains(active);
    if (elsewhere) return;
    requestAnimationFrame(() => {
      if (target?.isConnected) target.focus();
      else if (fallback?.current?.isConnected) fallback.current.focus();
    });
  };
  return { remember, restore };
}

/**
 * Kayıttan sonra liste yeniden yüklenir. Satırın düğmesi de yeniden çizilir.
 * Liste gelince odak `data-return-focus` değeri aynı olan düğmeye döner.
 */
function useFocusAfterLoad(ready: boolean) {
  const target = useRef<string | undefined>(undefined);
  useEffect(() => {
    const key = target.current;
    if (!ready || key === undefined) return;
    const element = document.querySelector<HTMLElement>(`[data-return-focus="${CSS.escape(key)}"]`);
    if (!element) return;
    target.current = undefined;
    // Odak yalnız kaybolduysa geri verilir. Kullanıcı başka yerde çalışıyorsa odak yerinde kalır.
    const current = document.activeElement;
    if (current && current !== document.body && current.isConnected) return;
    element.focus();
  });
  return useMemo(
    () => ({
      /** Liste gelince odağı bu değere sahip düğmeye verir. */
      request(key: string) {
        target.current = key;
      },
      /** Odak verilmeyi bekleyen bir düğme varsa doğru döner. */
      pending() {
        return target.current !== undefined;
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
  /** Formun kökü. Kapanışta odağın formun içinde olup olmadığı buradan anlaşılır. */
  panelRef?: React.RefObject<HTMLElement>;
  children: React.ReactNode;
}) {
  const c = useCustomizationCopy();
  const own = useRef<HTMLElement>(null);
  const root = panelRef ?? own;
  // Form açılınca odak ilk düzenlenebilir alana geçer. Yeni alan formu geç çizilir.
  // Kullanıcı bu arada başka bir alanda yazıyorsa odak yerinde kalır.
  useEffect(() => {
    const panel = root.current;
    if (!panel) return;
    // Form açıldığı andaki odak. Kullanıcı odağı sonra taşırsa geç aktarım iptal olur.
    const start = document.activeElement;
    const first = () =>
      panel.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]):not([readonly]), textarea:not([disabled]), [role="combobox"]',
      );
    const busyElsewhere = () => {
      const active = document.activeElement;
      return (
        active instanceof HTMLElement &&
        active.isConnected &&
        !panel.contains(active) &&
        (active.matches('input, textarea, [contenteditable="true"]') || active.isContentEditable)
      );
    };
    const move = (target: HTMLElement | null) => {
      if (!target) return false;
      if (!busyElsewhere()) target.focus();
      return true;
    };
    if (move(first())) return;
    const userMoved = () => {
      const active = document.activeElement;
      return active !== start && active !== document.body && active !== null && active.isConnected;
    };
    const observer = new MutationObserver(() => {
      const target = first();
      if (!target) return;
      observer.disconnect();
      if (!userMoved()) move(target);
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
  /** Bir form açıkken ad formu açılmaz. Açık formdaki taslak kaybolmaz. */
  formOpen: boolean;
  /** Kaydı süren alanlar. Yanıt gelene kadar bu alanlar değiştirilmez. */
  pending: (fieldname: string) => boolean;
  onRename: (row: FieldRow) => void;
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
                  onClick={() => onRename(row)}
                  disabled={busy !== undefined || formOpen || pending(row.fieldname)}
                >
                  {c.rename}
                </Button>
              )}
              {!row.hiddenLocked && (
                <Button
                  data-return-focus={`toggle:${row.fieldname}`}
                  onClick={() => onToggle(row)}
                  loading={busy === row.fieldname}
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

/** Ad formu. Yalnız yeni adı alır. Kayıt sunucu ucundan geçer. */
function RenameForm({ field, save }: { field: FieldRow; save: (label: string) => Promise<void> }) {
  const c = useCustomizationCopy();
  const id = useId();
  const [value, setValue] = useState(field.label);
  const [saving, setSaving] = useState(false);
  const [empty, setEmpty] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const label = value.trim();
    if (!label) {
      setEmpty(true);
      return;
    }
    setSaving(true);
    try {
      await save(label);
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="module-stack" onSubmit={(event) => void submit(event)} noValidate>
      <h3>{c.renameTitle}</h3>
      <p className="customization-meta">
        <code>{field.fieldname}</code>
      </p>
      <label htmlFor={`${id}-label`}>{c.newName}</label>
      <Input
        id={`${id}-label`}
        value={value}
        // Kayıt sürerken ad değişmez. Sunucuya giden ad ekranda kalır.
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
        <Button type="primary" htmlType="submit" loading={saving}>
          {c.saveName}
        </Button>
      </div>
    </form>
  );
}

function DoctypeFields({
  client,
  doctype,
  revision,
  beginNotice,
  pendingFields,
  markField,
  changed,
}: {
  client: CustomizationClient;
  doctype: string;
  /** Kaydı süren alanlar. Kilit sayfadadır. Tür değişip geri dönülse de kilit kalır. */
  pendingFields: ReadonlySet<string>;
  markField: (key: string, on: boolean) => void;
  revision: number;
  beginNotice: () => Notify;
  changed: () => void;
}) {
  const c = useCustomizationCopy();
  const locale = useModule()?.locale ?? 'tr';
  // Tür değişince bu bölüm kalkar. Eski türün geciken yanıtı bildirim yazmaz.
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const report = (notify: Notify, notice: Notice) => {
    if (active.current) notify(notice);
  };
  // Her değişiklikten sonra yeni bağdaştırıcı kurulur. Tür tanımı önbelleği boş başlar.
  const base = useMemo(() => {
    void revision;
    return client.createAdapter();
  }, [client, revision]);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [meta, custom, state] = await Promise.all([
        base.getDocTypeMeta({ doctype, language: locale, signal }),
        client.listCustomFieldnames(doctype, { signal }),
        client.listFieldProperties(doctype, { signal }),
      ]);
      return fieldRows(meta, custom, state);
    },
    [base, client, doctype, locale],
  );
  const read = useRead(load, `${doctype}:${revision}`);
  const focusAfterLoad = useFocusAfterLoad(read.state.status === 'ready');
  const [panel, setPanelState] = useState<Panel>();
  // Açık formu tutar. Geciken kayıt yanıtı yalnız kendi formunu kapatır.
  const openPanel = useRef<Panel>(undefined);
  const setPanel = (next: Panel | undefined) => {
    openPanel.current = next;
    setPanelState(next);
  };
  const [busy, setBusy] = useState<string>();
  const fieldKey = (fieldname: string) => `${doctype}\u001f${fieldname}`;
  const focus = useReturnFocus();
  // Alan ekleme bildiriminin sırası kayıt başlarken alınır. Örneğin sonra başlayan menü kaydı önce gelir.
  // Her kayıt kendi bildirimini taşır. Bildirim kaydın adıyla bulunur.
  // Örneğin ilk kaydın geç yanıtı, sonra başlayan ikinci kaydın bildirimini kullanmaz.
  const addNotices = useRef(new Map<string, Notify>());
  const adapter: RecordDataAdapter = useMemo(() => {
    const scoped = scopedCustomizationAdapter(base, { doctype });
    return {
      ...scoped,
      saveRecord: async (params) => {
        const notify = beginNotice();
        const record = await scoped.saveRecord(params);
        addNotices.current.set(record.name, notify);
        return record;
      },
    };
  }, [base, doctype, beginNotice]);
  const takeAddNotice = (name: string): Notify => {
    const notify = addNotices.current.get(name);
    addNotices.current.delete(name);
    // Bildirimi bulunmayan yanıt bildirim yazmaz. Yeni bildirim açmak sonraki kaydı ezerdi.
    return notify ?? (() => undefined);
  };

  const addButton = useRef<HTMLButtonElement>(null);
  const panelRoot = useRef<HTMLElement>(null);
  const close = () => {
    // Satırın düğmesi odak bekliyorsa yedek düğme odağı almaz.
    if (!focusAfterLoad.pending()) focus.restore(addButton, panelRoot);
    setPanel(undefined);
  };
  const saved = (text: keyof CustomizationCopy, owner: Panel | undefined, notify: Notify) => {
    // Görünüm kalktıysa yalnız liste yenilenir. Bildirim ve odak eski görünümde kalmaz.
    if (!active.current) {
      changed();
      return;
    }
    // Başka bir form açıldıysa eski formun yanıtı bildirim yazmaz.
    const current = openPanel.current;
    if (current === undefined || current === owner) notify({ kind: 'done', text });
    if (owner !== undefined && current === owner) close();
    changed();
  };
  async function toggle(row: FieldRow) {
    const notify = beginNotice();
    setBusy(row.fieldname);
    markField(fieldKey(row.fieldname), true);
    try {
      await client.setFieldProperty(
        { doctype, fieldname: row.fieldname, property: 'hidden', value: !row.hidden },
        {},
      );
      // Görünüm kalktıysa yalnız liste yenilenir. Bildirim ve odak eski görünümde kalmaz.
      if (!active.current) {
        changed();
        return;
      }
      notify({ kind: 'done', text: row.hidden ? 'shownDone' : 'hiddenDone' });
      // Bu arada form açılmadıysa odak aynı alanın düğmesine döner.
      if (openPanel.current === undefined) focusAfterLoad.request(`toggle:${row.fieldname}`);
      changed();
    } catch (error) {
      report(notify, writeFailure(error));
    } finally {
      markField(fieldKey(row.fieldname), false);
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
            onClick={() => {
              focus.remember();
              setPanel({ kind: 'add' });
            }}
          >
            {c.addField}
          </Button>
        </div>
      )}
      {panel?.kind === 'add' && (
        <FormPanel title={c.newField} onClose={close} panelRef={panelRoot}>
          <RecordView
            doctype={CUSTOM_FIELD_DOCTYPE}
            createMode
            title={c.newField}
            saveActionLabel={c.saveField}
            adapter={adapter}
            locale={locale}
            onSaved={(record) => saved('fieldAdded', panel, takeAddNotice(record.name))}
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
            onRename={(field) => {
              focus.remember();
              setPanel({ kind: 'rename', field });
            }}
            onToggle={(row) => void toggle(row)}
          />
        )}
      </ResourceView>
    </Section>
  );
}

/** Menü formu. Yalnız gizlilik ve sıra değişir. Kayıt sunucu ucundan geçer. */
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
  async function run(kind: 'save' | 'reset', action: () => Promise<void>) {
    setBusy(kind);
    try {
      await action();
    } finally {
      setBusy(undefined);
    }
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const sequence = Number(order.trim().replace(',', '.'));
    if (!order.trim() || !Number.isFinite(sequence) || sequence < 0) {
      setInvalid(true);
      return;
    }
    void run('save', () => save(hidden, sequence));
  }
  return (
    <form className="module-stack" onSubmit={submit} noValidate>
      {/* Kayıt sürerken kutular değişmez. Sunucuya giden değer ekranda kalır. */}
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
          loading={busy === 'save'}
          disabled={busy === 'reset'}
        >
          {c.saveMenu}
        </Button>
        <Button
          loading={busy === 'reset'}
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
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) => {
      void revision;
      return client.listWorkspaces({ signal });
    },
    [client, revision],
  );
  const read = useRead(load, `workspaces:${revision}`);
  const focusAfterLoad = useFocusAfterLoad(read.state.status === 'ready');
  const [editing, setEditingState] = useState<WorkspaceRow>();
  // Açık formu tutar. Geciken kayıt yanıtı yalnız kendi formunu kapatır.
  // Her form açılışı yeni bir oturum sayısı alır. Aynı menü yeniden açılsa da sayı değişir.
  const session = useRef(0);
  const formOpen = useRef(false);
  const setEditing = (next: WorkspaceRow | undefined) => {
    session.current += 1;
    formOpen.current = next !== undefined;
    setEditingState(next);
  };
  const focus = useReturnFocus();
  // Kaydı süren menüler. Yanıt gelene kadar bu menüler yeniden açılmaz.
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const panelRoot = useRef<HTMLElement>(null);
  const close = () => {
    focus.restore(undefined, panelRoot);
    setEditing(undefined);
  };
  async function write(text: keyof CustomizationCopy, name: string, action: () => Promise<void>) {
    const owner = session.current;
    const notify = beginNotice();
    setSaving((current) => new Set(current).add(name));
    // Başka bir form açıldıysa eski formun yanıtı bildirim yazmaz.
    const mine = () => session.current === owner || !formOpen.current;
    try {
      await action();
      if (mine()) notify({ kind: 'done', text });
      if (session.current === owner) {
        // Liste yeniden gelince odak aynı satırın "Düzenle" düğmesine döner.
        focusAfterLoad.request(`menu:${name}`);
        close();
      }
      setRevision((value) => value + 1);
    } catch (error) {
      if (mine()) notify(writeFailure(error));
    } finally {
      setSaving((current) => {
        const next = new Set(current);
        next.delete(name);
        return next;
      });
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
                      onClick={() => {
                        focus.remember();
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
  const copy = useCopy();
  return (
    <>
      <p role="status" className="customization-status">
        {notice?.kind === 'done' ? c[notice.text] : ''}
      </p>
      {notice?.kind === 'error' && <Alert role="alert" type="error" message={copy[notice.error]} />}
      {notice?.kind === 'refused' && <Alert role="alert" type="error" message={c.refused} />}
    </>
  );
}

export default function CustomizationPage() {
  const c = useCustomizationCopy();
  const id = useId();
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
  // Kaydı süren alanlar. Anahtar tür ve alan adından oluşur.
  const [pendingFields, setPendingFields] = useState<ReadonlySet<string>>(new Set());
  const markField = useCallback((key: string, on: boolean) => {
    setPendingFields((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  // Her işlem yeni bir sıra alır. Yalnız en son başlayan işlem bildirim yazar.
  // Örneğin eski bir isteğin geç hatası son kaydın bildiriminin yerine geçmez.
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
      <p>{c.intro}</p>
      <p className="customization-note">{c.hidingNote}</p>
      <NoticeLine notice={notice} />
      <ResourceView state={clientRead.state} retry={clientRead.refresh}>
        {(ready) => (
          <>
            <Section title={c.pickTitle}>
              <ResourceView state={doctypes.state} retry={doctypes.refresh}>
                {(names) => (
                  <div className="module-stack customization-picker">
                    <label htmlFor={`${id}-doctype`}>{c.doctype}</label>
                    <Select<string>
                      id={`${id}-doctype`}
                      value={doctype ?? null}
                      placeholder={c.chooseDoctype}
                      showSearch
                      // antd'nin kendi süzgeci kullanıcının dilini dikkate almaz (GILT 10).
                      filterOption={(input, option) =>
                        textMatches(String(option?.label ?? ''), input, intl)
                      }
                      options={names.map((name) => ({ value: name, label: name }))}
                      onChange={(value) => {
                        // Belge türü değişince eski bildirim kalkar.
                        // Eski türün alan yanıtlarını `DoctypeFields` kendisi susturur.
                        // Menü kaydının sonucu tür değişse de görünür.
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
    </ModuleFrame>
  );
}
