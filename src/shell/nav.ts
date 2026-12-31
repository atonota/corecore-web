/**
 * Sidebar menu. The menu only shows pages that can be opened.
 *
 * 1. Parameterless pages from the route registry come first. Module entries are in this list too.
 * 2. Then come the sidebar groups from the server's boot data. Groups lead to list pages.
 * 3. All links pass through the `permittedNav` filter (G-94). An unreadable page does not appear in the menu.
 *
 * Sample groups (`sampleNav`) appear only on the test page. The live menu has no made-up counts.
 */
import { FileText, Rows, SquaresFour } from '@phosphor-icons/react';

import {
  applyTenantTerms,
  deriveBilingualGlossary,
  getActiveTenantTerms,
  localeBundle,
  translate,
  type AppLanguage,
  type MessageKey,
  type TenantTerms,
} from '@/app/locale';

import {
  BILLING_ACCESS,
  moduleRegistrations,
  OPERATOR_ACCESS,
  PURCHASING_DOCTYPES,
  PURCHASING_MODULE,
  PURCHASING_SECTION_LABEL,
  purchasingDocuments,
  RESELLER_LINK_DOCTYPE,
} from '@/modules';

import { type DisplayNames, sharedNames } from './display-names';
import { menuGroups } from './menu-groups';
import { routes } from './paths';
import { menuEntries, routeRegistry } from './routes';
import type { NavEntry, NavGroup, NavLeaf } from './sampleData';
import type { ModuleScreen, ShellSidebar } from './view-data';

/** Menu links from the route registry. `menuEntries` removes the test pages. */
/** Module path and the DocType names that need read permission. Source: `src/modules/registry.ts`. */
const moduleRules = new Map(
  moduleRegistrations.map((m) => [
    m.path,
    { requires: m.requires ?? [], excludes: m.excludes ?? [] },
  ]),
);

/**
 * DocType names the menu asks the definition endpoint about: `requires` and `excludes`. Each name appears once.
 * The reseller link type is not in this list (AJA-945). The definition endpoint returns 403 for this type to resellers too.
 * The customer list endpoint identifies a reseller account (`loadAccountKind`).
 * The billing permission is not a DocType either. Press gives it (`loadBillingAccess`, CW-P34).
 */
export const requiredDocTypes: readonly string[] = [
  ...new Set([
    ...moduleRegistrations.flatMap((m) => [...(m.requires ?? []), ...(m.excludes ?? [])]),
    ...PURCHASING_DOCTYPES,
  ]),
].filter(
  (doctype) =>
    doctype !== RESELLER_LINK_DOCTYPE && doctype !== BILLING_ACCESS && doctype !== OPERATOR_ACCESS,
);

export const routeNav: NavEntry[] = menuEntries(routeRegistry).map((r): NavEntry => {
  const { requires = [], excludes = [] } = moduleRules.get(r.path) ?? {};
  return {
    kind: 'link',
    id: `route-${r.path}`,
    label: r.label,
    ...(r.labels ? { labels: r.labels } : {}),
    ...(r.labelKey ? { labelKey: r.labelKey } : {}),
    to: r.path,
    icon: r.icon,
    ...(requires.length > 0 ? { requires } : {}),
    ...(excludes.length > 0 ? { excludes } : {}),
  };
});

/** Link rule: all required types are readable and none of the excluding types is readable. */
function leafAllowed(
  rule: { requires?: readonly string[]; excludes?: readonly string[] },
  readable: ReadonlySet<string>,
): boolean {
  return (
    (rule.requires ?? []).every((d) => readable.has(d)) &&
    !(rule.excludes ?? []).some((d) => readable.has(d))
  );
}

/**
 * Page gate (G-94, G-169). A module page opens under the same rule as the menu.
 * A non-module path passes this gate. Example: a reseller account cannot open the `/administration` page.
 */
export function moduleAllowed(path: string, readable: ReadonlySet<string>): boolean {
  const rule = moduleRules.get(path);
  return !rule || leafAllowed(rule, readable);
}

/**
 * The menu's permission filter (G-94). A link stays only if all the DocTypes it requires are readable.
 * If one of the excluding types is readable, the link is dropped (G-169). Example: a reseller does not see tenant pages.
 * A group with no links left is dropped. A link that needs no permission always stays.
 */
export function permittedNav(
  entries: readonly NavEntry[],
  readable: ReadonlySet<string>,
): NavEntry[] {
  const allowed = (l: NavLeaf) => leafAllowed(l, readable);
  return entries.flatMap((e): NavEntry[] => {
    if (e.kind === 'link') return allowed(e) ? [e] : [];
    const children = e.children.filter(allowed);
    return children.length > 0 ? [{ ...e, children }] : [];
  });
}

/**
 * Converts the server's sidebar data into menu groups.
 * `menuGroups` decides which groups and links stay. The coverage page uses the same rule.
 */
