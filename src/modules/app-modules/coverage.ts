// Panel coverage matrix (CW-P157, VIEW-20).
// It compares the journeys the server authorizes with the screens and actions the panel registers.
// Core menus and external packages are measured in separate matrices.
// A row is `covered` only with a server answer. A visible menu link alone proves nothing.
import type { ApiClient } from '@/api';
import { toShellSidebars } from '@/app/sidebar-menu';
import { menuGroups } from '@/shell/menu-groups';

import type { AppModuleManifest } from './model';

type Bootstrap = Awaited<ReturnType<ApiClient['getBootstrap']>>;
export type CoverageSidebar = Bootstrap['sidebars'][number];
type SidebarItem = NonNullable<CoverageSidebar['data']['items']>[number];

/** Owner of a menu that names no app. The page shows it in the user's language. */
export const CORE_OWNER = 'core';
/**
 * The server lists the platform's own two apps with the modules, but no site can close them.
 * The first installed app is always the framework, so the build does not carry its name.
 */
function coreApps(installedApps: readonly string[] = []): ReadonlySet<string> {
  return new Set(['platform_core', ...installedApps.slice(0, 1)]);
}

/** `module` is a whole package the site has closed. `workspace` is one without a menu row. */
export type CoverageKind = 'menu' | 'workspace' | 'screen' | 'action' | 'module';
/**
 * `covered`: the panel has a counterpart and the server allowed it.
 * `missing`: the server offers the path but the panel has no counterpart.
 * `unauthorized`: the server refused the path for this person or site.
 * `closed`: the site closed the whole package, so the server refuses all of its paths.
 * `untested`: the panel has a counterpart, but no server answer proves the journey yet.
 */
export type CoverageStatus = 'covered' | 'missing' | 'unauthorized' | 'closed' | 'untested';

export interface CoverageRow {
  /** Installed app that owns the path. */
  owner: string;
  kind: CoverageKind;
  /** Stable id: `<sidebar>/<target>` for a menu row, the declared id for others. */
  id: string;
  title: string;
  /** Name of the menu group, for a menu row. */
  group?: string;
  status: CoverageStatus;
}

export interface CoverageMatrix {
  core: CoverageRow[];
  external: CoverageRow[];
  /** The server left the menu out, because the reply was over its size limit. */
  menuCut?: boolean;
}

/**
 * The server's answer about one DocType. `cut` means that reading is allowed, but the definition
 * is over the size limit. The list page always refuses such a definition (`createDefinition`).
 * So the panel has no working screen for the type, and the row is `missing`, not `untested`.
 */
export type TypeAnswer = boolean | 'cut';

/** Panel counterparts of package screens (`<app>/<screen id>`) and actions (`<app>/<tool>`). */
export interface PanelSurfaces {
  screens: ReadonlySet<string>;
  actions: ReadonlySet<string>;
}

/**
 * The panel has no screen or action renderer for external packages yet.
 * Each one is added here with its component. Until then every package screen and action is a gap.
 */
export const PANEL_PACKAGE_SURFACES: PanelSurfaces = {
  screens: new Set<string>(),
  actions: new Set<string>(),
};

export interface CoverageInput {
  manifest: AppModuleManifest;
  sidebars: readonly CoverageSidebar[];
  /** Installed apps of the site. The menu drops the groups of other apps. Empty means unknown. */
  installedApps?: readonly string[];
  /** Workspaces the user can open. The panel has no screen for them. */
  workspaces?: Bootstrap['workspaces'];
  menuCut?: boolean;
  /** The server's read answer per DocType. A missing key means the server was not asked or did not answer. */
  permissions: ReadonlyMap<string, TypeAnswer>;
  surfaces: PanelSurfaces;
}

const truthy = (v: number | boolean | null | undefined) => v === true || v === 1;

/** Row kinds that only divide the menu. They are not paths, even with a link in the data. */
const DIVIDERS: ReadonlySet<string> = new Set(['Section Break', 'Spacer']);

interface MenuPath {
  /** Address or name of the target. */
  target: string;
  title: string;
  /** Set only for a list link. */
  doctype?: string;
  /** Set only for a workspace link. */
  workspace?: string;
}

