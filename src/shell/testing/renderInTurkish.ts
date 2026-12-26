/**
 * Renders a component in Turkish for unit tests. The shell text comes from the catalogue (CW-P2).
 * Without a language provider the source language (en-GB) applies, so these tests pick Turkish here.
 * The tests then keep checking the Turkish text letter by letter.
 */
import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement, type ReactNode } from 'react';

import { LanguageProvider } from '@/app/locale';

const turkish = ({ children }: { children: ReactNode }) =>
  createElement(LanguageProvider, { initialLanguage: 'tr', allowPseudo: false, children });

export function renderInTurkish(ui: ReactElement, options?: RenderOptions): RenderResult {
  return render(ui, { wrapper: turkish, ...options });
}
