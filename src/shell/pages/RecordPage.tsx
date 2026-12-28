import { ArrowClockwise, Minus, Plus } from '@phosphor-icons/react';
import { Button, Form, InputNumber, Space, theme } from 'antd';
import { scopedKey } from '@/api/request-order';
import {
  applyTenantTerms,
  localeBundle,
  useLanguage,
  useMessage,
  useTenantTerms,
} from '@/app/locale';
import { UnreadNumber } from '@/app/locale/unread-number';
import { useNumberInput } from '@/app/locale/useNumberInput';
import { PlainInput as Input } from '@/components/controls';
import { ActionDialog } from '@/components/dialog';
import type { CollectionDefinition } from '@/views/collection';
import { CollectionView } from '@/views/collection';
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  Link,
  UNSAFE_DataRouterContext,
  UNSAFE_DataRouterStateContext,
  UNSAFE_NavigationContext,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import { isDarkColor } from '../focus-dim/isDarkColor';
import { PageHeader } from '../header/PageHeader';
import type { HeaderState } from '../header/PageHeader';
import { routes } from '../paths';
import type { SampleRow } from '../sampleData';
import { findGroup, findLeaf, sampleRows } from '../sampleData';
import { type SharedListState, useScreenShareActive, useScreenSharePart } from '../screen-share';
import { useViewData } from '../view-data';
import { recordLayout, useRecordCompact } from './recordLayout';
import './record-split.css';

type Loaded =
  | { key: string; status: 'ready'; definition: CollectionDefinition }
  | { key: string; status: 'error' };

function useRenamed(definition: CollectionDefinition | null, label: string) {
  return useMemo(
    () => (definition && label !== definition.label ? { ...definition, label } : definition),
    [definition, label],
  );
}

/**
 * List route. Only the `views-collection` task's `CollectionView` component
 * renders the collection. The shell only fetches the definition and provides the page header.
 * `embedded`: the list sits beside an open record (VIEW-13). The record owns the page's h1, so the list
 * draws its titles one level lower.
 */
