// Saved list views (G-70). The server keeps each user's views per DocType.
// Contract: `atonota/corecore` -> `contracts/platform_core-list-view.openapi.yaml`.
import { ApiError } from '@/api';
import type { ApiClient } from '@/api';

import type { SavedView } from './types';

export const SAVED_VIEWS_PATH = '/api/method/platform_core.api.list_view.get_saved_views';

const TEXT_KEYS = ['search', 'sort', 'filter', 'value'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Takes one server view. A malformed view is skipped. Empty and unknown query parts are dropped. */
function toSavedView(raw: unknown): SavedView | null {
  if (!isRecord(raw) || !isRecord(raw.query)) return null;
  const { id, label, query } = raw;
  if (typeof id !== 'string' || !id || typeof label !== 'string' || !label.trim()) return null;
  const result: SavedView['query'] = {};
  for (const key of TEXT_KEYS) {
    const value = query[key];
    if (typeof value === 'string' && value) result[key] = value;
  }
  if (query.direction === 'asc' || query.direction === 'desc') result.direction = query.direction;
  return { id, label, query: result };
}

/**
 * Reads the `{ message: { views: [...] } }` answer.
 * A wrong answer shape is an `invalid_response` error.
 */
export function parseSavedViews(body: unknown, status: number): SavedView[] {
  const views = isRecord(body) && isRecord(body.message) ? body.message.views : undefined;
  if (!Array.isArray(views)) throw new ApiError({ kind: 'invalid_response', status });
  return views.flatMap((raw) => toSavedView(raw) ?? []);
}

/** Reads the current user's saved views of one DocType. The server takes the user from the session. */
export async function loadSavedViews(
  api: Pick<ApiClient, 'requestDocument'>,
  doctype: string,
  signal: AbortSignal,
): Promise<SavedView[]> {
  const response = await api.requestDocument({
    method: 'GET',
    path: SAVED_VIEWS_PATH,
    query: { doctype },
    signal,
  });
  if (!response.ok) throw response.error;
  return parseSavedViews(response.body, response.status);
}

export const SAVE_SAVED_VIEW_PATH = '/api/method/platform_core.api.list_view.save_saved_view';

/** A view to create: the name the user typed and the list query it keeps. */
export type SavedViewInput = Pick<SavedView, 'label' | 'query'>;

/**
 * Creates one saved view with a single write. The server answers with every view of the DocType.
 * The answer goes through the same reader as `loadSavedViews`, so a part the user may no longer
 * read is dropped the same way on both paths.
 */
export async function saveSavedView(
  api: Pick<ApiClient, 'requestDocument'>,
  doctype: string,
  view: SavedViewInput,
  signal: AbortSignal,
): Promise<SavedView[]> {
  const response = await api.requestDocument({
    method: 'POST',
    path: SAVE_SAVED_VIEW_PATH,
    body: { doctype, view: { label: view.label.trim(), query: view.query } },
    signal,
  });
  if (!response.ok) throw response.error;
  return parseSavedViews(response.body, response.status);
}
