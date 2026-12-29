import { createElement, lazy } from 'react';

import { type ApiClient, ApiError } from '@/api';
import type {
  RecordAddress,
  ShellAccount,
  ShellHelpAnswer,
  ShellSearchHit,
  ShellSidebar,
  ShellViewData,
  ShellWorkspaceData,
} from '@/shell/view-data';
import { readProducts } from '@/shell/products';
import type { DensityProfile } from '@/design/density';
import type { CollectionSource } from '@/views/collection/source';
import { buildBillingLiveConfig, type BillingLiveConfig } from '@/modules/billing/live-config';
import { capitalizeCode, codeSlug } from './locale/code';

import {
  resolveCountryCode,
  type PhoneDisplayStyle,
  type ServerNameOrder,
} from './locale/international';
import type { CountryRules } from './locale/country-formats';
import { readBootLocale, type MeasurementSystem, type TrendColors } from './locale/market';
import { openLanguageCodes } from './locale/language';
import { readBootBranding, type TenantBranding } from './tenant-branding';
import { readBootTerms, type TenantTerms } from './locale/messages';
import { recordCatalogError } from './locale/messages/remote-catalog';

// This file is in the initial-load chunk. The collection source and definition builder must not be in the initial load.
// The chain is fetched via `import()` only when the list route makes its first request (orchestrator addendum: initial load).
// The record adapter is likewise fetched only with the record route (`RecordRoute` lazy chunk).
const loadCollectionSource = () => import('@/views/collection/source');

/**
 * Converts a URL segment to a Frappe DocType name.
 * Example: `sales-invoice` -> `Sales Invoice`.
 */
export function doctypeFromSlug(slug: string): string {
  return decodeURIComponent(slug)
    .split(/[-\s]+/)
    .filter(Boolean)
    .map(capitalizeCode)
    .join(' ');
}

type Bootstrap = Awaited<ReturnType<ApiClient['getBootstrap']>>;
/**
 * The generated types do not carry the optional `environment` field yet. Old servers do not send it.
 * A name that the panel does not know stays undefined. So the shell does not call that site live.
 */
const isTestSite = (bootstrap: Bootstrap): boolean | undefined => {
  const { environment = 'live' } = bootstrap as { environment?: unknown };
  return environment === 'test' ? true : environment === 'live' ? false : undefined;
};
type BootstrapSidebar = Bootstrap['sidebars'][number];

/**
 * Display names of the record types that the menu does not show, in the profile language.
 * The generated types do not carry the optional `doctype_names` field yet. Old servers do not send it.
 * The server leaves out every type of `sidebars`. The menu drops some of these links, for example a
 * hidden one. Their names are read here, so no type loses its name.
 */
function readTypeNames(bootstrap: Bootstrap): Record<string, string> {
  const links = (bootstrap.sidebars ?? []).flatMap((s) => s.data.items ?? []);
  const { doctype_names: sent } = bootstrap as { doctype_names?: unknown };
  return validNames([
    ...links.map((l) => [l.link_type === 'DocType' ? l.link_to?.trim() : '', l.label] as const),
    ...entriesOf(sent),
  ]);
}

/** Display names of the roles (`role_names`). Old servers do not send the field. */
const readRoleNames = (bootstrap: Bootstrap): Record<string, string> =>
  validNames(entriesOf((bootstrap as { role_names?: unknown }).role_names));

const entriesOf = (sent: unknown): [string, unknown][] =>
  sent && typeof sent === 'object' && !Array.isArray(sent) ? Object.entries(sent) : [];

const validNames = (rows: readonly (readonly [unknown, unknown])[]): Record<string, string> =>
  Object.fromEntries(
    rows.flatMap(([raw, name]) => (text(raw) && text(name) ? [[raw, name.trim()] as const] : [])),
  );

/**
 * Converts a module name to a URL segment. Example: `Selling` -> `selling`, `Site Plan` -> `site-plan`.
 * The menu group and record link use the same conversion, so the URL matches the group in the menu.
 */
