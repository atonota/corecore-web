/**
 * Shared design tokens for the panel and the sign-in theme (AJA-4518, decision note AJA-4517).
 *
 * The panel owns the decisions. This module turns the panel's computed CSS variables into a plain
 * JSON file: `design/shared/tokens.json`. The sign-in theme in the backend repository keeps a
 * byte-for-byte copy and writes its CSS from it. The theme never reads the raw source file: some
 * values (link, error, dark primary button) are computed here and must not be computed twice.
 *
 * File rules:
 * - The key is the CSS variable name without the leading `--`.
 * - The value is the exact CSS text, with its unit.
 * - `light` carries every shared value. `dark`, `coarse` and `reducedMotion` carry only the values
 *   that change in that state.
 * - Keys are sorted alphabetically.
 *
 * `scripts/shared-tokens.mjs` writes the file. The panel runtime does not import this module.
 */
import source from '../../design/source/control-size-config.json';

import { darkVariables, rootVariables } from './css-variables';
import { border, danger, hitTarget, primary } from './tokens';

export const SHARED_SOURCE_FILE = 'design/source/control-size-config.json';
export const SHARED_SCHEMA = 'shared-tokens/v1';

/** Shared names that the panel CSS already has under the same name. */
const FROM_PANEL_CSS = [
  'font-ui',
  'font-code',
  'font-min',
  'font-body',
  'font-h1',
  'font-h2',
  'font-h3',
  'font-weight-sm',
  'font-weight-md',
  'font-weight-lg',
  'control-h-sm',
  'control-h-md',
  'control-h-lg',
  'space-xxs',
  'space-xs',
  'space-sm',
  'space-md',
  'space-lg',
  'space-xl',
  'space-xxl',
  'form-max-width',
  'help-panel-width',
  'content-min-width',
  'card-padding',
  'icon-size',
  'radius',
  'card-radius',
  'hit-target',
  'focus-indicator-size',
  'focus-indicator-color',
  'motion-easing-standard',
  'motion-duration-fast',
  'motion-duration-mid',
  'motion-duration-instant',
  'color-primary',
  'color-primary-hover',
  'color-primary-active',
  'primary-text',
  'primary-text-hover',
  'color-bg-layout',
  'color-bg-panel',
  'color-bg-panel-alt',
  'color-bg-elevated',
  'color-bg-input',
  'color-bg-button',
  'color-bg-button-hover',
  'color-text',
  'color-text-quiet',
  'color-line',
  'color-ink',
  'color-tint',
  'color-ok',
  'color-warn',
  'color-link',
  'color-link-hover',
  'color-link-active',
  // The decision note lists shadows as panel-only. The sign-in and account themes use these two
  // today (`var(--at-shadow-card)`, `var(--at-shadow-dropdown)`), so they are shared.
  'shadow-card',
  'shadow-dropdown',
] as const;

/**
 * Shared names that are not in the panel CSS under that name.
 * `primary-bg*` exist in the panel CSS only in the dark theme; in the light theme the primary button
 * background is the primary colour.
 */
const SHARED_ONLY = [
  'primary-bg',
  'primary-bg-hover',
  'primary-bg-active',
  'color-error',
  'border-width',
  'line-height',
  'line-height-tight',
  'color-ok-tint',
  'color-warn-tint',
  'color-error-tint',
] as const;

export const SHARED_NAMES: readonly string[] = [...FROM_PANEL_CSS, ...SHARED_ONLY];

/** Panel variables that never go to the shared file. The test checks a sample of each group. */
export const PANEL_ONLY_NAMES: readonly string[] = [
  'btn-h-md',
  'input-h-md',
  'font-default',
  'menu-width',
  'assist-width',
  'bar-height',
  'rail-width',
  'content-max-width',
  'topbar-height',
  'sidebar-width',
  'sidebar-rail-width',
  'bg-layout',
  'bg-panel',
  'bg-elevated',
  'bg-input',
  'bg-button',
  'z-popup-base',
  'z-dim-overlay',
  'z-dim-source',
  'table-col-min-text',
  'hit-expand',
  'hit-min-target',
  'focus-dim-color',
  'focus-dim-blur',
  'shadow-button',
  'shadow-input',
  'motion-duration-slow',
  'motion-duration-dropdown',
  'motion-easing-dropdown',
  'danger-text',
  'danger-bg',
  'color-text-secondary',
  'color-draft-bg',
  'color-draft-text',
  'icon-rtl-scale',
];

export interface SharedTokens {
  schema: typeof SHARED_SCHEMA;
  source: { file: string; sha256: string };
  light: Record<string, string>;
  dark: Record<string, string>;
  coarse: Record<string, string>;
  reducedMotion: Record<string, string>;
}

const px = (n: number) => `${n}px`;

function sorted(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function fromPanel(vars: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of FROM_PANEL_CSS) {
    const value = vars[`--${name}`];
    if (value === undefined) throw new Error(`Panel CSS değişkeni yok: --${name}`);
    out[name] = value;
  }
  return out;
}

function lightValues(): Record<string, string> {
  const tint = source.shared.statusTint.light;
  return {
    ...fromPanel(rootVariables()),
    'primary-bg': primary.color,
    'primary-bg-hover': primary.hover,
    'primary-bg-active': primary.active,
    'color-error': danger.light.color,
    'border-width': px(border.width),
    'line-height': String(source.shared.lineHeight.body),
    'line-height-tight': String(source.shared.lineHeight.tight),
    'color-ok-tint': tint.ok,
    'color-warn-tint': tint.warn,
    'color-error-tint': tint.error,
  };
}

function darkValues(): Record<string, string> {
  const tint = source.shared.statusTint.dark;
  const dark = darkVariables();
  return {
    ...fromPanel({ ...rootVariables(), ...dark }),
    'primary-bg': primary.dark.background,
    'primary-bg-hover': primary.dark.backgroundHover,
    'primary-bg-active': primary.dark.backgroundActive,
    'color-error': danger.dark.color,
    'border-width': px(border.width),
    'line-height': String(source.shared.lineHeight.body),
    'line-height-tight': String(source.shared.lineHeight.tight),
    'color-ok-tint': tint.ok,
    'color-warn-tint': tint.warn,
    'color-error-tint': tint.error,
  };
}

/** Builds the shared token file. `sourceSha256` is the SHA-256 of the source file bytes. */
export function buildSharedTokens(sourceSha256: string): SharedTokens {
  const light = lightValues();
  const darkAll = darkValues();
  const dark = Object.fromEntries(Object.entries(darkAll).filter(([name, value]) => light[name] !== value));
  // Reduced motion stops every positive shared duration. `instant` is already 0 ms.
  const reducedMotion = Object.fromEntries(
    Object.entries(light)
      .filter(([name, value]) => name.startsWith('motion-duration-') && value !== '0ms')
      .map(([name]) => [name, '0ms']),
  );
  return {
    schema: SHARED_SCHEMA,
    source: { file: SHARED_SOURCE_FILE, sha256: sourceSha256 },
    light: sorted(light),
    dark: sorted(dark),
    coarse: sorted({ 'hit-target': px(hitTarget.coarse) }),
    reducedMotion: sorted(reducedMotion),
  };
}
