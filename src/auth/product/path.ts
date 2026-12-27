import { foldCode } from '@/app/locale/code';
import { PRODUCT_TAGS } from '@/app/locale/language';
import { APP_BASE } from '@/app/base-path';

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

export function isPublicPath(pathname: string): boolean {
  return productTag(pathname) !== undefined;
}
