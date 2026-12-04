// Tur ilerlemesi istemcisi (G-139).
//
// This file is not in the initial load. A page with a tour loads it with `import()`.
// Requests go through the shared client: `requestDocument` handles the site root, CSRF header,
// timeout and session expiry.
//
// The endpoints are in the `platform_core.api.tour` module. The contract is the
// `contracts/platform_core-tour.openapi.yaml` file in the atonota/corecore repository.
// The server knows the user from the session. The request body has no user name.
import { isTourProgress, type TourProgress } from '@/shell/tour/model';
import type { TourSaveOptions, TourStore } from '@/shell/tour/store';

import type { ApiClient } from './client';
import { ApiError } from './errors';

const METHOD = '/api/method/platform_core.api.tour.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function createTourClient(api: Pick<ApiClient, 'requestDocument'>): TourStore {
  async function call(
    request: {
      method: 'GET' | 'POST';
      name: string;
      query?: Record<string, string>;
      body?: object;
    },
    allowNull: boolean,
  ): Promise<TourProgress | null> {
    const response = await api.requestDocument({
      method: request.method,
      path: `${METHOD}${request.name}`,
      ...(request.query ? { query: request.query } : {}),
      ...(request.body ? { body: request.body } : {}),
    });
    if (!response.ok) throw response.error;
    const value = isRecord(response.body) ? response.body.message : undefined;
    if (value === null && allowNull) return null;
    if (!isTourProgress(value)) {
      throw new ApiError({ kind: 'invalid_response', status: response.status });
    }
    return value;
  }

  return {
    /** The session owner's progress. `null` on the first visit. */
    load(tourId: string) {
      return call({ method: 'GET', name: 'get_tour_progress', query: { tour_id: tourId } }, true);
    },

    /** Writes progress. The server merges the seen steps and returns the result. */
    async save(progress: TourProgress, options: TourSaveOptions = {}) {
      const saved = await call(
        {
          method: 'POST',
          name: 'save_tour_progress',
          body: { ...progress, restart: options.restart === true },
        },
        false,
      );
      if (saved === null) throw new ApiError({ kind: 'invalid_response', status: 200 });
      return saved;
    },
  };
}
