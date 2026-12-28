/**
 * Stands in for `resize-observer-polyfill` in the bundle. The polyfill returns the browser's own
 * observer when there is one. The panel already uses that observer directly, so its fallback never runs.
 */
export default globalThis.ResizeObserver;
