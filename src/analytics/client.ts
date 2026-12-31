/**
 * Lightweight measurement event bus (CW-P43, CW-P44, G-135).
 * Holds zero vendor code; dynamically imports `./runtime` only after explicit consent to at least
 * one configured vendor. Without a runtime, only the current page view is kept so a vendor that
 * receives consent later still learns the current page once.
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
 * Records one `page_view` per route change. `pathKey` detects real navigation and never leaves
 * the browser; only the sanitized `template` is placed on the event.
 */
export function trackPageView(template: string, pathKey: string): void {
  if (pathKey === lastPageKey) return;
  lastPageKey = pathKey;
  currentPageView = createEvent('page_view', template, surface);
  emit(currentPageView);
}

/** Sends a non-page measurement event with a fresh random `event_id`. */
export function track(
  name: Exclude<EventName, 'page_view'>,
  route: string,
  params?: EventParams,
): void {
  emit(createEvent(name, route, surface, params));
}

export interface PurchaseParams {
  plan?: string;
  value?: number;
  currency?: string;
}

/** Sends a purchase conversion event using a random UUID conversion id (never a document name). */
export function trackPurchase(route: string, params: PurchaseParams = {}): void {
  const clean: EventParams = {};
  if (params.plan !== undefined) clean.plan = params.plan;
  if (params.value !== undefined) clean.value = params.value;
  if (params.currency !== undefined) clean.currency = params.currency;
  track('purchase', route, clean);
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

/** Activates measurement for the current surface. Starting again stops the previous instance. */
export function startAnalytics({
  surface: nextSurface,
  settings = readAnalyticsSettings(),
}: StartOptions): AnalyticsHandle {
  active?.();
  surface = nextSurface;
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
      runtime = createRuntime(nextSurface, settings);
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

/** Test helper: stops active measurement and clears route deduplication state. */
export function resetAnalyticsForTests(): void {
  active?.();
  lastPageKey = undefined;
  currentPageView = undefined;
  surface = 'public';
}