export function moduleSlug(name: string): string {
  // Locale-independent lowercasing (G-132): the Turkish rule would turn the leading `I` of `Integrations` into a dotless i (U+0131).
  // `codeSlug` is locale-independent. The URL segment does not vary with the user's language.
  return codeSlug(name);
}

/**
 * Converts a DocType name to a URL segment. Non-ASCII letters are kept. Example: `Exemple Été` -> `exemple-été`.
 * Returns `undefined` if the segment cannot be converted back to the same name; no link is rendered then.
 */
export function slugFromDoctype(doctype: string): string | undefined {
  // `codeSlug` is locale-independent. The URL segment does not vary with the user's language (G-132).
  const slug = codeSlug(doctype);
  return slug !== '' && doctypeFromSlug(slug) === doctype ? slug : undefined;
}

// Same shape as `routes.record` in `src/shell/paths.ts`. That file is not imported here.
// It pulls the module registry into the sign-in screen. Test: `src/modules/e2e/ilk-yuk.spec.ts`.
const recordHref = (module: string, doctype: string, name: string) =>
  `/${encodeURIComponent(module)}/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`;

/** Frappe's global search endpoint (G-93). The server applies the user's read permission. */
const GLOBAL_SEARCH_PATH = '/api/method/frappe.utils.global_search.search';
/** At most this many hits are requested. */
const SEARCH_LIMIT = 20;
/** Count endpoint. The `Notification Log` permission rule limits the count to the user's own notifications. */
const COUNT_PATH = '/api/method/frappe.client.get_count';

type SearchRow = Omit<ShellSearchHit, 'href'>;

const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** Reads the hit list from the search response. An invalid response is an error. */
function toSearchRows(body: unknown): SearchRow[] {
  const rows = (body as { message?: unknown } | null)?.message;
  if (!Array.isArray(rows)) throw new Error('Arama yanıtı geçersiz.');
  return rows.flatMap((row: unknown) => {
    const r = row as Record<string, unknown> | null;
    if (!r || !text(r['doctype']) || !text(r['name'])) return [];
    const name = r['name'];
    return [
      {
        doctype: r['doctype'],
        name,
        title: text(r['title']) ? r['title'] : name,
        ...(text(r['content']) ? { content: r['content'] } : {}),
      },
    ];
  });
}

const truthy = (v: number | boolean | null | undefined) => v === true || v === 1;

/**
 * Converts the sidebar rows in the bootstrap data into menu groups.
 * Only DocType links are taken; the list route opens only those. Hidden rows are skipped.
 * A type that cannot be converted back from the URL to the same name is skipped; its link would open another type.
 */
function toShellSidebar(sidebar: BootstrapSidebar): ShellSidebar | null {
  const data = sidebar.data;
  const links = (data.items ?? []).flatMap((item) => {
    const doctype = item.link_to?.trim();
    if (item.link_type !== 'DocType' || !doctype || truthy(item.hidden)) return [];
    if (doctypeFromSlug(encodeURIComponent(doctype)) !== doctype) return [];
    return [{ label: item.label?.trim() || doctype, doctype }];
  });
  const module = moduleSlug(data.module ?? sidebar.name);
  if (links.length === 0 || !module) return null;
  return { id: sidebar.name, label: data.label?.trim() || sidebar.name, module, links };
}

/** The reseller's list of linked customers. The endpoint returns 200 only for reseller roles (G-169, G-170). */
const RESELLER_PROBE_PATH = '/api/method/platform_core.api.reseller.list_customers';

/** Module action endpoint. `suite_modules` lists the open products for users with the product role. */
const MODULE_CALL_PATH = '/api/method/platform_core.api.app_modules.call';
const LIST_PRODUCTS = { module: 'suite_modules', action: 'list_products', params: {} };

// The record view is fetched in its own chunk; it loads only when the record route opens.
const NewRecord = lazy(() => import('./NewRecord'));
const RecordRoute = lazy(() => import('./RecordRoute'));

/**
 * Wires the shell's list and record routes to the shared API client. The shell does not create its own client.
 * The record route uses the same client: site root, CSRF store and session expiry handling are shared.
 */
