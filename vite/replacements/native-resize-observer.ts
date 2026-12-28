/**
 * Stands in for `resize-observer-polyfill` in the bundle. The polyfill returns the browser's own
 * observer when there is one. Every browser the panel supports has it, so the fallback never runs.
 */
export default globalThis.ResizeObserver;