export function navFromSidebars(sidebars: readonly ShellSidebar[]): NavGroup[] {
  return menuGroups(sidebars).map((g): NavGroup => ({
    kind: 'group',
    id: `sidebar-${g.id}`,
    label: g.label,
    icon: Rows,
    module: g.module,
    children: g.links.map((l) => ({
      kind: 'link',
      id: `sidebar-${g.id}-${l.doctype}`,
      label: l.label,
      to: routes.collection(g.module, l.doctype),
      icon: FileText,
      requires: [l.doctype],
    })),
  }));
}

/** Purchasing documents (CW-P58). Each link opens the shared list of its type. */
const purchasingNav: NavGroup = {
  kind: 'group',
  id: 'purchasing',
  // `localizeNav` reads the catalogue. Translating here would load a catalogue at start.
  label: PURCHASING_SECTION_LABEL,
  labelKey: PURCHASING_SECTION_LABEL,
  icon: Rows,
  module: PURCHASING_MODULE,
  children: purchasingDocuments.map(({ doctype, labelKey }) => ({
    kind: 'link',
    id: `purchasing-${doctype}`,
    label: labelKey,
    labelKey,
    to: routes.collection(PURCHASING_MODULE, doctype),
    icon: FileText,
    requires: [doctype],
  })),
};

const isPurchasing = (leaf: NavLeaf) =>
  (leaf.requires ?? []).some((doctype) => PURCHASING_DOCTYPES.includes(doctype));

const panelPaths = new Set(routeRegistry.map((r) => r.path));

/**
 * Menu links of module screens (CW-P80). The server already filtered them by permission.
 * A screen never takes over a panel route; the first screen with a path wins.
 */
export function navFromModuleScreens(screens: readonly ModuleScreen[]): NavLeaf[] {
  const taken = new Set(panelPaths);
  return screens.flatMap((s): NavLeaf[] => {
    if (taken.has(s.route)) return [];
    taken.add(s.route);
    return [
      {
        kind: 'link',
        id: `screen-${s.app}-${s.id}`,
        label: s.title,
        to: s.route,
        icon: SquaresFour,
      },
    ];
  });
}

/**
 * Live menu: route links, module screens, purchasing documents and server groups. All pass through the permission filter.
 * A purchasing type in a server group appears once, in the purchasing group.
 */
export function buildShellNav(
  groups: readonly NavGroup[],
  readable: ReadonlySet<string>,
  screens: readonly NavLeaf[] = [],
): NavEntry[] {
  const server = groups.map((g) => ({
    ...g,
    children: g.children.filter((l) => !isPurchasing(l)),
  }));
  return permittedNav([...routeNav, ...screens, purchasingNav, ...server], readable);
}

export interface NavigationSection {
  id: 'review' | 'purchasing' | 'products' | 'management';
  label: string;
  children: NavLeaf[];
}

const ROUTE_EN_LABELS: Record<string, string> = Object.fromEntries(
  routeRegistry.flatMap((entry) => (entry.labels ? [[entry.path, entry.labels.en]] : [])),
);
const ROUTE_TR_LABELS: Record<string, string> = Object.fromEntries(
  routeRegistry.flatMap((entry) => (entry.labels ? [[entry.path, entry.labels.tr]] : [])),
);

function navGlossary(language: AppLanguage, intl: string): ReadonlyMap<string, string> {
  return language === 'tr'
    ? deriveBilingualGlossary(ROUTE_EN_LABELS, ROUTE_TR_LABELS, intl)
    : new Map();
}

/** A catalogue text in this language. `translate` applies the active tenant terms; other terms are applied once here. */
function catalogLabel(
  key: MessageKey,
  language: AppLanguage,
  terms: TenantTerms | null | undefined,
  intl: ReturnType<typeof localeBundle>['intl'],
): string {
  const text = translate(language, key);
  return terms && terms !== getActiveTenantTerms()
    ? applyTenantTerms(text, { terms, intl, context: 'shell', sourceText: translate('en', key) })
    : text;
}

/** The label of a link in this language, with active tenant terminology applied. */
export function localizeLeaf(
  leaf: NavLeaf,
  language: AppLanguage,
  terms: TenantTerms | null | undefined = getActiveTenantTerms(),
): NavLeaf {
  const intl = localeBundle(language).intl;
  if (leaf.labelKey) {
    const label = catalogLabel(leaf.labelKey, language, terms, intl);
    return label !== leaf.label ? { ...leaf, label } : leaf;
  }
  const baseLabel = leaf.labels?.[language] ?? leaf.label;
  const label = applyTenantTerms(baseLabel, {
    terms,
    intl,
    context: 'shell',
    sourceText: leaf.labels?.en,
    glossary: navGlossary(language, intl),
  });
  return label !== leaf.label ? { ...leaf, label } : leaf;
}

/** The menu in this language (AJA-3611). Server groups arrive already in the user's language. */
export function localizeNav(
  entries: readonly NavEntry[],
  language: AppLanguage,
  terms: TenantTerms | null | undefined = getActiveTenantTerms(),
): NavEntry[] {
  const intl = localeBundle(language).intl;
  const glossary = navGlossary(language, intl);
  return entries.map((entry) => {
    if (entry.kind === 'link') return localizeLeaf(entry, language, terms);
    const groupLabel = entry.labelKey
      ? catalogLabel(entry.labelKey, language, terms, intl)
      : applyTenantTerms(entry.label, { terms, intl, context: 'shell', glossary });
    return {
      ...entry,
      label: groupLabel,
      children: entry.children.map((leaf) => localizeLeaf(leaf, language, terms)),
    };
  });
}

