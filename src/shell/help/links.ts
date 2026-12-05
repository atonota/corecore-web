import type { ShellHelpAnswer } from '../view-data/context';

export type HelpLinkKey = 'tour' | 'doc' | 'support';

export interface HelpLink {
  key: HelpLinkKey;
  href: string;
}

// The check uses code points. So control characters do not enter the regular expression.
const hasControl = (value: string) =>
  [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });

/**
 * Checks a help link. The server applies the same rule too (G-138). This check is a second layer.
 * Only an `https` address or an in-site path is accepted.
 * Empty values, other schemes, paths starting with `//`, backslashes and credentials are dropped.
 * Example: `/tours/invoice` is accepted. `javascript:alert(1)` is dropped.
 */
export function safeHelpHref(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const href = value.trim();
  if (!href || href !== value || hasControl(href) || href.includes('\\')) return null;
  if (href.startsWith('/')) return href.startsWith('//') ? null : href;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  return href;
}

/** Returns the given safe links in the order Tour, Documentation, Support request. */
export function helpLinks(
  answer: Pick<ShellHelpAnswer, 'tour_url' | 'doc_url' | 'support_url'>,
): HelpLink[] {
  const pairs: [HelpLinkKey, string | null][] = [
    ['tour', answer.tour_url],
    ['doc', answer.doc_url],
    ['support', answer.support_url],
  ];
  return pairs.flatMap(([key, value]) => {
    const href = safeHelpHref(value);
    return href ? [{ key, href }] : [];
  });
}