/** Takes the fields the panel uses from the server help. */
function toHelpAnswer(reply: ShellHelpAnswer): ShellHelpAnswer {
  return {
    title: reply.title,
    content: reply.content,
    tour_url: reply.tour_url,
    doc_url: reply.doc_url,
    support_url: reply.support_url,
  };
}

/**
 * True when the server explicitly refused the request: 403 (no permission) or 404 (no such thing).
 * Only such a reply is an answer about the menu or the permissions (G-94).
 * Any other failure says nothing about them. Examples: no network, a 500 reply, a 429 reply.
 */
function isRefusal(error: unknown): boolean {
  return error instanceof ApiError && (error.kind === 'forbidden' || error.kind === 'not_found');
}

export function createShellViewData(
  api: Pick<
    ApiClient,
    | 'callMcp'
    | 'getDocType'
    | 'listDocuments'
    | 'requestDocument'
    | 'getBootstrap'
    | 'getFieldHelp'
    | 'getComponentHelp'
  >,
  /** Origin of the tenant site. It scopes the shared schema cache (G-63). */
  tenant?: string,
  /** Live invoice setting (CW-P34). The default reads the build's environment. */
  options: { billing?: BillingLiveConfig | undefined } = {
    billing: buildBillingLiveConfig(),
  },
  /** Gets the site kind from every menu reply. So a late or repeated reply corrects the label. */
  onTestSite?: (testSite: boolean | undefined) => void,
): ShellViewData {
  const billing = options.billing;
  function Record(address: RecordAddress) {
    return createElement(RecordRoute, { ...address, api, tenant });
  }
  // The shared wiring from the `views-collection` work forwards list requests to the server.
  // The wiring is set up once, on the first request.
  let pending: Promise<CollectionSource> | undefined;
  const source: CollectionSource = {
    async list(request, signal) {
      pending ??= loadCollectionSource().then((module) => module.createApiSource(api));
      return (await pending).list(request, signal);
    },
    // The server checks the delete permission per record (G-70 bulk delete).
    async remove(doctype, name, signal) {
      pending ??= loadCollectionSource().then((module) => module.createApiSource(api));
      await (await pending).remove?.(doctype, name, signal);
    },
  };
  return {
    collection: {
      creation: {
        async allowed(doctype, signal) {
          // A read-only schema tool runs as the session owner, without a model or a proposal.
          const reply = await api.callMcp(
            {
              jsonrpc: '2.0',
              id: 1,
              method: 'tools/call',
              params: { name: 'plt_get_doctype_schema', arguments: { doctype } },
            },
            { signal },
          );
          if (reply.status !== 'ok' || reply.response.error || reply.response.id !== 1)
            return false;
          const result = reply.response.result;
          const schema = result?.['structuredContent'] as
            | {
                doctype?: unknown;
                permissions?: { read?: unknown; create?: unknown };
              }
            | undefined;
          return (
            !result?.['isError'] &&
            schema?.doctype === doctype &&
            schema.permissions?.read === true &&
            schema.permissions.create === true
          );
        },
        Form: (address) => createElement(NewRecord, { ...address, api }),
      },
      async loadDefinition({ doctype }, signal) {
        const [result, module] = await Promise.all([
          api.getDocType(doctypeFromSlug(doctype), undefined, { signal }),
          loadCollectionSource(),
        ]);
        if (result.status !== 'fresh') throw new Error('DocType bilgisi alınamadı.');
        // The contract has no display name. The list route shows it (`useDisplayNames`).
        return module.createDefinition(result.meta, { label: result.meta.schema.name });
      },
      // Saved views come from the server per user (G-70). The parser is in the list chunk.
      async loadSavedViews(doctype, signal) {
        const module = await loadCollectionSource();
        return module.loadSavedViews(api, doctype, signal);
      },
      source,
      title: ({ doctype }) => doctypeFromSlug(doctype),
    },
    navigation: {
      // The menu never shows made-up groups: with no data or a refused request the list is empty.
      // Any other failure is rejected instead, so the shell can keep the menu it already has.
      async loadSidebars(signal, onTypeNames) {
        try {
          const bootstrap = await api.getBootstrap({ signal });
          onTestSite?.(isTestSite(bootstrap));
          onTypeNames?.(readTypeNames(bootstrap), readRoleNames(bootstrap));
          // G-94: a sidebar owned by an app that is not installed does not enter the menu.
          // A sidebar without an app name, or a response without an app list, is not filtered.
          const installed = new Set(bootstrap.installed_apps ?? []);
          return (bootstrap.sidebars ?? [])
            .filter((s) => !s.data.app || installed.size === 0 || installed.has(s.data.app))
            .flatMap((s) => toShellSidebar(s) ?? []);
        } catch (error) {
          if (!isRefusal(error)) throw error;
          onTypeNames?.(null);
          return [];
        }
      },
      // The definition endpoint returns 403 for a type without read permission (`platform_core.shell.metadata`).
      // A type that gets a response counts as readable. A refused type counts as not readable.
      // Any other failure is not an answer: the promise is rejected and the shell keeps what it has.
      async loadReadable(doctypes, signal) {
        const results = await Promise.all(
          doctypes.map((doctype) =>
            api.getDocType(doctype, undefined, { signal }).then(
              () => doctype,
              (error: unknown) => {
                if (isRefusal(error)) return null;
                throw error;
              },
            ),
          ),
        );
        return new Set(results.filter((d): d is string => d !== null));
      },
      // The customer list endpoint identifies a reseller account (AJA-945). The definition endpoint also returns 403 to resellers for the link type.
      // 200 means reseller, an empty list included. 403 means tenant. Any other error is propagated.
      async loadAccountKind(signal) {
        const response = await api.requestDocument({
          method: 'GET',
          path: RESELLER_PROBE_PATH,
          signal,
        });
        if (response.ok) return 'reseller';
        if (response.error.kind === 'forbidden' && response.error.status === 403) return 'tenant';
        throw response.error;
      },
      // CW-P34: Press gives the billing permission. Without the live setting nothing is asked.
      ...(billing
        ? {
            loadBillingAccess: (signal: AbortSignal) =>
              import('@/modules/billing/invoice-client').then((m) =>
                m.createInvoiceClient(billing).hasBillingAccess({ signal }),
              ),
          }
        : {}),
      // A site without the module answers with 403. That is an answer: the menu has no products.
      async loadProducts(signal) {
        const response = await api.requestDocument({
          method: 'POST',
          path: MODULE_CALL_PATH,
          body: LIST_PRODUCTS,
          signal,
        });
        if (response.ok) {
          return readProducts((response.body as { message?: unknown } | null)?.message);
        }
        if (isRefusal(response.error)) return [];
        throw response.error;
      },
    },
    record: { Component: Record },
    // Global search (G-93). The permission filter stays on the server.
    // The record page needs the type's module. The definition endpoint gives it and returns 403 for an unreadable type.
    // A hit whose type the server marks unreadable is dropped. A hit without a module stays plain text.
    search: {
      async search(query, signal) {
        const response = await api.requestDocument({
          method: 'GET',
          path: GLOBAL_SEARCH_PATH,
          query: { text: query, limit: String(SEARCH_LIMIT) },
          signal,
        });
        if (!response.ok) throw response.error;
        const rows = toSearchRows(response.body);
        const types = [...new Set(rows.map((r) => r.doctype))];
        const modules = new Map(
          await Promise.all(
            types.map((doctype) =>
              api.getDocType(doctype, undefined, { signal }).then(
                (result) =>
                  [
                    doctype,
                    result.status === 'fresh' && result.meta.schema.module
                      ? moduleSlug(result.meta.schema.module)
                      : '',
                  ] as const,
                () => [doctype, null] as const,
              ),
            ),
          ),
        );
        return rows.flatMap((row) => {
          const module = modules.get(row.doctype);
          if (module === null || module === undefined) return [];
          const slug = slugFromDoctype(row.doctype);
          return [module && slug ? { ...row, href: recordHref(module, slug, row.name) } : row];
        });
      },
    },
    notifications: {
      async loadUnreadCount(signal) {
        const response = await api.requestDocument({
          method: 'GET',
          path: COUNT_PATH,
          query: { doctype: 'Notification Log', filters: JSON.stringify([['read', '=', 0]]) },
          signal,
        });
        if (!response.ok) throw response.error;
        const count = (response.body as { message?: unknown } | null)?.message;
        if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
          throw new Error('Bildirim sayısı geçersiz.');
        }
        return count;
      },
    },
    // Help content (G-138). `none` means no help, `unavailable` means it could not be read.
    // In both cases the panel falls back to the field description and draws no links.
    // A `none` reply carries the "request help" action. The panel shows this action (AJA-6426).
    help: {
      async loadField(query, signal) {
        const reply = await api.getFieldHelp(query, { signal });
        if (reply.source === 'unavailable') return null;
        if (reply.source === 'none') {
          const answer: ShellHelpAnswer = {
            title: null,
            content: null,
            tour_url: null,
            doc_url: null,
            support_url: null,
          };
          if (reply.actions.includes('request_help')) answer.requestHelp = true;
          return answer;
        }
        return toHelpAnswer(reply);
      },
      async loadComponent(componentId, signal) {
        const reply = await api.getComponentHelp(componentId, { signal });
        return reply ? toHelpAnswer(reply) : null;
      },
    },
  };
}

