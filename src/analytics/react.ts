import { useCallback, useEffect } from 'react';

import { startAnalytics, trackPageView, trackPurchase, type PurchaseParams } from './client';
import type { Surface } from './events';

/** Starts measurement while the surface component stays mounted. */
export function useAnalytics(surface: Surface): void {
  useEffect(() => startAnalytics({ surface }), [surface]);
}

/** Dispatches one `page_view` per route change using the route template. */
export function usePageView(template: string, pathKey: string): void {
  useEffect(() => trackPageView(template, pathKey), [template, pathKey]);
}

/** Returns a callback that fires a purchase conversion for the given route template. */
export function usePurchase(template: string): (params?: PurchaseParams) => void {
  return useCallback((params?: PurchaseParams) => trackPurchase(template, params), [template]);
}
