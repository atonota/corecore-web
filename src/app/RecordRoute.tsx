import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { ApiClient } from '@/api';
import { type SchemaCache, type SchemaScope, sharedSchemaCache } from '@/api/schema-cache';
import { routes } from '@/shell/paths';
import {
  type SharedRecordState,
  useScreenShareActive,
  useScreenSharePart,
} from '@/shell/screen-share';
import type { RecordAddress } from '@/shell/view-data';
import {
  type CachedSchema,
  createDocumentRecordAdapter,
  type RecordDataAdapter,
  type RecordLinkTarget,
  type RecordShareState,
  RecordView,
} from '@/views/record';

import { useLanguage } from './locale';
import { slugFromDoctype } from './record-slug';
import { doctypeFromSlug, moduleSlug } from './view-data';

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
  const metaLanguage = language === 'tr' ? 'tr' : 'en';
  const [resolved, setResolved] = useState<{ doctype: string; module: string | undefined }>();
  useEffect(() => {
    if (knownModule) return;
    const controller = new AbortController();
    adapter
      .getDocTypeMeta({ doctype, language: metaLanguage, signal: controller.signal })
      .then((meta) => {
        if (controller.signal.aborted) return;
        const module = meta.schema.module ? moduleSlug(meta.schema.module) : '';
        setResolved({ doctype, module: module || undefined });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolved({ doctype, module: undefined });
      });
    return () => controller.abort();
  }, [adapter, knownModule, doctype, metaLanguage]);
  const module = knownModule ?? (resolved?.doctype === doctype ? resolved.module : undefined);
  if (!module) return <>{children}</>;
  return <Link to={routes.record(module, slug, name)}>{children}</Link>;
}

export interface RecordRouteProps extends RecordAddress {
  /** The session's shared API client. Site root, CSRF store and session expiry handling come from here. */
  api: Pick<ApiClient, 'requestDocument'> & Partial<Pick<ApiClient, 'getBootstrap'>>;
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

/**
 * Record route. The `RecordView` component from the `views-record` work renders the record.
 * Requests go through the shared API client (SZ-5). The shell renders the page frame; this component
 * supplies only the content.
 * The target record in a link field opens under the target type's own module path. For example, the
 * company on a permission record goes to `/setup/company/...`. The router adds the panel path (`/panel`)
 * itself. The target page requests the record from the server; permission is checked there.
 */
export default function RecordRoute({ api, tenant, module, doctype, name }: RecordRouteProps) {
  const activeLanguage = useLanguage();
  const recordLocale = activeLanguage === 'tr' ? 'tr' : 'en';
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
    return createDocumentRecordAdapter({ api, locale: recordLocale, ...cached });
  }, [api, tenant, recordLocale]);
  const pageDoctype = doctypeFromSlug(doctype);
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
  const [share, setShare] = useState<RecordShareState | null>(null);
  const recordName = decode(name);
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
  return (
    <RecordView
      doctype={pageDoctype}
      name={recordName}
      locale={recordLocale}
      adapter={adapter}
      renderRecordLink={renderRecordLink}
      onScreenState={sharing ? setShare : undefined}
    />
  );
}
