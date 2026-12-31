/**
 * Rule that turns the server's sidebars into the panel's menu groups. The shell and the coverage
 * page share it (CW-P157). It is a file of its own because the coverage chunk loads later:
 * an import from `view-data.ts` would split the entry chunk and make the first load larger.
 */
import type { ApiClient } from '@/api';
import type { ShellSidebar } from '@/shell/view-data';

import { capitalizeCode, codeSlug } from './locale/code';

type BootstrapSidebar = Awaited<ReturnType<ApiClient['getBootstrap']>>['sidebars'][number];

/**
 * Converts a URL segment to a Frappe DocType name.
 * Example: `sales-invoice` -> `Sales Invoice`.
 */
export function doctypeFromSlug(slug: string): string {
  const decoded = decodeURIComponent(slug).trim();
  // An encoded name with spaces and capitals is already the type name. Example: `Request for Quotation`.
  if (/\s/.test(decoded) && /\p{Lu}/u.test(decoded)) return decoded.split(/\s+/).join(' ');
  return decoded
    .split(/[-\s]+/)
    .filter(Boolean)
    .map(capitalizeCode)
    .join(' ');
}

/**
 * Converts a module name to a URL segment. Example: `Selling` -> `selling`, `Site Plan` -> `site-plan`.
 * The menu group and record link use the same conversion, so the URL matches the group in the menu.
 */
export function moduleSlug(name: string): string {
  // Locale-independent lowercasing (G-132): the Turkish rule would turn the leading `I` of `Integrations` into a dotless i (U+0131).
  // `codeSlug` is locale-independent. The URL segment does not vary with the user's language.
  return codeSlug(name);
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

/**
 * The sidebar groups the panel takes from the boot data. The coverage page uses the same rule (CW-P157).
 * G-94: a sidebar owned by an app that is not installed does not enter the menu.
 * A sidebar without an app name, or a response without an app list, is not filtered.
 */
export function toShellSidebars(
  sidebars: readonly BootstrapSidebar[],
  installedApps: readonly string[],
): ShellSidebar[] {
  const installed = new Set(installedApps);
  return sidebars
    .filter((s) => !s.data.app || installed.size === 0 || installed.has(s.data.app))
    .flatMap((s) => toShellSidebar(s) ?? []);
}
