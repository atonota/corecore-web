import { useCallback, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

import { DENSITY_ATTR, resolveDensity, type DensityProfile } from '@/design/density';

import { DENSITY_STORAGE_KEY, DensityContext, readStoredDensity } from './density';
import { safeStorage } from './theme-mode';

/** Holds the density profile and writes it on `<html data-density>` (CW-P26). */
export function DensityProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<DensityProfile | null>(() => readStoredDensity());
  const [hint, setHint] = useState<DensityProfile | undefined>(undefined);
  const profile = resolveDensity(choice, hint);

  // A layout effect writes the profile before the first paint, so a stored choice does not shift the page.
  useLayoutEffect(() => {
    document.documentElement.setAttribute(DENSITY_ATTR, profile);
  }, [profile]);

  const setChoice = useCallback((next: DensityProfile | null) => {
    setChoiceState(next);
    try {
      if (next) safeStorage()?.setItem(DENSITY_STORAGE_KEY, next);
      else safeStorage()?.removeItem(DENSITY_STORAGE_KEY);
    } catch {
      // If storage is disabled, the choice lasts only until the page closes.
    }
  }, []);

  const value = useMemo(
    () => ({ choice, hint, profile, setChoice, setHint }),
    [choice, hint, profile, setChoice],
  );
  return <DensityContext.Provider value={value}>{children}</DensityContext.Provider>;
}
