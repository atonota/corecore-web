/**
 * Menu rule for the server's sidebar groups. The menu and the coverage page share it (CW-P157).
 * This file has no imports with a cost, so a lazy page can use it without the route registry.
 */
import type { ShellSidebar } from './view-data';

/**
 * These first address segments never fall through to a collection or record page.
 * `_demo` is for sample pages. `panel` is for app pages.
 * Pages under these prefixes open only via their own row in `lazyRoutes`.
 */
export const reservedFirstSegments: readonly string[] = ['_demo', 'panel'];

export function isReservedSegment(segment: string | undefined): boolean {
  return segment !== undefined && reservedFirstSegments.includes(segment);
}

/**
 * The groups the menu shows. A group with a reserved prefix or without links is dropped.
 * Each DocType list appears once. The first link stays; later ones are dropped (AJA-807).
 * Example: if `User` is in both Setup and Users, it stays only in Setup.
 */
export function menuGroups(sidebars: readonly ShellSidebar[]): ShellSidebar[] {
  const seen = new Set<string>();
  return sidebars
    .filter((group) => !isReservedSegment(group.module))
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        if (seen.has(link.doctype)) return false;
        seen.add(link.doctype);
        return true;
      }),
    }))
    .filter((group) => group.links.length > 0);
}
