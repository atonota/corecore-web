import { useEffect, useSyncExternalStore } from 'react';

import type * as WideChunk from '../wide';

/**
 * Loader of the wide-screen chunk (AJA-3667, design document AJA-3605 section 3).
 * The chunk is loaded with `import()` only while `COMPACT_QUERY` does not match.
 * Until the chunk arrives the hook returns null. The sidebar is drawn solid then.
 * If the chunk fails, the shell keeps working without it. No warning is shown.
 * The log holds a fixed message only, so no personal data is written.
 */
export type WideKit = typeof WideChunk;

let kit: WideKit | null = null;
let loading = false;
const listeners = new Set<() => void>();

function load() {
  if (kit || loading) return;
  loading = true;
  import('../wide').then(
    (m) => {
      kit = m;
      loading = false;
      listeners.forEach((l) => l());
    },
    () => {
      // A later switch to the wide layout tries again.
      loading = false;
      console.info('[shell] Geniş ekran parçası yüklenemedi. Kabuk temel görünümle sürüyor.');
    },
  );
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Returns the wide-screen chunk on wide screens once it is loaded. Otherwise null. */
export function useWideKit(wide: boolean): WideKit | null {
  const loaded = useSyncExternalStore(
    subscribe,
    () => kit,
    () => null,
  );
  useEffect(() => {
    if (wide) load();
  }, [wide]);
  return wide ? loaded : null;
}
