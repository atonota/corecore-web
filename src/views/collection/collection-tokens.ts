import type { theme } from 'antd';
import type { CSSProperties } from 'react';

import { designSource as source } from '@/design/source';

export function collectionVariables(
  token: ReturnType<typeof theme.useToken>['token'],
  mode: 'dark' | 'light',
): CSSProperties {
  return {
    '--collection-bg': token.colorBgLayout,
    '--collection-surface': token.colorBgContainer,
    '--collection-elevated': token.colorBgElevated,
    '--collection-text': token.colorText,
    '--collection-muted': token.colorTextSecondary,
    '--collection-primary': source.primary.color,
    '--collection-focus': mode === 'light' ? source.primary.light.text : source.primary.color,
    '--collection-selected': token.colorPrimaryBg,
    '--collection-border': token.colorBorderSecondary,
    // Spacing follows the density profile (CW-P26). Comfortable: 12 and 24 px (half and full card padding).
    '--collection-gap': 'var(--space-sm)',
    '--collection-padding': 'var(--space-lg)',
    '--collection-radius': 'var(--radius)',
    '--collection-font': 'var(--font-default)',
    '--collection-title': source.header.settings.titleSize + 'px',
    '--collection-line': source.typography.default + 8 + 'px',
    '--collection-control': 'var(--btn-h-md)',
    '--collection-hit': 'var(--hit-target, var(--btn-h-md))',
    // Row height has three levels: 36, 42 and 48 px. The values come from the control sizes.
    '--collection-row-sm': source.sizes.sm.input.height + 'px',
    '--collection-row-md': source.sizes.md.input.height + 'px',
    '--collection-row-lg': source.sizes.lg.input.height + 'px',
    // Phone toolbar: four buttons fit on one line at 320 px (AJA-880 draft).
    '--collection-chip-font': source.sizes.sm.button.fontSize + 'px',
    '--collection-chip-hit': source.sizes.lg.button.height + 'px',
    '--collection-chip-pad': source.cards.padding / 3 + 'px',
    '--collection-chip-gap': source.cards.padding / 6 + 'px',
    '--collection-icon': source.layoutTokens.iconSize + 'px',
    '--collection-column': source.sizes.md.input.height * 4 + 'px',
    '--collection-number': source.sizes.md.input.height * 3 + 'px',
    '--collection-lane': source.sizes.md.input.height * 6 + 'px',
    '--collection-timeline': source.sizes.md.input.height * 12 + 'px',
    '--collection-mark': 'var(--focus-indicator-size)',
    '--collection-duration': 'var(--motion-duration-mid)',
    '--collection-ease': 'var(--motion-easing-standard)',
    '--collection-dropdown-duration': 'var(--motion-duration-dropdown)',
    '--collection-dropdown-ease': 'var(--motion-easing-dropdown)',
    '--collection-shadow': 'var(--shadow-dropdown)',
    // Phone bottom sheet (CW-P1): the dimmed page behind it and the top corners of the sheet.
    '--collection-mask': token.colorBgMask,
    '--collection-sheet-radius': 'var(--r-surface-lg)',
  } as CSSProperties;
}
/** The source has no calendar type. The calendar is added last (CW-P160). */
export const collectionViewOptions = [
  ...source.header.viewTypes
    .filter((view) => view.value !== 'form')
    .map(({ value }) => ({ value })),
  { value: 'calendar' },
];

/** Row height levels. On a touch screen the row is at least `lg`. */
export type CollectionRowHeight = 'sm' | 'md' | 'lg';
/**
 * Below this width the collection switches to the phone layout. The unit is rem.
 * The value is the phone breakpoint in the approved AJA-880 draft (47.99rem).
 * The measure looks at the collection's own width, not the window.
 */
export const collectionPhoneMaxRem = 48;
