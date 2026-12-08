// Query key contract for TanStack Query (G-68).
//
// Every key starts with `['frappe', scope]`. The scope is `site` for the tenant site and `press`
// for Press. A prefix key invalidates every key below it, so `['frappe', 'site', 'list', 'ToDo']`
// clears all ToDo lists whatever their filters are. The keys are plain arrays; this module does
// not import TanStack Query.

export type QueryScope = 'site' | 'press';

export const frappeKeys = {
  all: (scope: QueryScope = 'site') => ['frappe', scope] as const,
  doc: (doctype: string, name: string, scope: QueryScope = 'site') =>
    ['frappe', scope, 'doc', doctype, name] as const,
  /** Prefix of every list of a DocType. */
  lists: (doctype: string, scope: QueryScope = 'site') =>
    ['frappe', scope, 'list', doctype] as const,
  list: (doctype: string, query: object, scope: QueryScope = 'site') =>
    ['frappe', scope, 'list', doctype, query] as const,
  /** Prefix of every count of a DocType. */
  counts: (doctype: string, scope: QueryScope = 'site') =>
    ['frappe', scope, 'count', doctype] as const,
  count: (doctype: string, filters: object, scope: QueryScope = 'site') =>
    ['frappe', scope, 'count', doctype, filters] as const,
  method: (method: string, args: object, scope: QueryScope = 'site') =>
    ['frappe', scope, 'method', method, args] as const,
};

export type InvalidationEvent =
  | { event: 'doc_update'; doctype: string; name: string; scope?: QueryScope }
  | { event: 'list_update'; doctype: string; scope?: QueryScope };

/**
 * Keys to invalidate after a realtime event or a successful write.
 * A record change can move the record between lists and change counts, so lists and counts go too.
 */
export function keysToInvalidate(change: InvalidationEvent): (readonly unknown[])[] {
  const scope = change.scope ?? 'site';
  const shared = [
    frappeKeys.lists(change.doctype, scope),
    frappeKeys.counts(change.doctype, scope),
  ];
  return change.event === 'doc_update'
    ? [frappeKeys.doc(change.doctype, change.name, scope), ...shared]
    : shared;
}
