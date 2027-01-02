import { createContext } from 'react';
import type { ComponentType } from 'react';

import type { AgentSource, AgentTransport } from '@/ai/agent/types';
import type { TranslationReportRequest } from '@/api';
import type { ConductorClient } from '@/api/conductor-client';
import type { ModuleEnvironment } from '@/modules';
import type { SaveLanguage } from '@/app/locale';
import type { CollectionDefinition, CollectionSource, SavedView } from '@/views/collection';

import type { ShellProduct } from '../products';

/** URL segments of the list route. Mapping is the provider's job. */
export interface CollectionAddress {
  module: string;
  doctype: string;
}

export interface ShellCollectionData {
  /** The session checks create access before either entry point renders. */
  creation?: {
    allowed: (doctype: string, signal: AbortSignal) => Promise<boolean>;
    Form: ComponentType<CollectionAddress>;
  };
  /** Fetches the collection definition for the DocType in the URL. Honours the abort signal. */
  loadDefinition: (
    address: CollectionAddress,
    signal: AbortSignal,
  ) => Promise<CollectionDefinition>;
  /** The source that forwards list requests to the server. */
  source: CollectionSource;
  /**
   * Reads the user's saved views of a DocType from the server (G-70).
   * If absent or the request fails, the list offers only the view of all records.
   */
  loadSavedViews?: (doctype: string, signal: AbortSignal) => Promise<readonly SavedView[]>;
  /** Saves the current list query under a name (CW-P168). Resolves with every view after the write. */
  saveSavedView?: (
    doctype: string,
    view: Pick<SavedView, 'label' | 'query'>,
    signal: AbortSignal,
  ) => Promise<readonly SavedView[]>;
  /**
   * Display name of the type in the URL. Before the definition arrives (loading and error screens) this is the page header.
   * Example: `/satis/teklif` -> `Teklif`. If absent, the header is the generic "Records" title.
   */
  title?: (address: CollectionAddress) => string;
}

/** A list link in a sidebar group. */
export interface ShellSidebarLink {
  /** Name shown in the menu. */
  label: string;
  /** Frappe DocType name. The URL segment is derived from it. */
  doctype: string;
}

/** A sidebar group in the server's boot data. Mapping is the app entry's job. */
export interface ShellSidebar {
  id: string;
  label: string;
  /** First segment of the list URL. Example: `selling`. */
  module: string;
  links: ShellSidebarLink[];
}

/** A versioned module screen from the manifest (CC-P404). The server checked its file digest. */
export interface ModuleScreen {
  app: string;
  id: string;
  title: string;
  /** Panel path. */
  route: string;
  file: string;
  version: string;
  sha256: string;
}

export interface ShellNavigationData {
  /**
   * Fetches the menu groups. Returns an empty list if there is no data or the server refuses the request.
   * On any other failure the promise is rejected. The shell then keeps the menu it has.
   * Examples: no network, a 500 reply, a 429 reply.
   * `onTypeNames` gets the display names of the record types outside the menu, before the promise resolves.
   * It also gets the display names of the roles, which are empty for a user who does not manage permissions.
   * It gets `null` if the server refuses the request: then no display name is known.
   */
  loadSidebars: (
    signal: AbortSignal,
    onTypeNames?: (
      names: Readonly<Record<string, string>> | null,
      roles?: Readonly<Record<string, string>>,
    ) => void,
  ) => Promise<ShellSidebar[]>;
  /**
   * Returns which of the given DocType names the user can read (G-94).
   * The server makes the decision. If the server refuses the request, the type counts as unreadable.
   * On any other failure the promise is rejected. The shell then keeps the set it has.
   * Without a connection, the menu does not show pages that require permission.
   */
  loadReadable?: (doctypes: readonly string[], signal: AbortSignal) => Promise<ReadonlySet<string>>;
  /**
   * Asks the server whether the account is a reseller account (G-169, G-170, AJA-945).
   * If the reseller customer list endpoint returns 200, the account is a reseller. An empty list also counts as reseller.
   * If the endpoint returns 403, the account is a tenant account. On any other error the promise is rejected.
   */
  loadAccountKind?: (signal: AbortSignal) => Promise<AccountKind>;
  /**
   * Asks Press whether the person's role allows billing (`allow_billing`, CW-P34).
   * Absent when the live invoice setting is off. Then the menu does not show the invoices page.
   * A rejected promise also keeps the page hidden.
   */
  loadBillingAccess?: (signal: AbortSignal) => Promise<boolean>;
  /**
   * Tells whether the person has the operator role (CW-P37). The role comes from the boot data.
   * `false` or a rejected promise keeps operator mode closed. No operator endpoint is called here.
   */
  loadOperatorAccess?: (signal: AbortSignal) => Promise<boolean>;
  /**
   * Fetches the workspace products the user can open, for example mail and calendar.
   * Returns an empty list if the server refuses the request. On any other failure the promise is rejected.
   */
  loadProducts?: (signal: AbortSignal) => Promise<ShellProduct[]>;
  /**
   * Reads the module screens of manifest version 1 (CW-P80). The server leaves out refused screens and
   * screens the user may not see. A refused request gives an empty list; other failures reject.
   */
  loadModuleScreens?: (signal: AbortSignal) => Promise<ModuleScreen[]>;
}