/**
 * Reads the display names from the menu groups, so a page and its menu link never differ.
 * `typeNames` holds the types outside the menu. It is `null` while no menu data is known.
 * `roleNames` holds the display names of the roles.
 */
export function displayNamesFrom(
  menuGroups: readonly NavGroup[],
  language: AppLanguage,
  terms: TenantTerms | null | undefined = getActiveTenantTerms(),
  typeNames: Readonly<Record<string, string>> | null = {},
  roleNames: Readonly<Record<string, string>> = {},
): DisplayNames {
  const intl = localeBundle(language).intl;
  const glossary = navGlossary(language, intl);
  // The menu names come later and win.
  const doctypes = new Map(
    Object.entries(typeNames ?? {}).map(([doctype, name]) => [
      doctype,
      applyTenantTerms(name, { terms, intl, context: 'shell', glossary }),
    ]),
  );
  const groups = new Map<string, { label: string; module: string | undefined }>();
  const modules = new Map<string, string>();
  for (const entry of localizeNav(menuGroups, language, terms)) {
    if (entry.kind !== 'group') continue;
    // Several groups can share a module. The first one names it.
    if (entry.module && !modules.has(entry.module)) modules.set(entry.module, entry.label);
    for (const leaf of entry.children) {
      for (const doctype of leaf.requires ?? []) {
        doctypes.set(doctype, leaf.label);
        groups.set(doctype, { label: entry.label, module: entry.module });
      }
    }
  }
  // Terms are applied by now, so this compares the names that people see.
  // A name that equals the raw name of another type is not unique either.
  const distinct = sharedNames(doctypes, intl);
  const roles = new Map(Object.entries(roleNames));
  return {
    known: typeNames !== null,
    doctypes,
    distinct,
    groups,
    modules,
    roles: new Map([...roles, ...sharedNames(roles, intl)]),
  };
}

/** Presentation only: callers supply the result of the existing permission filter. */
export function groupNavigation(
  entries: readonly NavEntry[],
  language: AppLanguage = 'tr',
  terms: TenantTerms | null | undefined = getActiveTenantTerms(),
): NavigationSection[] {
  const intl = localeBundle(language).intl;
  // `translate` already applies the active tenant terms. Other terms are applied here, once.
  const sectionLabel = (key: MessageKey) => {
    const text = translate(language, key);
    return terms && terms !== getActiveTenantTerms()
      ? applyTenantTerms(text, { terms, intl, context: 'shell', sourceText: translate('en', key) })
      : text;
  };
  const leaves = localizeNav(entries, language, terms).flatMap((entry) =>
    entry.kind === 'link' ? [entry] : entry.children,
  );
  const sections: NavigationSection[] = [
    { id: 'review', label: sectionLabel('shell.workspace.review'), children: [] },
    { id: 'purchasing', label: sectionLabel(PURCHASING_SECTION_LABEL), children: [] },
    { id: 'management', label: sectionLabel('shell.workspace.management'), children: [] },
  ];
  const seen = new Set<string>();
  const reviewPaths = new Set(['/', '/asistan', '/panel/ai', '/ai-operations']);
  for (const leaf of leaves) {
    const path = leaf.to.replace(/\/+$/, '') || '/';
    if (seen.has(path)) continue;
    seen.add(path);
    const sectionId = reviewPaths.has(path)
      ? 'review'
      : isPurchasing(leaf)
        ? 'purchasing'
        : 'management';
    sections.find((section) => section.id === sectionId)?.children.push(leaf);
  }
  return sections.filter((section) => section.children.length > 0);
}

/** Quick action. With `to` it goes to the page. The command box previews `prompt` locally. */
export interface QuickAction {
  key: string;
  label: string;
  to?: string;
  prompt?: string;
}

/** At most this many quick actions appear below the command field. */
export const QUICK_ACTION_LIMIT = 3;

/**
 * Quick actions come from the server's sidebar groups.
 * The shell first passes the groups through the `permittedNav` filter. The menu and quick actions use the same filter.
 * So a page the user cannot open never becomes a quick action. Without data the list is empty.
 */
export function quickActionsFrom(
  groups: readonly NavGroup[],
  limit = QUICK_ACTION_LIMIT,
  language: AppLanguage = 'tr',
  terms: TenantTerms | null | undefined = getActiveTenantTerms(),
) {
  const intl = localeBundle(language).intl;
  const glossary = navGlossary(language, intl);
  return groups
    .flatMap((g) => g.children)
    .slice(0, limit)
    .map((l): QuickAction => ({
      key: l.id,
      label: applyTenantTerms(l.label, { terms, intl, context: 'shell', glossary }),
      to: l.to,
    }));
}
