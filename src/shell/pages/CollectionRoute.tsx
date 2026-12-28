import { ArrowClockwise } from '@phosphor-icons/react';
import { Button, theme } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { scopedKey } from '@/api/request-order';
import {
  applyTenantTerms,
  localeBundle,
  useLanguage,
  useTenantTerms,
  useMessage,
} from '@/app/locale';
import type { CollectionDefinition } from '@/views/collection';
import { CollectionView } from '@/views/collection';

import { isDarkColor } from '../focus-dim/isDarkColor';
import { queryKeys, routes } from '../paths';
import { type SharedListState, useScreenShareActive, useScreenSharePart } from '../screen-share';
import { useViewData } from '../view-data';

type Loaded =
  | { key: string; status: 'ready'; definition: CollectionDefinition }
  | { key: string; status: 'error' };

/** The list reloads when its definition is a new object, so a renamed one stays the same object. */
function useRenamed(definition: CollectionDefinition | null, label: string) {
  return useMemo(
    () => (definition && label !== definition.label ? { ...definition, label } : definition),
    [definition, label],
  );
}

/**
 * List route. Only the `views-collection` task's `CollectionView` component
 * renders the collection. The shell only fetches the definition and provides the page header.
 */
export default function CollectionRoute() {
  const m = useMessage();
  const { module = '', doctype = '' } = useParams();
  const viewData = useViewData();
  const language = useLanguage();
  const terms = useTenantTerms();
  const intl = localeBundle(language).intl;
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
  const sharing = useScreenShareActive();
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
          <h1 className="shell-vh">{title}</h1>
          <p role="status">{m('shell.state.loading')}</p>
        </div>
      </div>
    );
  }

  if (!localizedDefinition) {
    return (
      <div className="shell-page">
        <div className="shell-body">
          <h1 className="shell-h1">{title}</h1>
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
        <div className="shell-body">
          {creation && allowed === undefined ? (
            <p role="status">{m('shell.state.loading')}</p>
          ) : creation && allowed ? (
            <creation.Form key={accessKey} module={module} doctype={doctype} />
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
          <Button
            type="primary"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => void navigate(routes.newRecord(module, doctype))}
          >
            {m('collection.action.newRecord')}
          </Button>
        )}
        {/* The CollectionView heading is at h2 level. The shell provides the page's h1. */}
        <h1 className="shell-vh">{localizedDefinition.label}</h1>
        <CollectionView
          definition={localizedDefinition}
          source={data.source}
          mode={isDarkColor(token.colorBgLayout) ? 'dark' : 'light'}
          recordHref={(name) => routes.record(module, doctype, name)}
          workspace={workspace}
          onScreenState={sharing ? setShare : undefined}
        />
      </div>
    </div>
  );
}
