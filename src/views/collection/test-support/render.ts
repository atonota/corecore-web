import { render as baseRender, type RenderOptions } from '@testing-library/react';
import { createElement, type ReactElement, type ReactNode } from 'react';

import { LanguageProvider } from '@/app/locale';

/**
 * Renders a list view in the sample session language (Turkish).
 * Without a language context the screen is in the fallback language (en-GB) since CW-P5.
 * These tests check the Turkish text, so they set the language here. `rerender` keeps the wrapper.
 */
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(LanguageProvider, { initialLanguage: 'tr', children });

export function render(ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  return baseRender(ui, { wrapper, ...options });
}
