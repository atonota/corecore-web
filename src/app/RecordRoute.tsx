import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Link,
  UNSAFE_DataRouterContext as DataRouterContext,
  useBlocker,
  useLocation,
  useNavigate,
} from 'react-router-dom';

import type { ApiClient } from '@/api';
import { type SchemaCache, type SchemaScope, sharedSchemaCache } from '@/api/schema-cache';
import { actionReader } from '@/modules/app-modules/model';
// Module blocks below the form (CW-P161). Each block's own code loads when its record opens.
import ModuleRecordBlocks from '@/modules/record-blocks';
import { useDisplayNames } from '@/shell/display-names';
import { routes } from '@/shell/paths';
import {
  type SharedRecordState,
  useScreenShareActive,
  useScreenSharePart,
} from '@/shell/screen-share';
import { useDocumentTitle } from '@/shell/useDocumentTitle';
import type { RecordAddress } from '@/shell/view-data';
import { recordChanges } from '@/views/collection';
import {
  type CachedSchema,
  createDocumentRecordAdapter,
  type LeaveState,
  type RecordDataAdapter,
  type RecordDocument,
  type RecordLinkTarget,
  type RecordShareState,
  RecordView,
  UnsavedGuard,
} from '@/views/record';

import { useLanguage } from './locale';
import { slugFromDoctype } from './record-slug';
import { doctypeFromSlug, moduleSlug } from './view-data';

/** A number per API client, so a form of one session is never reused for another. */
const clientIds = new WeakMap<object, number>();
let lastClientId = 0;
function clientId(api: object): number {
  let id = clientIds.get(api);
  if (id === undefined) {
    lastClientId += 1;
    id = lastClientId;
    clientIds.set(api, id);
  }
  return id;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

interface ModuleRecordLinkProps {
  adapter: Pick<RecordDataAdapter, 'getDocTypeMeta'>;
  /** If the target type is this page's type, its module is known from the URL; no request is sent. */
  knownModule: string | undefined;
  doctype: string;
  slug: string;
  name: string;
  children: ReactNode;
}

/**
 * Renders a link to the target record under the target type's own module path.
 * The type's schema provides the module. The adapter caches the schema; each type is requested once.
 * Until the module arrives, or if the schema cannot be read, the name stays plain text. No link to a wrong module is rendered.
 */
function ModuleRecordLink({
  adapter,
  knownModule,
  doctype,
  slug,
  name,
  children,
}: ModuleRecordLinkProps) {
  const language = useLanguage();
  const [resolved, setResolved] = useState<{ doctype: string; module: string | undefined }>();
  useEffect(() => {
    if (knownModule) return;
    const controller = new AbortController();
    adapter
      .getDocTypeMeta({ doctype, language, signal: controller.signal })
      .then((meta) => {
        if (controller.signal.aborted) return;
        const module = meta.schema.module ? moduleSlug(meta.schema.module) : '';
        setResolved({ doctype, module: module || undefined });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolved({ doctype, module: undefined });
      });
    return () => controller.abort();
  }, [adapter, knownModule, doctype, language]);
  const module = knownModule ?? (resolved?.doctype === doctype ? resolved.module : undefined);
  const { search } = useLocation();
  if (!module) return <>{children}</>;
  // A record of the same type belongs to the open list, so the list query stays (VIEW-13).
  const query = knownModule ? search : '';
  return <Link to={`${routes.record(module, slug, name)}${query}`}>{children}</Link>;
}

/**
 * Asks before a move inside the app drops the unsaved draft (VIEW-13): a link, "Close" or browser Back.
 * A new query on the same record is not a move. Closing the tab or reloading shows the browser's own warning.
 * While a save runs there is no question: a saved record lets the move go on, a failed save ends it.
 * `useBlocker` needs the app's data router. Under a plain router (some tests) the guard is not built.
 */
function LeaveGuard({ dirty, saving, failed }: LeaveState) {
  const locale = useLanguage();
  const box = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLElement | null>(null);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  // The move that waits for a running save. Another move is a new location, so an old error does not end it.
  const [waiting, setWaiting] = useState(blocker.location);
  if (saving && blocker.location && waiting !== blocker.location) setWaiting(blocker.location);
  const waited = waiting === blocker.location;
  const ends = !dirty || (waited && failed);
  const asks = blocker.state === 'blocked' && !saving && !ends;
  useEffect(() => {
    if (blocker.state !== 'blocked' || saving || !ends) return;
    if (waited && !dirty) blocker.proceed();
    else blocker.reset();
  }, [blocker, dirty, ends, saving, waited]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (!asks) return undefined;
    before.current = document.activeElement as HTMLElement | null;
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    // The whole question comes into view, not only the button with the focus. After browser Back the
    // router returns to this address, and the browser then restores the old scroll place. So it is shown again.
    const show = () => box.current?.scrollIntoView?.({ block: 'nearest' });
    const showAgain = () => requestAnimationFrame(() => requestAnimationFrame(show));
    show();
    window.addEventListener('popstate', showAgain);
    return () => window.removeEventListener('popstate', showAgain);
  }, [asks]);
  if (!asks) return null;
  return (
    <div ref={box}>
      <UnsavedGuard
        locale={locale}
        onStay={() => {
          const last = before.current;
          // Without an earlier place the focus stays with the record.
          (last && last !== document.body && last.isConnected
            ? last
            : box.current?.closest<HTMLElement>('[tabindex]')
          )?.focus();
          blocker.reset?.();
        }}
        onLeave={() => blocker.proceed?.()}
      />
    </div>
  );
}

