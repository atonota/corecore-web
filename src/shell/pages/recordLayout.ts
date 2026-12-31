import { type RefObject, useLayoutEffect, useState, useSyncExternalStore } from 'react';

import type { ModuleRegistration } from '@/modules/registry';

export type RecordLayout = NonNullable<ModuleRegistration['recordLayout']>;

export const DEFAULT_RECORD_LAYOUT: RecordLayout = 'side';

/** Only the split view needs room for two columns. Unrecognized declarations fail closed. */
export function recordLayout(
  compact: boolean,
  list: boolean,
  layout: unknown = DEFAULT_RECORD_LAYOUT,
  room = true,
): RecordLayout {
  if (compact || !list) return 'page';
  if (layout === 'tab') return 'tab';
  return layout === 'side' && room ? 'side' : 'page';
}

/**
 * The shell's phone query (`COMPACT_QUERY` in `../layout/useMedia`), repeated here on purpose.
 * Importing that module from this page moved it into a separate shared chunk and pushed the production
 * bundle over its gzip total. `src/testing/view_13.test.tsx` keeps the two strings equal.
 */
export const RECORD_COMPACT_QUERY = '(max-width: 767px), (max-height: 499px)';

/**
 * Least width of the page box for two columns, in rem: a phone-wide list (22), a readable form (33)
 * and the gap. Larger text needs a wider box.
 */
export const RECORD_SIDE_MIN_REM = 56;

/**
 * True if the list and the record both fit in the page box. The box is what the menu and the docked
 * panels leave, so the window width is not used. Without ResizeObserver (jsdom) they fit.
 */
export function useRecordRoom(ref: RefObject<HTMLElement | null>): boolean {
  const [room, setRoom] = useState(false);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setRoom(
        typeof ResizeObserver === 'undefined' || box.clientWidth >= RECORD_SIDE_MIN_REM * rem,
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [ref]);
  return room;
}

/** True while the screen is a phone. The value follows screen changes without a reload. */
export function useRecordCompact(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(RECORD_COMPACT_QUERY);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia(RECORD_COMPACT_QUERY).matches,
    () => false,
  );
}