/**
 * Reads the session user for the user card. The display name comes from the bootstrap data.
 * If the bootstrap data belongs to another user or the request fails, only the ID is returned.
 */
export async function loadShellAccount(
  api: Pick<ApiClient, 'getBootstrap'>,
  user: string,
  signal?: AbortSignal,
): Promise<ShellAccount> {
  try {
    const bootstrap = await api.getBootstrap(signal ? { signal } : {});
    const fullName = bootstrap.user.full_name?.trim();
    if (bootstrap.user.name === user && fullName) return { user, fullName };
  } catch {
    /* If the name cannot be read, the card shows the ID. */
  }
  return { user };
}

/**
 * Writes the chosen language to the signed-in user's profile (AJA-1772).
 * The save uses the `languages[].code` value the site reports (AJA-5773).
 * The request is a target state: sending the same language twice gives the same profile.
 * Frappe's standard save endpoint is used. The server checks permission.
 * If the server refuses, the shared error is thrown. The screen stays in the old language.
 */
export async function saveUserLanguage(
  api: Pick<ApiClient, 'requestDocument'>,
  user: string,
  code: string,
  signal: AbortSignal,
): Promise<void> {
  const response = await api.requestDocument({
    method: 'PUT',
    path: `/api/v2/document/User/${encodeURIComponent(user)}`,
    body: { language: code },
    signal,
  });
  if (!response.ok) throw response.error;
}

