import { useSyncExternalStore } from 'react';

/** The inverse of the phone shell query (`src/shell/layout/useMedia.ts`). */
const WIDE_QUERY = '(min-width: 768px) and (min-height: 500px)';

export function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE_QUERY);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}
