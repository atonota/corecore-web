import { ApiError } from '@/api';
import type { ApiClient } from '@/api';
import { CollectionError } from './types';
import type { CollectionSource } from './types';

/**
 * Connects the collection list to the shared `listDocuments` client (Frappe `/api/v2/document`).
 * Permission and session errors become `unauthorized`. Other errors can be retried.
 * The raw server message never reaches the screen. An abort error passes through unchanged.
 */
export function createApiSource(
  client: Pick<ApiClient, 'listDocuments'> & Partial<Pick<ApiClient, 'requestDocument'>>,
): CollectionSource {
  const requestDocument = client.requestDocument;
  const source: CollectionSource = {
    async list(request, signal) {
      try {
        return await client.listDocuments(
          request.doctype,
          {
            fields: request.fields,
            ...(request.filters.length ? { filters: request.filters } : {}),
            orderBy: request.order_by,
            start: request.limit_start,
            limit: request.limit_page_length,
          },
          { signal },
        );
      } catch (error) {
        throw toCollectionError(error, signal);
      }
    },
  };
  // Without the record client the list offers no delete action.
  if (!requestDocument) return source;
  source.remove = async (doctype, name, signal) => {
    // Frappe API v2 delete. Each name is one encoded path segment.
    let response;
    try {
      response = await requestDocument({
        method: 'DELETE',
        path: `/api/v2/document/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
        signal,
      });
    } catch (error) {
      throw toCollectionError(error, signal, 'Kayıt silinemedi.');
    }
    if (!response.ok) throw toCollectionError(response.error, signal, 'Kayıt silinemedi.');
  };
  return source;
}

/** Turns a shared API error into a collection error. The summary source uses it too. */
export function toCollectionError(
  error: unknown,
  signal: AbortSignal,
  failure = 'Kayıtlar yüklenemedi.',
): unknown {
  if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError'))
    return error;
  if (error instanceof CollectionError) return error;
  if (error instanceof ApiError && (error.kind === 'forbidden' || error.kind === 'session_expired'))
    return new CollectionError('unauthorized', 'Kayıtları görme yetkisi yok.');
  return new CollectionError('error', failure);
}
