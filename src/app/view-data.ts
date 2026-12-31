import { createElement, lazy } from 'react';

import { type ApiClient, ApiError } from '@/api';
import type { ConductorClient } from '@/api/conductor-client';
import type {
  RecordAddress,
  ShellAccount,
  ShellHelpAnswer,
  ShellSearchHit,
  ShellViewData,
  ShellWorkspaceData,
} from '@/shell/view-data';
import { readProducts } from '@/shell/products';
import type { DensityProfile } from '@/design/density';
import type { CollectionSource } from '@/views/collection/source';
import { buildBillingLiveConfig, type BillingLiveConfig } from '@/modules/billing/live-config';
import { isOperator } from '@/modules/operator/model';
import { codeSlug } from './locale/code';

import { resolveCountryCode, type ServerNameOrder } from './locale/person-name';
import type { PhoneDisplayStyle } from './locale/phone';
import type { CountryRules } from './locale/country-formats';
import { profilePreferences, type FormatPreferences } from './locale/preferences';
import { readBootLocale, type MeasurementSystem, type TrendColors } from './locale/market';
import { openLanguageCodes } from './locale/language';
import { readBootBranding, type TenantBranding } from './tenant-branding';
import { readBootTerms, type TenantTerms } from './locale/messages';
import { recordCatalogError } from './locale/messages/remote-catalog';
import { doctypeFromSlug, moduleSlug, toShellSidebars } from './sidebar-menu';

export { doctypeFromSlug, moduleSlug };

// This file is in the initial-load chunk. The collection source and definition builder must not be in the initial load.
// The chain is fetched via `import()` only when the list route makes its first request (orchestrator addendum: initial load).
// The record adapter is likewise fetched only with the record route (`RecordRoute` lazy chunk).
const loadCollectionSource = () => import('@/views/collection/source');
const loadConductorClient = () => import('@/api/conductor-client');

type Bootstrap = Awaited<ReturnType<ApiClient['getBootstrap']>>;
/**
 * The generated types do not carry the optional `environment` field yet. Old servers do not send it.
 * A name that the panel does not know stays undefined. So the shell does not call that site live.
 */
const isTestSite = (bootstrap: Bootstrap): boolean | undefined => {
  const { environment = 'live' } = bootstrap as { environment?: unknown };
  return environment === 'test' ? true : environment === 'live' ? false : undefined;
};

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

/** The reseller's list of linked customers. The endpoint returns 200 only for reseller roles (G-169, G-170). */
const RESELLER_PROBE_PATH = '/api/method/platform_core.api.reseller.list_customers';