/** The visible paths of a menu. A `URL` row keeps its target in `url`, not in `link_to`. */
function menuPaths(sidebar: CoverageSidebar): MenuPath[] {
  return (sidebar.data.items ?? []).flatMap((item: SidebarItem): MenuPath[] => {
    if (truthy(item.hidden) || DIVIDERS.has(item.type ?? '')) return [];
    const name = item.link_to?.trim();
    const target = name || item.url?.trim();
    if (!target) return [];
    return [
      {
        target,
        title: item.label?.trim() || target,
        ...(item.link_type === 'DocType' && name ? { doctype: name } : {}),
        ...(item.link_type === 'Workspace' && name ? { workspace: name } : {}),
      },
    ];
  });
}

/** DocType targets of the visible menu rows, once each, in menu order. */
export function menuDoctypes(sidebars: readonly CoverageSidebar[]): string[] {
  return [...new Set(sidebars.flatMap((s) => menuPaths(s).flatMap((p) => p.doctype ?? [])))];
}

export function measureCoverage(input: CoverageInput): CoverageMatrix {
  const core = coreApps(input.installedApps);
  const packages = new Set(
    [...input.manifest.apps, ...input.manifest.closed_apps]
      .map((a) => a.name)
      .filter((name) => !core.has(name)),
  );
  const matrix: CoverageMatrix = {
    core: [],
    external: [],
    ...(input.menuCut ? { menuCut: true } : {}),
  };
  const add = (row: CoverageRow) =>
    (packages.has(row.owner) ? matrix.external : matrix.core).push(row);

  // The lists the panel menu really opens. The rule is the menu's own code.
  const opened = new Set(
    menuGroups(toShellSidebars(input.sidebars, input.installedApps ?? [])).flatMap((group) =>
      group.links.map((link) => link.doctype),
    ),
  );
  const menuStatus = (doctype: string | undefined): CoverageStatus => {
    // The panel opens only DocType lists from the menu. Any other link has no screen here.
    if (!doctype) return 'missing';
    const answer = input.permissions.get(doctype);
    if (answer === false) return 'unauthorized';
    if (answer === 'cut' || !opened.has(doctype)) return 'missing';
    return answer ? 'covered' : 'untested';
  };
  const listed = new Set<string>();
  for (const sidebar of input.sidebars) {
    const group = sidebar.data.label?.trim() || sidebar.name;
    const owner = sidebar.data.app?.trim() || CORE_OWNER;
    for (const { target, title, doctype, workspace } of menuPaths(sidebar)) {
      if (workspace) listed.add(workspace);
      const status = menuStatus(doctype);
      add({ owner, kind: 'menu', id: `${sidebar.name}/${target}`, title, group, status });
    }
  }
  for (const { app, name, title } of input.workspaces ?? []) {
    // A workspace with a menu row is already counted there.
    if (listed.has(name)) continue;
    const owner = app?.trim() || CORE_OWNER;
    add({ owner, kind: 'workspace', id: name, title: title.trim() || name, status: 'missing' });
  }
  for (const app of input.manifest.apps) {
    for (const screen of app.screens) {
      const known = input.surfaces.screens.has(`${app.name}/${screen.id}`);
      add({
        owner: app.name,
        kind: 'screen',
        id: screen.id,
        title: screen.title,
        status: known ? 'untested' : 'missing',
      });
    }
    for (const tool of app.tools) {
      const known = input.surfaces.actions.has(`${app.name}/${tool.name}`);
      add({
        owner: app.name,
        kind: 'action',
        id: tool.name,
        title: tool.name,
        status: known ? 'untested' : 'missing',
      });
    }
  }
  for (const closed of input.manifest.closed_apps) {
    if (input.manifest.apps.some((a) => a.name === closed.name)) continue;
    add({
      owner: closed.name,
      kind: 'module',
      id: closed.name,
      title: closed.name,
      status: 'closed',
    });
  }
  return matrix;
}

/** Undefined screens and actions without a counterpart, core first. */
export function coverageGaps(matrix: CoverageMatrix): CoverageRow[] {
  return [...matrix.core, ...matrix.external].filter((row) => row.status === 'missing');
}

/** Fails when any authorized path has no panel counterpart, or when the menu was not measured. Tests and release checks call this. */
export function assertCoverage(matrix: CoverageMatrix): void {
  if (matrix.menuCut) throw new Error('coverage_menu_cut');
  const gaps = coverageGaps(matrix);
  if (gaps.length > 0) {
    const list = gaps.map((r) => `${r.owner}:${r.kind}:${r.id}`).join(', ');
    throw new Error(`coverage_gaps: ${list}`);
  }
}
