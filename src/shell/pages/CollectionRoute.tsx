import { ArrowClockwise } from '@phosphor-icons/react';
import { Button, Flex, theme } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useLocation, useParams, useSearchParams } from 'react-router-dom';

import { scopedKey } from '@/api/request-order';
import { useMessage } from '@/app/locale';
import type { CollectionDefinition, SavedView } from '@/views/collection';
import { CollectionView } from '@/views/collection';

import { useDisplayNames } from '../display-names';
import { isDarkColor } from '../focus-dim/isDarkColor';
import { queryKeys, routes } from '../paths';
import { type SharedListState, useScreenShareActive, useScreenSharePart } from '../screen-share';
import { useDocumentTitle } from '../useDocumentTitle';
import { useViewData } from '../view-data';

type Loaded =
  | { key: string; status: 'ready'; definition: CollectionDefinition }
  | { key: string; status: 'error' };

/**
 * List route. Only the `views-collection` task's `CollectionView` component
 * renders the collection. The shell only fetches the definition and provides the page header.
 * `embedded`: the list sits beside an open record (VIEW-13). The record owns the page's h1, so the list
 * draws its titles one level lower.
 */
export default function CollectionRoute({
  embedded = false,
  hidden = false,
}: {
  embedded?: boolean;
  /** The list is off the screen, so the support share does not send it. */
  hidden?: boolean;
}) {
  const m = useMessage();
  const { module = '', doctype = '' } = useParams();
  // The list query travels with the record address, so a shared record link and Back keep the list as it was.
  const { search, state } = useLocation();
  const [expanded, setExpanded] = useState(false);
  const quick = state?.quickAdd === true && !expanded;
  const [opener, setOpener] = useState<'quick' | 'new'>();
  function start(mode: 'quick' | 'new') {
    setOpener(mode);
    setExpanded(false);
    void navigate(routes.newRecord(module, doctype), { state: { quickAdd: mode === 'quick' } });
  }
  const Title = embedded ? 'h2' : 'h1';
  const viewData = useViewData();
  const names = useDisplayNames();
  const data = viewData?.collection;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const creating = params.get(queryKeys.create) === '1';
  const creation = data?.creation;
  const workspace = viewData?.workspaces?.current;
  // The server writes the column names in the profile language. The code changes only after the save succeeds.
  const profileLanguage = viewData?.profileLanguageCode;
  const { token } = theme.useToken();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // CW-P41: the list gives its masked state to the support share. Without a share, none is built.
  const sharing = useScreenShareActive() && !hidden;
  const [share, setShare] = useState<SharedListState | null>(null);
  // The open organisation is part of the key. A late definition of the old organisation never matches.
  const key = scopedKey(workspace ?? '', `${module}/${doctype}/${attempt}`);
  // A state of the previous list is never sent once the address changes.
  const listed =
    loaded?.key === key && loaded.status === 'ready' ? loaded.definition.doctype : null;
  useScreenSharePart('list', sharing && !creating && share?.doctype === listed ? share : null);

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
  const [access, setAccess] = useState<{
    source: typeof creation;
    key: string;
    allowed: boolean;
  }>();
  const accessKey = JSON.stringify([key, listed, creating, viewData?.account?.user]);
  useEffect(() => {
    if (!creation || !listed) return;
    const controller = new AbortController();
    const update = (allowed: boolean) => {
      if (!controller.signal.aborted) setAccess({ source: creation, key: accessKey, allowed });
    };
    void creation.allowed(listed, controller.signal).then(update, () => update(false));
    return () => controller.abort();
  }, [accessKey, creation, listed]);
  const allowed =
    creation && access?.source === creation && access.key === accessKey
      ? access.allowed
      : undefined;
  // Before the definition arrives, the title is the type name from the address. Without a name the generic title is used.
  const title = definition
    ? names.title(definition.doctype, definition.label)
    : names.title(data?.title?.({ module, doctype }) || m('collection.header.eyebrow'));
  useDocumentTitle(embedded ? null : title);

  // Saved views are read after the definition. A failure leaves only the view of all records (G-70).
  // The list learns whether the read is still running. An address that only names a view waits for it.
  const ready = loaded?.key === key && loaded.status === 'ready' ? loaded.definition : null;
  const loadSavedViews = data?.loadSavedViews;
  const [views, setViews] = useState<{ key: string; list: readonly SavedView[] | null } | null>(
    null,
  );
  useEffect(() => {
    if (!ready || !loadSavedViews) return undefined;
    const ctrl = new AbortController();
    loadSavedViews(ready.doctype, ctrl.signal).then(
      (list) => {
        if (!ctrl.signal.aborted) setViews({ key, list });
      },
      () => {
        if (ctrl.signal.aborted) return;
        // After a language change the views that are already known stay.
        setViews((known) => (known?.key === key && known.list ? known : { key, list: null }));
      },
    );
    return () => ctrl.abort();
  }, [ready, loadSavedViews, key]);
  const saveSavedView = data?.saveSavedView;
  // One write names the view. The answer replaces the known list, so the view opens from it.
  const saveView = useCallback(
    async (view: Pick<SavedView, 'label' | 'query'>) => {
      if (!ready || !saveSavedView) return [];
      const list = await saveSavedView(ready.doctype, view, new AbortController().signal);
      setViews({ key, list });
      return list;
    },
    [ready, saveSavedView, key],
  );
  const read = views?.key === key ? views : null;
  const savedViewsStatus = !loadSavedViews || read?.list ? 'ready' : read ? 'error' : 'loading';

  if (!data) {
    return (
      <div className="shell-page">
        <div className="shell-body">
          <p role="status">{m('shell.page.noDataSource')}</p>
        </div>
      </div>
    );
  }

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

  if (!definition) {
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

  if (creating) {
    return (
      <div className="shell-page">
        <div className={quick ? 'shell-body shell-form' : 'shell-body'}>
          {creation && allowed === undefined ? (
            <p role="status">{m('shell.state.loading')}</p>
          ) : creation && allowed ? (
            <>
              <Flex wrap gap="small">
                {state?.quickAdd === true && (
                  <Button autoFocus aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
                    {m('collection.action.fullPage')}
                  </Button>
                )}
                <Button
                  autoFocus={!state?.quickAdd}
                  onClick={() => {
                    if (opener) void navigate(-1);
                    else void navigate(routes.collection(module, doctype), { replace: true });
                  }}
                >
                  {m('collection.bulk.cancel')}
                </Button>
              </Flex>
              <creation.Form key={accessKey} module={module} doctype={doctype} />
            </>
          ) : (
            <p role="alert">{m('record.unauthorizedTitle')}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="shell-page">
      <div className="shell-body">
        {allowed && (
          <Flex wrap gap="small">
            <Button type="primary" autoFocus={opener === 'new'} onClick={() => start('new')}>
              {m('collection.action.newRecord')}
            </Button>
            <Button autoFocus={opener === 'quick'} onClick={() => start('quick')}>
              {m('collection.action.quickAdd')}
            </Button>
          </Flex>
        )}
        {/* The CollectionView heading is at h2 level. The shell provides the page's h1. */}
        {!embedded && <h1 className="shell-vh">{title}</h1>}
        <CollectionView
          definition={definition}
          title={title}
          source={data.source}
          mode={isDarkColor(token.colorBgLayout) ? 'dark' : 'light'}
          recordHref={(name) => `${routes.record(module, doctype, name)}${search}`}
          beside={embedded}
          savedViews={read?.list ?? undefined}
          savedViewsStatus={savedViewsStatus}
          onSaveView={saveSavedView ? saveView : undefined}
          workspace={workspace}
          onScreenState={sharing ? setShare : undefined}
        />
      </div>
    </div>
  );
}
