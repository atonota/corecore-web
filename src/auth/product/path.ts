import { foldCode } from '@/app/locale/code';
import { PRODUCT_TAGS } from '@/app/locale/language';
import { APP_BASE, appPathname } from '@/app/base-path';

export const PRODUCT_PATH = '/atonota-login';
export type ProductTag = (typeof PRODUCT_TAGS)[keyof typeof PRODUCT_TAGS];

function prefix(tag: ProductTag) {
  return tag === PRODUCT_TAGS.en ? foldCode(tag) : tag.split('-')[0];
}

export function productUrl(tag: ProductTag) {
  return APP_BASE + prefix(tag) + '/';
}

export function productTag(pathname: string): ProductTag | undefined {
  const path = pathname.replace(/\/$/, '');
  if (path === PRODUCT_PATH) return PRODUCT_TAGS.tr;
  const match = /^\/([a-z-]+)(?:\/atonota-login)?$/.exec(path);
  if (!match) return;
  return Object.values(PRODUCT_TAGS).find((tag) => prefix(tag) === match[1]);
}

/**
 * Languages the product page no longer has. Old links and search results still use their addresses.
 * The list is closed, so a real panel path is never caught.
 */
const RETIRED_PREFIXES = 'de ru fr es it pt nl pl uk ar ja ko zh hi'.split(' ');

/**
 * The English product address for an old language address. The query and the fragment stay.
 * Example: `/de/atonota-login?ref=a` gives `/en-gb/?ref=a`. Any other address gives `undefined`.
 */
export function retiredProductRedirect({
  pathname,
  search,
  hash,
}: Pick<Location, 'pathname' | 'search' | 'hash'>): string | undefined {
  const match = /^\/([a-z]{2})(?:\/atonota-login)?\/?$/.exec(appPathname(pathname));
  return match?.[1] && RETIRED_PREFIXES.includes(match[1])
    ? productUrl(PRODUCT_TAGS.en) + search + hash
    : undefined;
}

export function isPublicPath(pathname: string): boolean {
  return productTag(pathname) !== undefined;
}
