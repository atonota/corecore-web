/** Renders in the Turkish interface. A test that expects Turkish shell text chooses it here. */
import { render as renderPlain, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';

import { LanguageProvider } from '@/app/locale';

function Turkish({ children }: { children: ReactNode }) {
  return <LanguageProvider initialLanguage="tr">{children}</LanguageProvider>;
}

export function render(ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  return renderPlain(ui, { ...options, wrapper: Turkish });
}
