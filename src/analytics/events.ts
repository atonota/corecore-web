/**
 * Measurement event schema (CW-P43, CW-P44, G-135). Every screen event uses the same shape.
 * Routes are always templates such as `/:module/:doctype`, never raw document URLs.
 * Every event receives a fresh random UUID v4 `event_id`; document names never become ids.
 */
export const EVENT_NAMES = ['page_view', 'sign_up', 'trial_started', 'purchase'] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** `public`: unauthenticated page. `authenticated`: signed-in panel page. */
export type Surface = 'public' | 'authenticated';

/** Allowed event parameters. Unknown properties and personal data are dropped. */
export interface EventParams {
  /** `sign_up`: sign-in method code (for example `google`). */
  method?: string;
  /** `trial_started` and `purchase`: plan code. */
  plan?: string;
  /** `purchase`: numeric amount. */
  value?: number;
  /** `purchase`: ISO 4217 currency code. */
  currency?: string;
}

export interface AnalyticsEvent {
  name: EventName;
  /** Random UUID v4 shared across adapters for the same event. */
  event_id: string;
  /** Route template, for example `/:module/:doctype`. */
  route: string;
  surface: Surface;
  /** Event timestamp in milliseconds. */
  at: number;
  params: EventParams;
}

/** A template has only path segments: no scheme, no query and no fragment. */
const ROUTE_TEMPLATE = /^\/(?:[A-Za-z0-9_.:*-]+(?:\/[A-Za-z0-9_.:*-]+)*\/?)?$/;
const CODE = /^[A-Za-z0-9_-]{1,40}$/;
const CURRENCY = /^[A-Z]{3}$/;

export function isRouteTemplate(route: string): boolean {
  return ROUTE_TEMPLATE.test(route);
}

/** Generates a random RFC 4122 v4 UUID. Document names are never used. */
export function randomEventId(): string {
  const c = globalThis.crypto;
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function cleanParams(params: EventParams): EventParams {
  const out: EventParams = {};
  if (params.method !== undefined && CODE.test(params.method)) out.method = params.method;
  if (params.plan !== undefined && CODE.test(params.plan)) out.plan = params.plan;
  if (typeof params.value === 'number' && Number.isFinite(params.value)) out.value = params.value;
  if (params.currency !== undefined && CURRENCY.test(params.currency)) {
    out.currency = params.currency;
  }
  return out;
}

/** Builds a validated measurement event. Throws when the route is not a clean template. */
export function createEvent(
  name: EventName,
  route: string,
  surface: Surface,
  params: EventParams = {},
): AnalyticsEvent {
  if (!EVENT_NAMES.includes(name)) throw new Error(`Unknown analytics event: ${String(name)}`);
  if (!isRouteTemplate(route)) throw new Error(`Invalid route template: ${route}`);
  return {
    name,
    event_id: randomEventId(),
    route,
    surface,
    at: Date.now(),
    params: cleanParams(params),
  };
}