/** The user's language, time zone, currency, region and measurement system from the boot data. */
export interface UserLocale {
  /** Raw language. The language context resolves it. */
  language: string;
  profileLanguageCode: string;
  languageCodes: readonly string[];
  time_zone: string;
  currency: string | null;
  /** Region subtag of the UI language from the `locale` field. Absent on old servers. */
  region?: string;
  /** ISO 3166-1 alpha-2 country of the user or company. Never derived from the UI language. */
  country_code: string | null;
  /** Measurement system from the `locale` field. Absent on old servers. */
  measurement_system?: MeasurementSystem;
  /** Person name order from the `locale` field. Absent on old servers. */
  name_order?: ServerNameOrder;
  /** Phone display style from the `locale` field. Absent on old servers. */
  phone_format?: PhoneDisplayStyle | 'local';
  /** Tenant branding from the `branding` field (G-63, G-67). */
  branding: TenantBranding;
  /** Colours of a rise and a fall from the `locale` field (CC-P275). Absent on old servers. */
  trend_colors?: TrendColors;
  /** Tenant terminology overrides from the `terms` field (CC-P304). Absent on old servers. */
  terms?: TenantTerms | null;
  /** Screen density suggestion from the `locale` field (CC-P275). Absent on old servers. */
  density_hint?: DensityProfile;
  /** Formats of the user's country. Absent if the server sends neither `formats` nor a region. */
  country?: CountryRules;
  /** The server calls this site a trial site (`environment: "test"`). */
  testSite: boolean | undefined;
  /** The server has the message catalogue endpoint. Without this flag the panel does not ask for it. */
  messageCatalog: boolean;
}

