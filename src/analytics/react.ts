import { useEffect } from 'react';

import { startAnalytics, trackPageView } from './client';
import type { Surface } from './events';

/** Starts measurement while the component is on screen. */
export function useAnalytics(surface: Surface): void {
  useEffect(() => startAnalytics({ surface }), [surface]);
}

/** One `page_view` per route change. `pathKey` is the real path, `template` is what is sent. */
export function usePageView(template: string, pathKey: string): void {
  useEffect(() => trackPageView(template, pathKey), [template, pathKey]);
}