const leaveGuard = (state: LeaveState) => <LeaveGuard {...state} />;

export interface RecordRouteProps extends RecordAddress {
  /** The session's shared API client. Site root, CSRF store and session expiry handling come from here. */
  api: Pick<ApiClient, 'requestDocument'> & Partial<Pick<ApiClient, 'getBootstrap' | 'callMcp'>>;
  /**
   * Origin of the tenant site. With `api.getBootstrap` it turns on the shared schema cache (G-63).
   * Without them the adapter keeps its own in-memory map.
   */
  tenant?: string | undefined;
}

/**
 * Reads the schema cache scope from the bootstrap data (G-63).
 * The scope is read once per adapter. A failed read is not kept; the next call tries again.
 */
function bootstrapScope(
  getBootstrap: ApiClient['getBootstrap'],
  tenant: string,
): (signal?: AbortSignal) => Promise<SchemaScope | undefined> {
  let pending: Promise<SchemaScope | undefined> | undefined;
  return () => {
    pending ??= getBootstrap()
      .then((bootstrap) => ({ tenant, user: bootstrap.user.name, metaHash: bootstrap.meta_hash }))
      .catch(() => {
        pending = undefined;
        return undefined;
      });
    return pending;
  };
}

// Read the session's permissions without a model. The server still checks each write.
async function lifecyclePermissions(
  call: ApiClient['callMcp'],
  doctype: string,
  signal?: AbortSignal,
) {
  try {
    const reply = await call(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'plt_get_doctype_schema', arguments: { doctype } },
      },
      signal ? { signal } : {},
    );
    if (reply.status !== 'ok' || reply.response.error || reply.response.id !== 1) return;
    const result = reply.response.result;
    const schema = result?.['structuredContent'] as
      | { doctype?: unknown; permissions?: { read?: unknown; submit?: unknown; cancel?: unknown } }
      | undefined;
    if (!result?.['isError'] && schema?.doctype === doctype && schema.permissions?.read === true)
      return schema.permissions;
  } catch {
    // A failed permission lookup must not prevent reading the record.
    return undefined;
  }
}

function withLifecyclePermissions(
  base: RecordDataAdapter,
  api: RecordRouteProps['api'],
  pageDoctype: string,
): RecordDataAdapter {
  // Keep grants local to this session and type, outside the shared schema cache.
  let grants: { submit?: unknown; cancel?: unknown } | undefined;
  return {
    ...base,
    get submitRecord() {
      return grants?.submit === true ? base.submitRecord : undefined;
    },
    get cancelRecord() {
      return grants?.cancel === true ? base.cancelRecord : undefined;
    },
    async getDocTypeMeta(params) {
      const meta = await base.getDocTypeMeta(params);
      if (params.doctype !== pageDoctype || params.signal?.aborted) return meta;
      grants = undefined;
      if (meta.schema.is_submittable && api.callMcp) {
        const rights = await lifecyclePermissions(
          api.callMcp.bind(api),
          pageDoctype,
          params.signal,
        );
        if (!params.signal?.aborted) grants = rights;
      }
      return meta;
    },
  };
}

/**
 * Record route. The `RecordView` component from the `views-record` work renders the record.
 * Requests go through the shared API client (SZ-5). The shell renders the page frame; this component
 * supplies only the content.
 * The target record in a link field opens under the target type's own module path. For example, the
 * company on a permission record goes to `/setup/company/...`. The router adds the panel path (`/panel`)
 * itself. The target page requests the record from the server; permission is checked there.
 */