export function CollectionRoute({ embedded = false }: { embedded?: boolean }) {
  const m = useMessage();
  const { module = '', doctype = '' } = useParams();
  // The list query travels with the record address, so a shared record link and Back keep the list as it was.
  const { search } = useLocation();
  const Title = embedded ? 'h2' : 'h1';
  const viewData = useViewData();
  const language = useLanguage();
  const terms = useTenantTerms();
  const intl = localeBundle(language).intl;
  const data = viewData?.collection;
  const workspace = viewData?.workspaces?.current;
  // The server writes the column names in the profile language. The code changes only after the save succeeds.
  const profileLanguage = viewData?.profileLanguageCode;
  const { token } = theme.useToken();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // CW-P41: the list gives its masked state to the support share. Without a share, none is built.
  const sharing = useScreenShareActive();
  const [share, setShare] = useState<SharedListState | null>(null);
  // The open organisation is part of the key. A late definition of the old organisation never matches.
  const key = scopedKey(workspace ?? '', `${module}/${doctype}/${attempt}`);
  // A state of the previous list is never sent once the address changes.
  const listed =
    loaded?.key === key && loaded.status === 'ready' ? loaded.definition.doctype : null;
  useScreenSharePart('list', sharing && share?.doctype === listed ? share : null);

  useEffect(() => {
    if (!data) return undefined;
    const ctrl = new AbortController();
    data.loadDefinition({ module, doctype }, ctrl.signal).then(
      (definition) => {
        if (!ctrl.signal.aborted) setLoaded({ key, status: 'ready', definition });
      },
      () => {
        if (ctrl.signal.aborted) return;
        // After a language change the open list stays on screen, with its old column names.
        setLoaded((open) =>
          open?.key === key && open.status === 'ready' ? open : { key, status: 'error' },
        );
      },
    );
    return () => ctrl.abort();
  }, [data, module, doctype, key, profileLanguage]);

  // If the response is not for this address, the definition counts as loading. A stale response does not overwrite the new page.
  const current = loaded?.key === key ? loaded : null;
  const definition = current?.status === 'ready' ? current.definition : null;
  const localizedDefinition = useRenamed(
    definition,
    definition ? applyTenantTerms(definition.label, { terms, intl, context: 'shell' }) : '',
  );

  if (!data) {
    return (
      <div className="shell-page">
        <div className="shell-body">
          <p role="status">{m('shell.page.noDataSource')}</p>
        </div>
      </div>
    );
  }

  // Before the definition arrives, the page header is the type name from the address. Without a name the generic title is used.
  const rawTitle = data.title?.({ module, doctype }) || m('collection.header.eyebrow');
  const title = applyTenantTerms(rawTitle, { terms, intl, context: 'shell' });

  if (!current) {
    return (
      <div className="shell-page" aria-busy="true">
        <div className="shell-body">
          <Title className="shell-vh">{title}</Title>
          <p role="status">{m('shell.state.loading')}</p>
        </div>
      </div>
    );
  }

  if (!localizedDefinition) {
    return (
      <div className="shell-page">
        <div className="shell-body">
          <Title className="shell-h1">{title}</Title>
          <div className="shell-hd-err" role="alert">
            <span>{m('shell.page.definitionError')}</span>
            <Button
              icon={<ArrowClockwise aria-hidden="true" />}
              onClick={() => setAttempt((n) => n + 1)}
            >
              {m('collection.state.retry')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="shell-page">
      <div className="shell-body">
        {/* The CollectionView heading is at h2 level. The shell provides the page's h1. */}
        {!embedded && <h1 className="shell-vh">{localizedDefinition.label}</h1>}
        <CollectionView
          definition={localizedDefinition}
          source={data.source}
          mode={isDarkColor(token.colorBgLayout) ? 'dark' : 'light'}
          recordHref={(name) => `${routes.record(module, doctype, name)}${search}`}
          workspace={workspace}
          onScreenState={sharing ? setShare : undefined}
        />
      </div>
    </div>
  );
}

type Draft = Pick<SampleRow, 'title' | 'party'> & { amount: number | UnreadNumber };

function isRecordPath(pathname: string, basename = '/'): boolean {
  const parts = (
    basename !== '/' && pathname.startsWith(`${basename}/`)
      ? pathname.slice(basename.length)
      : pathname
  )
    .split('/')
    .filter(Boolean);
  return parts.length === 3 && parts[0] !== '_demo' && parts[0] !== 'panel';
}

function DataRouterLeaveGuard({ changes }: { changes: number }) {
  const m = useMessage();
  const { router, basename } = useContext(UNSAFE_DataRouterContext)!;
  const state = useContext(UNSAFE_DataRouterStateContext);
  const key = useId();
  useLayoutEffect(() => {
    if (changes <= 0) return undefined;
    router.getBlocker(
      key,
      ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname,
    );
    return () => router.deleteBlocker(key);
  }, [changes, key, router]);
  const blocker = state?.blockers.get(key);
  const target = blocker?.state === 'blocked' ? blocker.location.pathname : null;
  const count = Math.max(1, changes);
  return (
    <ActionDialog
      open={target !== null && changes > 0}
      title={m('record.unsavedChangesCount', { count })}
      confirmLabel={m('record.unsavedNavigationConfirm')}
      cancelLabel={m('record.unsavedNavigationStay')}
      danger
      onCancel={() => blocker?.reset?.()}
      onConfirm={() => blocker?.proceed?.()}
    >
      {target && isRecordPath(target, basename)
        ? m('record.unsavedNavigationPrompt')
        : m('modules.common.unsavedChanges', { n: count })}
    </ActionDialog>
  );
}

function MemoryRouterLeaveGuard({ changes }: { changes: number }) {
  const m = useMessage();
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const { pathname } = useLocation();
  const [pending, setPending] = useState<{ path: string; run: () => void } | null>(null);
  if (changes <= 0 && pending) setPending(null);
  useLayoutEffect(() => {
    if (changes <= 0) return undefined;
    const { push, replace, go } = navigator;
    const wrap =
      <A extends [Parameters<typeof push>[0], ...unknown[]]>(fn: (...args: A) => void) =>
      (...args: A) => {
        const to = args[0];
        const next =
          navigator.encodeLocation?.(to).pathname ??
          (typeof to === 'string' ? (to.split('?')[0] ?? '') : (to.pathname ?? pathname));
        if (next === pathname) fn(...args);
        else setPending({ path: next, run: () => fn(...args) });
      };
    navigator.push = wrap(push.bind(navigator)) as typeof push;
    navigator.replace = wrap(replace.bind(navigator)) as typeof replace;
    navigator.go = ((delta: number) => {
      if (delta === 0) go.call(navigator, 0);
      else setPending({ path: '', run: () => go.call(navigator, delta) });
    }) as typeof go;
    return () => {
      navigator.push = push;
      navigator.replace = replace;
      navigator.go = go;
    };
  }, [changes, navigator, pathname]);
  const count = Math.max(1, changes);
  return (
    <ActionDialog
      open={pending !== null && changes > 0}
      title={m('record.unsavedChangesCount', { count })}
      confirmLabel={m('record.unsavedNavigationConfirm')}
      cancelLabel={m('record.unsavedNavigationStay')}
      danger
      onCancel={() => setPending(null)}
      onConfirm={() => {
        const next = pending;
        setPending(null);
        next?.run();
      }}
    >
      {pending && isRecordPath(pending.path)
        ? m('record.unsavedNavigationPrompt')
        : m('modules.common.unsavedChanges', { n: count })}
    </ActionDialog>
  );
}

function RecordLeaveGuard({ changes }: { changes: number }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  if (dataRouter) return <DataRouterLeaveGuard changes={changes} />;
  if (import.meta.env.MODE === 'test') return <MemoryRouterLeaveGuard changes={changes} />;
  return null;
}

export default function RecordPage() {
  const { module = '', doctype = '', name = '' } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const m = useMessage();
  const [changes, setChanges] = useState(0);
  const viewData = useViewData();
  const layout = recordLayout(useRecordCompact(), Boolean(viewData?.collection));
  const side = layout === 'side';
  const Live = viewData?.record?.Component;
  const rows = useMemo(() => (Live ? [] : sampleRows(doctype)), [Live, doctype]);
  const index = rows.findIndex((r) => r.name === name);
  const row = rows[index];
  let content: ReactNode;
  if (Live || !row) {
    content = (
      <div className="shell-page">
        <div className="shell-body">
          {Live ? (
            <Live module={module} doctype={doctype} name={name} onDirtyChange={setChanges} />
          ) : (
            <h1>{m('shell.page.notFound')}</h1>
          )}
        </div>
      </div>
    );
  } else {
    const leaf = findLeaf(module, doctype);
    const group = findGroup(module);
    content = (
      <RecordForm
        key={row.name}
        row={row}
        index={index + 1}
        total={rows.length}
        crumbs={[
          ...(group ? [{ label: group.label }] : []),
          { label: leaf?.label ?? doctype, to: `${routes.collection(module, doctype)}${search}` },
          { label: row.name },
        ]}
        onDirtyChange={setChanges}
        onGo={(i) => {
          const r = rows[i - 1];
          if (r) navigate(`${routes.record(module, doctype, r.name)}${search}`);
        }}
        onViewChange={(v) => v !== 'form' && navigate(routes.collection(module, doctype, v))}
      />
    );
  }
  // The record keeps its place in the tree in both layouts. Narrowing or widening the screen only adds or
  // removes the list, so the same record and its unsaved draft stay (VIEW-13).
  return (
    <div className="shell-record-split" data-record-layout={layout}>
      <RecordLeaveGuard changes={changes} />
      {side ? (
        <div className="shell-record-split-list" data-record-part="list">
          <CollectionRoute embedded />
        </div>
      ) : null}
      <div className="shell-record-split-record" data-record-part="record">
        {side ? (
          <Link
            className="shell-record-split-close"
            to={`${routes.collection(module, doctype)}${search}`}
          >
            {m('collection.sheet.close')}
          </Link>
        ) : null}
        {content}
      </div>
    </div>
  );
}

interface RecordFormProps {
  row: SampleRow;
  index: number;
  total: number;
  crumbs: { label: string; to?: string }[];
  onDirtyChange: (changes: number) => void;
  onGo: (i: number) => void;
  onViewChange: (v: Parameters<typeof PageHeader>[0]['view']) => void;
}

function RecordForm({
  row,
  index,
  total,
  crumbs,
  onDirtyChange,
  onGo,
  onViewChange,
}: RecordFormProps) {
  const m = useMessage();
  const initial: Draft = { title: row.title, party: row.party, amount: row.amount };
  const [saved, setSaved] = useState<Draft>(initial);
  const [draft, setDraft] = useState<Draft>(initial);
  const locale = useLanguage();
  const { amount } = draft;
  const setAmount = (next: number | UnreadNumber | null) =>
    setDraft({ ...draft, amount: next ?? 0 });
  const unread = amount instanceof UnreadNumber;
  const amountError = unread && amount.settled;
  const numberInput = useNumberInput({ value: amount, onChange: setAmount, min: 0 });
  const changes = (Object.keys(draft) as (keyof Draft)[]).filter(
    (k) => draft[k] !== saved[k],
  ).length;
  useLayoutEffect(() => {
    onDirtyChange(changes);
    return () => onDirtyChange(0);
  }, [changes, onDirtyChange]);

  const state: HeaderState =
    changes > 0
      ? {
          kind: 'dirty',
          changes,
          onDiscard: () => setDraft(saved),
          onSave: () => {
            if (!unread) setSaved(draft);
          },
        }
      : { kind: 'normal', syncedAt: '10:42' };

  return (
    <div className="shell-page">
      <PageHeader
        title={row.title}
        crumbs={crumbs}
        view="form"
        onViewChange={onViewChange}
        state={state}
        record={{
          index,
          total,
          onPrev: () => onGo(index - 1),
          onNext: () => onGo(index + 1),
        }}
      />
      <div className="shell-body">
        <p className="shell-muted">{m('shell.page.sample')}</p>
        <Form layout="vertical" className="shell-form">
          <Form.Item label={m('shell.form.title')} htmlFor="rec-title">
            <Input
              id="rec-title"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </Form.Item>
          <Form.Item label={m('shell.form.person')} htmlFor="rec-party">
            <Input
              id="rec-party"
              value={draft.party}
              onChange={(e) => setDraft({ ...draft, party: e.target.value })}
            />
          </Form.Item>
          <Form.Item
            label={m('shell.form.amount')}
            htmlFor="rec-amount"
            {...(amountError && {
              validateStatus: 'error',
              help: (
                <span id="rec-amount-error">{amount.message(locale, m('shell.form.amount'))}</span>
              ),
            })}
          >
            {/* antd's own arrows have English names and are small. Buttons named in the open language are used (K4). */}
            <Space.Compact block>
              <InputNumber<number>
                id="rec-amount"
                className="shell-wide"
                value={unread ? null : amount}
                min={0}
                {...numberInput}
                controls={false}
                {...(amountError && {
                  'aria-invalid': true,
                  'aria-describedby': 'rec-amount-error',
                })}
                onChange={setAmount}
              />
              <Button
                aria-label={m('shell.page.decrease')}
                icon={<Minus aria-hidden="true" />}
                disabled={unread || amount <= 0}
                onClick={() => !unread && setAmount(Math.max(0, amount - 1))}
              />
              <Button
                aria-label={m('shell.page.increase')}
                icon={<Plus aria-hidden="true" />}
                disabled={unread}
                onClick={() => !unread && setAmount(amount + 1)}
              />
            </Space.Compact>
          </Form.Item>
        </Form>
      </div>
    </div>
  );
}
