/**
 * Measurement event schema (CW-P43, G-135). Every screen event has the same shape.
 * The event carries a route template, never the address. Example: `/:module/:doctype`.
 * So a document name or a query value never reaches a vendor.
 */

/** Example events. A new event is added here first. */
export const EVENT_NAMES = ['page_view', 'sign_up', 'trial_started', 'purchase'] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** `public`: a page without a session. `authenticated`: a panel page with a session. */
export type Surface = 'public' | 'authenticated';

/** Allowed event fields. Other fields are dropped. No personal data is accepted. */
export interface EventParams {
  /** `sign_up`: the sign-in method. Example: `google`. */
  method?: string;
  /** `trial_started` and `purchase`: plan code. */
  plan?: string;
  /** `purchase`: amount. */
  value?: number;
  /** `purchase`: ISO 4217 currency code. */
  currency?: string;
}

export interface AnalyticsEvent {
  name: EventName;
  /** Random id. Every vendor gets the same id for the same event. */
  event_id: string;
  /** Route template. Example: `/:module/:doctype`. */
  route: string;
  surface: Surface;
  /** Event time, milliseconds. */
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

/** Random event id. A document name is never used as the id. */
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
  if (params.currency !== undefined && CURRENCY.test(params.currency))
    out.currency = params.currency;
  return out;
}

/** Builds an event. Throws if the route is not a template. */
export function createEvent(
  name: EventName,
  route: string,
  surface: Surface,
  params: EventParams = {},
): AnalyticsEvent {
  if (!EVENT_NAMES.includes(name)) throw new Error(`Bilinmeyen ölçüm olayı: ${String(name)}`);
  if (!isRouteTemplate(route)) throw new Error(`Rota şablonu değil: ${route}`);
  return {
    name,
    event_id: randomEventId(),
    route,
    surface,
    at: Date.now(),
    params: cleanParams(params),
  };
}