/** Module action endpoint. `suite_modules` lists the open products for users with the product role. */
const MODULE_CALL_PATH = '/api/method/platform_core.api.app_modules.call';
const MANIFEST_PATH = '/api/method/platform_core.api.app_modules.get_manifest';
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
    | 'reportTranslation'
    | 'getProposal'
    | 'approveProposal'
    | 'rejectProposal'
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
  // CW-P37: the menu's boot request in flight. The operator check reuses it, so a refresh still
  // sends one boot request for the menu and the operator role together.
  let menuBoot: Promise<Bootstrap> | undefined;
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
  // The conductor client is loaded on the first message, not with the shell (CW-P53).
  let conductorClient: Promise<ConductorClient> | undefined;
  const conductor = () =>
    (conductorClient ??= loadConductorClient().then((module) => module.createConductorClient(api)));
  return {
    conductor: {
      ask: async (message, history, signal) => (await conductor()).ask(message, history, signal),
      decide: async (id, decision, signal) => (await conductor()).decide(id, decision, signal),
    },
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
          const boot = api.getBootstrap({ signal });
          menuBoot = boot;
          const bootstrap = await boot;
          onTestSite?.(isTestSite(bootstrap));
          onTypeNames?.(readTypeNames(bootstrap), readRoleNames(bootstrap));
          return toShellSidebars(bootstrap.sidebars ?? [], bootstrap.installed_apps ?? []);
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
      // CW-P37: operator mode opens only for the operator role in the boot data. A truncated boot
      // response has no roles, so the mode stays closed. No operator endpoint is called here.
      async loadOperatorAccess(signal) {
        const shared = menuBoot;
        if (shared) {
          try {
            return isOperator((await shared).user.roles);
          } catch (error) {
            // The menu request may be cancelled by a menu refresh. Then this check asks on its own.
            if (signal.aborted) throw error;
          }
        }
        return isOperator((await api.getBootstrap({ signal })).user.roles);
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
      // CW-P80: module screens of the versioned manifest (CC-P404). The parser stays in its own chunk.
      async loadModuleScreens(signal) {
        const response = await api.requestDocument({
          method: 'GET',
          path: MANIFEST_PATH,
          query: { version: '1' },
          signal,
        });
        if (!response.ok) {
          if (isRefusal(response.error)) return [];
          throw response.error;
        }
        const { parseManifest, isVersionedScreen } = await import('@/modules/app-modules/model');
        let manifest;
        try {
          manifest = parseManifest((response.body as { message?: unknown } | null)?.message);
        } catch {
          throw new ApiError({ kind: 'invalid_response', status: response.status });
        }
        return manifest.apps.flatMap(({ name, screens }) =>
          screens.filter(isVersionedScreen).map(({ permission: _, ...s }) => ({ app: name, ...s })),
        );
      },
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
      // CW-P20, CC-P312: `report_translation` of the help contract. Any signed-in user may call it.
      async reportTranslation(report, signal) {
        return { created: (await api.reportTranslation(report, { signal })).created };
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
  /** Display settings for this session, independent of catalogue selection. */
  preferences?: FormatPreferences;
  /** Language of the user's record text. */
  contentLanguage?: string;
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
  /** The server takes missing key counts (CC-P317, `missing_key_report`). Without it none are sent. */
  missingKeyReport: boolean;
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
      // Each new value wins over its old field. A missing value falls back to the old field.
      const raw = bootstrap.locale;
      const locale = readBootLocale(raw);
      // Phone and person name rules follow the user's, then the company's country, then the
      // billing country. They never follow the UI language (`locale.region`).
      const { user, company } = bootstrap as unknown as Record<string, Record<string, unknown>>;
      const sent = (raw ?? {}) as Record<string, unknown>;
      const countryCode =
        [
          user?.['country'],
          user?.['country_code'],
          sent['user_country'],
          company?.['country'],
          company?.['country_code'],
          sent['company_country'],
          sent['billing_country'],
        ]
          .map(resolveCountryCode)
          .find(Boolean) ?? null;
      const tag = locale.language_tag ?? bootstrap.user.language;
      const preferences = profilePreferences(tag, raw?.formatting_preferences);
      const hasPreferences = Object.keys(preferences).length > 0;
      // The first page does not download the country's code. If it does not arrive, the UI language decides.
      const country =
        raw?.formats || locale.region || hasPreferences
          ? await import('./locale/country-formats').then(
              ({ readCountry }) => readCountry(raw?.formats, locale.region, preferences),
              () => undefined,
            )
          : undefined;
      const branding = readBootBranding((bootstrap as { branding?: unknown }).branding);
      const terms = readBootTerms(bootstrap, (reason) =>
        recordCatalogError({ locale: bootstrap.user.language || 'unknown', reason }),
      );
      return {
        language: tag.replace(/-u-.*/i, ''),
        ...(hasPreferences && { preferences }),
        ...(typeof raw?.content_language === 'string' && { contentLanguage: raw.content_language }),
        profileLanguageCode: bootstrap.user.language,
        languageCodes: openLanguageCodes(bootstrap),
        time_zone: locale.time_zone ?? bootstrap.formatting.time_zone,
        currency: locale.transaction_currency ?? bootstrap.formatting.currency,
        ...(locale.region ? { region: locale.region } : {}),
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
        missingKeyReport:
          (bootstrap as { missing_key_report?: unknown }).missing_key_report === true,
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
