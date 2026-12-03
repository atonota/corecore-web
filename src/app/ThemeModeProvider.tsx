import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  DARK_QUERY,
  THEME_MODE_STORAGE_KEY,
  ThemeModeContext,
  applyThemeToDocument,
  readStoredChoice,
  resolveThemeMode,
  safeStorage,
  systemPrefersDark,
  type ThemeModeChoice,
} from './theme-mode';

export function ThemeModeProvider({
  children,
  initialChoice,
}: {
  children: ReactNode;
  initialChoice?: ThemeModeChoice;
}) {
  const [choice, setChoiceState] = useState<ThemeModeChoice>(
    () => initialChoice ?? readStoredChoice(),
  );
  const [prefersDark, setPrefersDark] = useState<boolean>(systemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(DARK_QUERY);
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const resolved = resolveThemeMode(choice, prefersDark);

  useEffect(() => {
    applyThemeToDocument(resolved);
  }, [resolved]);

  const setChoice = useCallback((next: ThemeModeChoice) => {
    setChoiceState(next);
    try {
      safeStorage()?.setItem(THEME_MODE_STORAGE_KEY, next);
    } catch {
      // If storage is disabled, the choice lasts only for the session.
    }
  }, []);

  const value = useMemo(() => ({ choice, resolved, setChoice }), [choice, resolved, setChoice]);
  return <ThemeModeContext.Provider value={value}>{children}</ThemeModeContext.Provider>;
}
