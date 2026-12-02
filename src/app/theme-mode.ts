import { createContext, useContext } from 'react';

import type { ThemeMode } from '@/design/source';

export type ThemeModeChoice = ThemeMode | 'system';

export const THEME_MODE_STORAGE_KEY = 'atonota.theme-mode';
export const THEME_ATTR = 'data-theme';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export interface ThemeModeContextValue {
  /** The user's choice: light, dark or system. */
  choice: ThemeModeChoice;
  /** Ekrana uygulanan tema. */
  resolved: ThemeMode;
  setChoice: (choice: ThemeModeChoice) => void;
}

export const ThemeModeContext = createContext<ThemeModeContextValue | null>(null);

function isChoice(value: unknown): value is ThemeModeChoice {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function readStoredChoice(storage: Storage | undefined = safeStorage()): ThemeModeChoice {
  try {
    const raw = storage?.getItem(THEME_MODE_STORAGE_KEY);
    return isChoice(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function safeStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DARK_QUERY).matches
    : false;
}

export function resolveThemeMode(choice: ThemeModeChoice, prefersDark: boolean): ThemeMode {
  if (choice === 'system') return prefersDark ? 'dark' : 'light';
  return choice;
}

/** Writes `<html data-theme>` and the `color-scheme` value. The semantic update is immediate. */
export function applyThemeToDocument(mode: ThemeMode, doc: Document = document): void {
  doc.documentElement.setAttribute(THEME_ATTR, mode);
  doc.documentElement.style.colorScheme = mode;
}

export function useThemeMode(): ThemeModeContextValue {
  const ctx = useContext(ThemeModeContext);
  if (!ctx) {
    throw new Error('useThemeMode yalnız ThemeModeProvider içinde kullanılır.');
  }
  return ctx;
}
