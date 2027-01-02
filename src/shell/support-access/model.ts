// CW-P40: the support access requests the panel shows to the customer team owner.
//
// The rows come from `press_tr.api.support_requests.list_open_requests`
// (`contracts/openapi/press_tr-support.openapi.yaml`). Only the team owner gets rows.
// The parser drops every row that does not match the contract, so outside input never reaches
// the screen in an unexpected shape.

import type { components } from '@/api/generated/press_tr-support';

/** One open support request as the contract describes it. */
export type SupportRequest = components['schemas']['CustomerSupportRequest'];

/** The page of open requests. Pending and accepted requests only, newest first. */
export interface SupportRequestPage {
  requests: SupportRequest[];
  hasNextPage: boolean;
}

/** Approval durations the contract allows, in hours. The panel offers the shortest one. */
export const APPROVAL_HOURS = '3';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const nullableText = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

/**
 * Reads one row. Contract: returns the row when every required field has the contract type,
 * otherwise `null`. Unknown extra fields are ignored and not copied.
 */
export function parseSupportRequest(value: unknown): SupportRequest | null {
  if (!isRecord(value)) return null;
  const { name, sites, operator_name, administrator, scope, reason, status } = value;
  const { requested_at, approved_at, expires_at } = value;
  if (typeof name !== 'string' || name.length === 0) return null;
  if (!Array.isArray(sites) || !sites.every((site) => typeof site === 'string')) return null;
  if (!nullableText(operator_name) || typeof administrator !== 'boolean') return null;
  if (scope !== null && scope !== 'view' && scope !== 'follow') return null;
  if (typeof reason !== 'string') return null;
  if (status !== 'Pending' && status !== 'Accepted') return null;
  if (!nullableText(requested_at) || !nullableText(approved_at) || !nullableText(expires_at)) {
    return null;
  }
  return {
    name,
    sites: sites as string[],
    operator_name,
    administrator,
    scope,
    reason,
    status,
    requested_at,
    approved_at,
    expires_at,
  };
}

/**
 * Reads the list response body (`message` already unwrapped).
 * Contract: throws for a body that is not the contract object; drops rows that do not match.
 */
export function parseSupportRequestPage(value: unknown): SupportRequestPage {
  if (!isRecord(value) || !Array.isArray(value.requests)) {
    throw new TypeError('The support request list does not match the contract.');
  }
  const requests = value.requests
    .map(parseSupportRequest)
    .filter((row): row is SupportRequest => row !== null);
  return { requests, hasNextPage: value.has_next_page === true };
}

/** Milliseconds left until `expiresAt`. Contract: `0` for a past, missing or unreadable time. */
export function remainingMs(expiresAt: string | null, now: number): number {
  if (!expiresAt) return 0;
  const end = Date.parse(expiresAt);
  return Number.isFinite(end) ? Math.max(0, end - now) : 0;
}

/**
 * Splits the time left into whole hours and minutes. Minutes round up, so the indicator never
 * shows "0 min" while the session is still open.
 */
export function remainingParts(ms: number): { hours: number; minutes: number } {
  const totalMinutes = Math.ceil(ms / 60_000);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/** The scope message key of a request. An administrator request has no ordinary scope. */
export function scopeKey(
  request: Pick<SupportRequest, 'administrator' | 'scope'>,
): 'view' | 'follow' | 'administrator' {
  if (request.administrator) return 'administrator';
  return request.scope ?? 'view';
}

/** The first pending request the user has not declined in this browser tab. */
export function firstPending(
  requests: readonly SupportRequest[],
  declined: ReadonlySet<string>,
): SupportRequest | null {
  return requests.find((row) => row.status === 'Pending' && !declined.has(row.name)) ?? null;
}

/** The first accepted request whose access has not ended yet. */
export function firstActive(
  requests: readonly SupportRequest[],
  now: number,
): SupportRequest | null {
  return (
    requests.find((row) => row.status === 'Accepted' && remainingMs(row.expires_at, now) > 0) ??
    null
  );
}
