/**
 * Workspace products: mail, calendar, drive and others. Each product is a separate page of the same site.
 * The server decides which products are open and who can see them. The panel only checks the answer.
 * This file is in the initial-load chunk. Icons and labels are in `productNav.ts`.
 */
export const PRODUCT_IDS = [
  'mail',
  'calendar',
  'drive',
  'writer',
  'sheets',
  'slides',
  'draw',
  'meet',
] as const;

export type ProductId = (typeof PRODUCT_IDS)[number];

export interface ShellProduct {
  id: ProductId;
  /** Path from the site root, with an optional plain query. Example: `/mail`. The panel prefix is not added. */
  path: string;
}

/**
 * Only plain path segments pass, with an optional plain query. So the link always stays on the same site.
 * Example with a query: `/drive/recent?type=drawing`. Names and values have only letters, digits, `_` and `-`.
 * Refused examples: `//host`, `/\host`, `/../x`, `javascript:`, full addresses, `#` and encoded values.
 */
const SITE_PATH =
  /^(?:\/[A-Za-z0-9_-]+)+\/?(?:\?[A-Za-z0-9_-]+=[A-Za-z0-9_-]+(?:&[A-Za-z0-9_-]+=[A-Za-z0-9_-]+)*)?$/;

const isProductId = (value: unknown): value is ProductId =>
  (PRODUCT_IDS as readonly unknown[]).includes(value);

/** Reads the product rows of the server in their order. Unknown, unsafe and repeated rows are dropped. */
export function readProducts(rows: unknown): ShellProduct[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<ProductId>();
  return rows.flatMap((row: unknown) => {
    const { id, path } = (row ?? {}) as { id?: unknown; path?: unknown };
    if (!isProductId(id) || seen.has(id)) return [];
    if (typeof path !== 'string' || !SITE_PATH.test(path)) return [];
    seen.add(id);
    return [{ id, path }];
  });
}
