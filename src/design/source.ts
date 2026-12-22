import type { BrandTokens } from '@/brand';
import { getBrand } from '@/brand/ready';

import type { runtimeDesignSource } from '../../vite/runtime-design-source';

export type SizeKey = 'sm' | 'md' | 'lg';
export type ThemeMode = 'light' | 'dark';
type RuntimeSource = typeof runtimeDesignSource;

declare const __RUNTIME_DESIGN_SOURCE__: RuntimeSource;

/**
 * Design rules from `design/source` plus the brand colours from the brand tokens.json (AJA-4625).
 * The bundle carries only the rules. `@/brand/ready` loads the brand before this module runs.
 */
export function withBrandTokens(source: RuntimeSource, tokens: BrandTokens) {
  const c = tokens.color;
  return {
    ...source,
    primary: {
      ...source.primary,
      color: c.primary,
      hover: c.primaryHover,
      active: c.primaryActive,
      dark: { ...source.primary.dark, text: c.primary },
      ink: { light: c.accent.light, dark: c.accent.dark },
    },
    mascot: { ...source.mascot, colors: { ...source.mascot.colors, body: c.primary } },
    font: { family: tokens.font.family },
  };
}

export type DesignSource = ReturnType<typeof withBrandTokens>;

export const designSource: DesignSource = withBrandTokens(__RUNTIME_DESIGN_SOURCE__, getBrand().tokens);
