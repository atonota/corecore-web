/**
 * Determines whether a menu item is active.
 * Paths are compared segment by segment. A prefix match does not count as active.
 * Example: the "/satis/teklif" item is not active at "/satis/teklifler".
 */
export function isPathActive(to: string, pathname: string): boolean {
  const target = (to.split('?')[0] ?? to).split('/').filter(Boolean);
  const current = pathname.split('/').filter(Boolean);
  if (target.length === 0) return current.length === 0;
  if (current.length < target.length) return false;
  return target.every((seg, i) => decodeURIComponent(current[i] ?? '') === decodeURIComponent(seg));
}

/**
 * Tells whether the menu has another link below this link's path.
 * Example: "/hr" has the deeper link "/hr/new". Then "/hr" is active only on its own path,
 * so the two items are not marked active together.
 */
export function hasDeeperLink(to: string, links: readonly string[]): boolean {
  return links.some((other) => other !== to && isPathActive(to, other));
}