/** Account type. `reseller` is a reseller account, `tenant` is a tenant account. */
export type AccountKind = 'reseller' | 'tenant';

/** URL segments of the record route. */
export interface RecordAddress {
  module: string;
  doctype: string;
  /** The record name in the URL, in its encoded form. */
  name: string;
}

export interface ShellRecordData {
  /** The component that renders the record. The app entry lazy-loads it. */
  Component: ComponentType<RecordAddress>;
}

/**
 * The data connection the shell gives to views.
 * The shell does not create an API client. The app entry (`src/app/`) provides the connection.
 */
/** The signed-in person. The user card shows this. */
export interface ShellAccount {
  /** Frappe user ID. Example: `kisi@example.test`. */
  user: string;
  /** Display name. If absent, the card shows the user ID. */
  fullName?: string;
}

/**
 * A workspace. In this version the workspace is the session's tenant (Frappe site).
 * Example: `{ id: 'acme.atonota.net', name: 'acme.atonota.net' }`.
 */
export interface ShellWorkspace {
  id: string;
  name: string;
  /** Short note below the name. If absent, the note line is not drawn. */
  note?: string;
}

/** Workspace switcher data. With a single item the switcher appears plain, without a dropdown. */
export interface ShellWorkspaceData {
  items: ShellWorkspace[];
  /** ID of the open workspace. */
  current: string;
  /** Called when another workspace is selected. If absent, the selection changes only on screen. */
  select?: (id: string) => void;
}

/** AI credit. The numbers come from the server. */
export interface ShellCredit {
  used: number;
  total: number;
}

export interface ShellCreditData {
  /** Reads the credit. Returns `null` if there is no endpoint or the response is invalid; the counter is hidden. */
  load: (signal: AbortSignal) => Promise<ShellCredit | null>;
}

/**
 * Help from the server (G-138). Field names match the names in the contract.
 * Without a link the value is `null`. The panel also drops unsafe addresses.
 */
export interface ShellHelpAnswer {
  title: string | null;
  content: string | null;
  tour_url: string | null;
  doc_url: string | null;
  support_url: string | null;
  /**
   * The server found no help for this field and offered the "request help" action (`request_help`).
   * The panel then shows the `requestHelp` button. The button opens the assistant panel.
   */
  requestHelp?: boolean;
}

/**
 * A wrong translation report (CW-P20). It is the contract's `TranslationReportRequest` (CC-P312).
 * `context` holds the catalogue key, the catalogue version and the page path without query string.
 */
export type TranslationReport = TranslationReportRequest;

