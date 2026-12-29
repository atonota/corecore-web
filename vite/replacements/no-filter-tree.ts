/**
 * Stands in for the tree that the antd table draws in a filter menu with `filterMode: 'tree'`.
 * No table in the panel uses that mode, and the tree is about 13 KB (gzip).
 * To use the mode, remove this replacement from `vite/unused-assets-plugin.ts`.
 */
export default function NoFilterTree(): never {
  throw new Error("filterMode: 'tree' is not in the bundle. See vite/unused-assets-plugin.ts.");
}
