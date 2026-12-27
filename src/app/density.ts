import { createContext, useContext } from 'react';

import { isDensityProfile, type DensityProfile } from '@/design/density';

import { safeStorage } from './theme-mode';

/**
 * The user's density choice is kept in this browser (CW-P26).
 * The server has no endpoint to save the choice (CC-P275 out of scope). The server sends only a suggestion.
 */
export const DENSITY_STORAGE_KEY = 'atonota.density';

export interface DensityContextValue {
  /** The user's choice. `null` means "follow the suggestion". */
  choice: DensityProfile | null;
  /** The server's regional suggestion from the boot data. `undefined` until it arrives. */
  hint: DensityProfile | undefined;
  /** The profile on screen. */
  profile: DensityProfile;
  setChoice: (choice: DensityProfile | null) => void;
  setHint: (hint: DensityProfile | undefined) => void;
}

export const DensityContext = createContext<DensityContextValue | null>(null);

export function readStoredDensity(
  storage: Storage | undefined = safeStorage(),
): DensityProfile | null {
  try {
    const raw = storage?.getItem(DENSITY_STORAGE_KEY);
    return isDensityProfile(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function useDensity(): DensityContextValue {
  const ctx = useContext(DensityContext);
  if (!ctx) throw new Error('useDensity yalnız DensityProvider içinde kullanılır.');
  return ctx;
}

/** The density state, or `null` outside the provider. Example: a module page tested alone. */
export function useOptionalDensity(): DensityContextValue | null {
  return useContext(DensityContext);
}

const noop = (): void => undefined;

/** Setter for the server suggestion. Outside the provider it does nothing. Example: a test without the app root. */
export function useSetDensityHint(): DensityContextValue['setHint'] {
  return useContext(DensityContext)?.setHint ?? noop;
}