/** Server connection of the help panel. Without it the panel shows only the field description. */
export interface ShellHelpData {
  /**
   * Reads field help. Returns `null` if the field cannot be read.
   * Returns an answer without text if there is no help. The answer has `requestHelp` if the server offered that action.
   */
  loadField: (
    query: { doctype: string; fieldname: string },
    signal: AbortSignal,
  ) => Promise<ShellHelpAnswer | null>;
  /** Reads component help. Returns `null` if the component has no help. */
  loadComponent: (componentId: string, signal: AbortSignal) => Promise<ShellHelpAnswer | null>;
  /**
   * General support link (G-138, AJA-6226 F8). The tenant setting gives it. The code has no fixed address.
   * A topic without help shows this link as the "Support request" row. Without it there is no row.
   */
  supportUrl?: string | null;
  /**
   * Sends a wrong translation report (CW-P20). Rejects with the HTTP `status` if the server refuses it.
   * `created` is false when the user had reported the same text before. Without it there is no button.
   */
  reportTranslation?: (
    report: TranslationReport,
    signal: AbortSignal,
  ) => Promise<{ created: boolean }>;
}

/** A global search hit (G-93). Fields come from Frappe's `global_search.search` endpoint. */
export interface ShellSearchHit {
  doctype: string;
  /** Record name. */
  name: string;
  /** Text shown for the hit. If the server sends no title, it is the record name. */
  title: string;
  /** Matching text from the record. */
  content?: string;
  /** Address of the record page. If absent, the hit is shown as plain text without a link. */
  href?: string;
}

/**
 * Global search connection of the command field (G-93).
 * The permission filter stays on the server. The panel does not filter hits by itself.
 */
export interface ShellSearchData {
  /** Searches all records. Rejects if the request fails. */
  search: (text: string, signal: AbortSignal) => Promise<ShellSearchHit[]>;
}

/** Notification connection of the shell (G-93). */
export interface ShellNotificationData {
  push?: {
    applicationServerKey: string;
    save(subscription: PushSubscription): Promise<void>;
    remove(subscription: PushSubscription): Promise<void>;
  };
  /** Reads the user's unread notification count. Rejects if the request fails. */
  loadUnreadCount: (signal: AbortSignal) => Promise<number>;
}

export interface ShellViewData {
  /** Workspace switcher. If absent, only the logo is shown. */
  workspaces?: ShellWorkspaceData;
  /** AI credit counter. If absent, the counter is hidden. */
  credit?: ShellCreditData;
  /** AI Studio connection. If absent, AI Studio shows "not connected". */
  ai?: ShellAiData;
  collection?: ShellCollectionData;
  /** Record route connection. If absent, the shell shows the sample record (test pages). */
  record?: ShellRecordData;
  /** The signed-in person. If absent, the shell shows the sample person (test pages). */
  account?: ShellAccount;
  /** Menu groups. If absent, the menu shows only pages in the route registry. */
  navigation?: ShellNavigationData;
  /**
   * Signs out. On success the browser goes to the Keycloak logout page.
   * If the request fails, the function rejects and the session stays open.
   * If absent, the shell does not draw the sign-out button (test pages).
   */
  signOut?: () => Promise<void>;
  /** Writes the chosen language to the user profile. Throws if the server rejects it. */
  saveLanguage?: SaveLanguage;
  /** Codes of enabled Language records on the signed-in site. */
  languageCodes?: readonly string[];
  profileLanguageCode?: string;
  /** Environment for module pages. The shell provides it via `ModuleProvider`. */
  modules?: ModuleEnvironment;
  /** Help content (G-138). Without it the panel draws no links. */
  help?: ShellHelpData;
  /** Global search (G-93). Without it the command field offers menu navigation only. */
  search?: ShellSearchData;
  /** Conductor chat (CW-P53). Without it the assist panel shows the sample flow. */
  conductor?: ConductorClient;
  /** Unread notifications (G-93). If absent, the counter is hidden. */
  notifications?: ShellNotificationData;
  /** Same-origin tenant logo path (`/files/...`) from bootstrap branding (G-67). */
  logoUrl?: string | null | undefined;
  /**
   * True on a trial site. Only the label changes; module pages keep their data mode.
   * Undefined until the server answers. Then the shell does not call the site live.
   */
  testSite?: boolean | undefined;
}

/** AI Studio transport and the source name shown on screen (AX-7). */
export interface ShellAiData {
  transport: AgentTransport;
  source: AgentSource;
}

export const ViewDataContext = createContext<ShellViewData | null>(null);
