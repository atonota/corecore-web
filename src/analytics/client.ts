/**
 * Measurement event bus (CW-P43). Screens send events here in one shape.
 * This file is small and has no vendor code. The runtime and the adapters are a separate chunk.
 * That chunk loads only when the visitor has consented to at least one configured vendor.
 *
 * Without a runtime, events are dropped. Only the current page view is kept, so a vendor
 * that gets consent later still learns the current page once.
 */
import { readConsent, subscribeConsent } from './consent';
import {
  createEvent,
  type AnalyticsEvent,
  type EventName,
  type EventParams,
  type Surface,
} from './events';
import type { Runtime } from './runtime';
import { readAnalyticsSettings, SETTINGS_KEYS, type AnalyticsSettings } from './settings';

const PENDING_LIMIT = 50;

let surface: Surface = 'public';
let lastPageKey: string | undefined;
let currentPageView: AnalyticsEvent | undefined;
let runtime: Runtime | undefined;
let pending: AnalyticsEvent[] | undefined;
let active: (() => void) | undefined;

function emit(event: AnalyticsEvent) {
  if (runtime) runtime.dispatch(event);
  else if (pending && pending.length < PENDING_LIMIT) pending.push(event);
}

/**
 * Sends one `page_view` for a route change. `pathKey` is the real path; it only detects the change
 * and never leaves the browser. A re-render with the same path sends nothing.
 */
export function trackPageView(template: string, pathKey: string): void {
  if (pathKey === lastPageKey) return;
  lastPageKey = pathKey;
  currentPageView = createEvent('page_view', template, surface);
  emit(currentPageView);
}

/** Sends a non-page event. Example: `track('sign_up', '/atonota-login', { method: 'google' })`. */
export function track(
  name: Exclude<EventName, 'page_view'>,
  route: string,
  params?: EventParams,
): void {
  emit(createEvent(name, route, surface, params));
}

export interface AnalyticsHandle {
  (): void;
  /** Resolves when the pending runtime load has finished. */
  ready(): Promise<void>;
}

export interface StartOptions {
  surface: Surface;
  settings?: AnalyticsSettings;
}

/** Starts measurement for the page. Only one start is active; a new start stops the old one. */
export function startAnalytics({
  surface: s,
  settings = readAnalyticsSettings(),
}: StartOptions): AnalyticsHandle {
  active?.();
  surface = s;
  let stopped = false;
  let loading: Promise<void> | undefined;
  const configured = (Object.keys(SETTINGS_KEYS) as (keyof typeof SETTINGS_KEYS)[]).filter(
    (id) => settings[SETTINGS_KEYS[id]] !== undefined,
  );
  const update = () => {
    if (stopped) return;
    if (runtime) {
      runtime.sync();
      if (currentPageView) runtime.dispatch(currentPageView);
      return;
    }
    if (loading) return;
    const consent = readConsent();
    if (!configured.some((id) => consent[id] === true)) return;
    pending = [];
    loading = import('./runtime').then(({ createRuntime }) => {
      if (stopped) return;
      runtime = createRuntime(s, settings);
      runtime.sync();
      for (const event of pending ?? []) runtime.dispatch(event);
      pending = undefined;
      if (currentPageView) runtime.dispatch(currentPageView);
    });
  };
  const unsubscribe = subscribeConsent(update);
  update();
  const stop = (() => {
    if (stopped) return;
    stopped = true;
    unsubscribe();
    runtime?.stop();
    runtime = undefined;
    pending = undefined;
    if (active === stop) active = undefined;
  }) as AnalyticsHandle;
  stop.ready = async () => {
    await loading;
  };
  active = stop;
  return stop;
}

/** Test helper: stops measurement and forgets the last page. */
export function resetAnalyticsForTests(): void {
  active?.();
  lastPageKey = undefined;
  currentPageView = undefined;
  surface = 'public';
}