export default function RecordRoute({ api, tenant, module, doctype, name }: RecordRouteProps) {
  const locale = useLanguage();
  const pageDoctype = doctypeFromSlug(doctype);
  const adapter = useMemo(() => {
    const getBootstrap = api.getBootstrap?.bind(api);
    const cached =
      getBootstrap && tenant
        ? {
            // Only record adapters write to the shared cache, so its entries are always `CachedSchema`.
            schemaCache: sharedSchemaCache as SchemaCache<CachedSchema>,
            schemaScope: bootstrapScope(getBootstrap, tenant),
          }
        : {};
    // Every write of the form (save, submit, cancel, action) reloads the list beside it (VIEW-13).
    const requestDocument: typeof api.requestDocument = async (request) => {
      const response = await api.requestDocument(request);
      if (response.ok && request.method !== 'GET') recordChanges.forEach((tell) => tell());
      return response;
    };
    // CW-P188: permitted module actions come from the server notice. No module code runs here.
    const base = {
      ...createDocumentRecordAdapter({ api: { requestDocument }, locale, ...cached }),
      listRecordActions: actionReader({ requestDocument }),
    };
    return withLifecyclePermissions(base, api, pageDoctype);
  }, [api, tenant, locale, pageDoctype]);
  const renderRecordLink = useCallback(
    (target: RecordLinkTarget, children: ReactNode) => {
      const slug = slugFromDoctype(target.doctype);
      if (!slug) return null;
      return (
        <ModuleRecordLink
          adapter={adapter}
          knownModule={target.doctype === pageDoctype && module ? module : undefined}
          doctype={target.doctype}
          slug={slug}
          name={target.name}
        >
          {children}
        </ModuleRecordLink>
      );
    },
    [adapter, module, pageDoctype],
  );
  // CW-P41: the form gives its masked draft to the support share. Without a share, none is built.
  const sharing = useScreenShareActive();
  // CW-P76: the company (tenant) and the session client are part of the form's identity. The
  // language is not: a language change keeps the draft, a change of company starts a fresh form.
  const contextKey = `${tenant ?? ''}::${clientId(api)}`;
  const [shareEntry, setShareEntry] = useState<{
    context: string;
    state: RecordShareState | null;
  } | null>(null);
  const share = shareEntry?.context === contextKey ? shareEntry.state : null;
  const reportShare = useCallback(
    (state: RecordShareState | null) => setShareEntry({ context: contextKey, state }),
    [contextKey],
  );
  const recordName = decode(name);
  // The list beside the record deleted it. The form is built again, and the server answers "not found".
  const [deletions, setDeletions] = useState(0);
  useEffect(() => {
    const check = (deleted?: readonly string[]) => {
      if (deleted?.includes(recordName)) setDeletions((n) => n + 1);
    };
    recordChanges.add(check);
    return () => {
      recordChanges.delete(check);
    };
  }, [recordName]);
  const names = useDisplayNames();
  useDocumentTitle(`${names.record(pageDoctype, recordName)} - ${names.title(pageDoctype)}`);
  // A state of the previous record is never sent with this record's address.
  // If the record name is masked, the route carries the `:name` placeholder instead of the name.
  const shared = useMemo<SharedRecordState | null>(() => {
    if (!sharing || !share || share.doctype !== pageDoctype) return null;
    if (share.name !== null && share.name !== recordName) return null;
    const route =
      share.name === null
        ? `${routes.record(module, doctype, '')}:name`
        : routes.record(module, doctype, recordName);
    return { ...share, route };
  }, [sharing, share, module, doctype, pageDoctype, recordName]);
  useScreenSharePart('record', shared);
  // "Amend" saves a copy under a new name. The address moves to the copy, and Back returns to the
  // cancelled record. A normal save never moves the address.
  const guarded = useContext(DataRouterContext) !== null;
  const navigate = useNavigate();
  const { search } = useLocation();
  const openCopy = useCallback(
    (saved: RecordDocument) => {
      void navigate(`${routes.record(module, doctype, saved.name)}${search}`);
    },
    [navigate, module, doctype, search],
  );
  return (
    <RecordView
      key={`${contextKey}::${deletions}`}
      doctype={pageDoctype}
      name={recordName}
      locale={locale}
      adapter={adapter}
      renderRecordLink={renderRecordLink}
      onAmended={openCopy}
      leaveGuard={guarded ? leaveGuard : undefined}
      onScreenState={sharing ? reportShare : undefined}
      blocks={<ModuleRecordBlocks doctype={pageDoctype} name={recordName} />}
    />
  );
}