/**
 * Reads the session user's language and the site's time zone and currency from the bootstrap data (IC-12, IC-13).
 * If the bootstrap data belongs to another user or the request fails, nothing is returned.
 */
export async function loadUserLocale(
  api: Pick<ApiClient, 'getBootstrap'>,
  user: string,
  signal?: AbortSignal,
): Promise<UserLocale | undefined> {
  try {
    const bootstrap = await api.getBootstrap(signal ? { signal } : {});
    if (bootstrap.user.name === user) {
      // The `locale` field is new (AJA-1766). The generated types do not carry it yet; it is read with checks.
      // Each new value wins over its old field. A missing value falls back to the old field.
      const raw = (bootstrap as { locale?: { formats?: unknown } | null }).locale;
      const locale = readBootLocale(raw);
      const region = locale.region ?? undefined;
      const bootRecord = bootstrap as unknown as Record<string, unknown>;
      const field = (source: unknown, key: string): unknown =>
        typeof source === 'object' && source !== null
          ? (source as Record<string, unknown>)[key]
          : undefined;
      const company = bootRecord['company'];
      // Phone and person name rules follow the user's or company's country field, never the UI language (`locale.region`).
      const countryCode =
        [
          field(bootstrap.user, 'country'),
          field(bootstrap.user, 'country_code'),
          locale.user_country,
          field(company, 'country'),
          field(company, 'country_code'),
          locale.company_country,
          locale.billing_country,
        ]
          .map(resolveCountryCode)
          .find(Boolean) ?? null;
      // The first page does not download the country's code. If it does not arrive, the UI language decides.
      const country =
        raw?.formats || locale.region
          ? await import('./locale/country-formats').then(
              ({ readCountry }) => readCountry(raw?.formats, locale.region),
              () => undefined,
            )
          : undefined;
      const branding = readBootBranding((bootstrap as { branding?: unknown }).branding);
      const terms = readBootTerms(bootstrap, (reason) =>
        recordCatalogError({ locale: bootstrap.user.language || 'unknown', reason }),
      );
      return {
        language: locale.language_tag ?? bootstrap.user.language,
        profileLanguageCode: bootstrap.user.language,
        languageCodes: openLanguageCodes(bootstrap),
        time_zone: locale.time_zone ?? bootstrap.formatting.time_zone,
        currency: locale.transaction_currency ?? bootstrap.formatting.currency,
        ...(region ? { region } : {}),
        country_code: countryCode,
        ...(locale.measurement_system ? { measurement_system: locale.measurement_system } : {}),
        ...(locale.name_order ? { name_order: locale.name_order } : {}),
        ...(locale.phone_format ? { phone_format: locale.phone_format } : {}),
        branding,
        ...(locale.trend_colors ? { trend_colors: locale.trend_colors } : {}),
        terms,
        ...(locale.density_hint ? { density_hint: locale.density_hint } : {}),
        ...(country ? { country } : {}),
        testSite: isTestSite(bootstrap),
        messageCatalog: (bootstrap as { message_catalog?: unknown }).message_catalog === true,
      };
    }
  } catch {
    /* If the bootstrap data cannot be read, the screen stays in the fallback language and the browser's time zone. */
  }
  return undefined;
}

/**
 * Data for the workspace switcher. In this version the workspace is the session's tenant (Frappe site).
 * The name is the host name of the site URL. Example: `https://acme.atonota.net` -> `acme.atonota.net`.
 * The server has no endpoint listing a user's multiple tenants; the list has a single item.
 * If the URL cannot be parsed, no data is returned; the switcher shows only the logo.
 */
export function workspaceFromSite(siteUrl: string): ShellWorkspaceData | undefined {
  let host: string;
  try {
    host = new URL(siteUrl).hostname;
  } catch {
    return undefined;
  }
  if (!host) return undefined;
  return { items: [{ id: host, name: host }], current: host };
}
