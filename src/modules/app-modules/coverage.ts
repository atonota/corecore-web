// Panel coverage matrix (CW-P157, VIEW-20).
// It compares the journeys the server authorizes with the screens and actions the panel registers.
// Core menus and external packages are measured in separate matrices.
// A row is `covered` only with a server answer. A visible menu link alone proves nothing.
import type { ApiClient } from '@/api';

import type { AppModuleManifest } from './model';

type Bootstrap = Awaited<ReturnType<ApiClient['getBootstrap']>>;
export type CoverageSidebar = Bootstrap['sidebars'][number];

/** `module` is a whole package the site has closed. The server refuses all of its paths. */
export type CoverageKind = 'menu' | 'screen' | 'action' | 'module';
/**
 * `covered`: the panel has a counterpart and the server allowed it.
 * `missing`: the server offers the path but the panel has no counterpart.
 * `unauthorized`: the server refused the path for this person or site.
 * `untested`: the panel has a counterpart, but no server answer proves the journey yet.
 */
export type CoverageStatus = 'covered' | 'missing' | 'unauthorized' | 'untested';

export interface CoverageRow {
  /** Installed app that owns the path. */
  owner: string;
  kind: CoverageKind;
  /** Stable id: `<sidebar>/<target>` for a menu row, the declared id for others. */
  id: string;
  title: string;
  status: CoverageStatus;
}

export interface CoverageMatrix {
  core: CoverageRow[];
  external: CoverageRow[];
}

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
  /** The server's read answer per DocType. A missing key means the server was not asked or did not answer. */
  permissions: ReadonlyMap<string, boolean>;
  surfaces: PanelSurfaces;
}

const truthy = (v: number | boolean | null | undefined) => v === true || v === 1;
const fromServer = (allowed: boolean | undefined): CoverageStatus =>
  allowed === true ? 'covered' : allowed === false ? 'unauthorized' : 'untested';

/** DocType targets of the visible menu rows, once each, in menu order. */
export function menuDoctypes(sidebars: readonly CoverageSidebar[]): string[] {
  const doctypes = sidebars.flatMap((s) =>
    (s.data.items ?? []).flatMap((item) => {
      const target = item.link_to?.trim();
      return item.link_type === 'DocType' && target && !truthy(item.hidden) ? [target] : [];
    }),
  );
  return [...new Set(doctypes)];
}

export function measureCoverage(input: CoverageInput): CoverageMatrix {
  const packages = new Set([
    ...input.manifest.apps.map((a) => a.name),
    ...input.manifest.closed_apps.map((a) => a.name),
  ]);
  const matrix: CoverageMatrix = { core: [], external: [] };
  const add = (row: CoverageRow) =>
    (packages.has(row.owner) ? matrix.external : matrix.core).push(row);

  for (const sidebar of input.sidebars) {
    const owner = sidebar.data.app?.trim() || 'core';
    for (const item of sidebar.data.items ?? []) {
      const target = item.link_to?.trim();
      if (truthy(item.hidden) || !target) continue;
      // The panel opens only DocType lists from the menu. Any other link has no screen here.
      const status =
        item.link_type === 'DocType' ? fromServer(input.permissions.get(target)) : 'missing';
      add({
        owner,
        kind: 'menu',
        id: `${sidebar.name}/${target}`,
        title: item.label?.trim() || target,
        status,
      });
    }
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
      status: 'unauthorized',
    });
  }
  return matrix;
}

/** Undefined screens and actions without a counterpart, core first. */
export function coverageGaps(matrix: CoverageMatrix): CoverageRow[] {
  return [...matrix.core, ...matrix.external].filter((row) => row.status === 'missing');
}

/** Fails when any authorized path has no panel counterpart. Tests and release checks call this. */
export function assertCoverage(matrix: CoverageMatrix): void {
  const gaps = coverageGaps(matrix);
  if (gaps.length > 0) {
    const list = gaps.map((r) => `${r.owner}:${r.kind}:${r.id}`).join(', ');
    throw new Error(`coverage_gaps: ${list}`);
  }
}
