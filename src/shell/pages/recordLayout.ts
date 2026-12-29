import { type RefObject, useLayoutEffect, useState, useSyncExternalStore } from 'react';

/**
 * Record layout (VIEW-13, CW-P150). The layout engine's fixed default lives here.
 * `side`: on a wide screen the record opens beside its list. `page`: the record is a full page.
 * Choosing another layout belongs to the UI01 layout contract; this card only fixes the default.
 */
export type RecordLayout = 'side' | 'page';

export const DEFAULT_RECORD_LAYOUT: RecordLayout = 'side';

/**
 * The layout of the record route. A phone (the shell's compact query, so 320 px too) always gets the full page.
 * So does a box without room for both columns (`useRecordRoom`).
 * Without a list connection there is nothing to show beside the record, so it is a full page as well.
 */
export function recordLayout(compact: boolean, list: boolean): RecordLayout {
  return compact || !list ? 'page' : DEFAULT_RECORD_LAYOUT;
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
