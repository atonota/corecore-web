/**
 * Stands in for an antd part that no screen of the panel shows. The part fails loudly if a screen
 * starts to use it, instead of drawing an empty space. To use the part, remove its line from
 * `UNUSED_PARTS` in `vite/unused-assets-plugin.ts`.
 */
export const unusedAntdPart = (part: string) => (): never => {
  throw new Error(`${part} is not in the bundle. See vite/unused-assets-plugin.ts.`);
};
