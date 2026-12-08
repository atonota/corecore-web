/**
 * Tour progress stores. Product pages use the server store: `@/api/tour-client`.
 * The memory store is for unit tests. The browser store is only for the demo page.
 * All three stores apply the server's merge rule (`mergeProgress`).
 */
import { isTourProgress, mergeProgress, type TourProgress } from './model';

export interface TourSaveOptions {
  /** Restarts the tour. Seen steps are cleared. */
  restart?: boolean;
}

export interface TourStore {
  /** Returns `null` on the first visit. */
  load(tourId: string): Promise<TourProgress | null>;
  /** Returns the merged progress. */
  save(progress: TourProgress, options?: TourSaveOptions): Promise<TourProgress>;
}

export function createMemoryTourStore(): TourStore {
  const records = new Map<string, TourProgress>();
  return {
    load: (tourId) => Promise.resolve(records.get(tourId) ?? null),
    save(progress, options = {}) {
      const merged = mergeProgress(
        records.get(progress.tour_id) ?? null,
        progress,
        options.restart === true,
      );
      records.set(progress.tour_id, merged);
      return Promise.resolve(merged);
    },
  };
}

/** The smallest storage interface, like `localStorage`. */
export interface TourBacking {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'atonota.tour';

/** Only for the demo page. The key carries the user and the tour. */
export function createBrowserTourStore(backing: TourBacking, user: string): TourStore {
  const key = (tourId: string) => `${KEY}:${user}:${tourId}`;
  const read = (tourId: string): TourProgress | null => {
    try {
      const value: unknown = JSON.parse(backing.getItem(key(tourId)) ?? 'null');
      return isTourProgress(value) ? value : null;
    } catch {
      return null;
    }
  };
  return {
    load: (tourId) => Promise.resolve(read(tourId)),
    save(progress, options = {}) {
      const merged = mergeProgress(read(progress.tour_id), progress, options.restart === true);
      backing.setItem(key(progress.tour_id), JSON.stringify(merged));
      return Promise.resolve(merged);
    },
  };
}
