/**
 * TEMPORARY / BORC(foundation): Record screen design token adapter.
 *
 * Removal condition: when the `src/design` module of the `foundation` work merges into `main`,
 * this file is deleted entirely and `RecordView` uses the `src/design` theme and CSS
 * variables directly (Review 2 Major 5).
 *
 * Single source: `design/source/control-size-config.json`.
 */
import { designSource as controlSizeConfig } from '@/design/source';
import { theme as antdTheme, type ThemeConfig } from 'antd';
import type { CSSProperties } from 'react';
import { radiusGlobalTokens, withRadius } from '@/design/radius';
import {
  danger,
  focusIndicator,
  hitTarget,
  placeholder,
  primary as accessiblePrimary,
} from '@/design/tokens';

export type RecordThemeMode = 'light' | 'dark';

const LIGHT_SHADOWS = controlSizeConfig.derived.shadowCss;
const DARK_SHADOWS = controlSizeConfig.derived.shadowCssDark;
const BASE_ANTD_TOKENS = antdTheme.getDesignToken();

// Ant Design retains the trigger gap when it moves the colour popup to the viewport edge.
export const colorPickerTheme: ThemeConfig = { token: { marginXXS: 0 } };

/**
 * Central phone breakpoint (<= screenSMMax) and link search debounce delay from design tokens.
 * The design source has no dedicated search-delay token yet. The debounce reuses the shortest
 * interaction delay in the source (`sidebar.flyout.closeDelay`, 180 ms) so the value stays central.
 * Removal condition: if `foundation` adds a shared search-delay token, bind this value to it.
 */
export const RECORD_PHONE_MAX_WIDTH_PX: number = BASE_ANTD_TOKENS.screenSMMax;
export const RECORD_LINK_SEARCH_DEBOUNCE_MS: number = controlSizeConfig.sidebar.flyout.closeDelay;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Derives Ant Design ConfigProvider tokens directly from design/source/control-size-config.json (AD-1).
 * Surrounding focus rings are disabled (`lineWidthFocus: 0`, `controlOutlineWidth: 0`).
 */
export function buildRecordAntdTheme(mode: RecordThemeMode): ThemeConfig {
  const isDark = mode === 'dark';
  const primary = controlSizeConfig.primary;
  const darkPalette = controlSizeConfig.darkPalette;
  const sizes = controlSizeConfig.sizes;

  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: primary.color,
      colorPrimaryHover: primary.hover,
      colorPrimaryActive: primary.active,
      colorLink: primary.color,
      colorLinkHover: primary.hover,
      colorLinkActive: primary.active,
      colorInfo: primary.color,
      fontFamily: "'Outfit Variable', 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif",
      fontFamilyCode: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: controlSizeConfig.typography.default,
      fontSizeSM: controlSizeConfig.typography.min,
      fontSizeLG: sizes.lg.input.fontSize,
      controlHeight: sizes.md.input.height,
      controlHeightSM: sizes.sm.input.height,
      controlHeightLG: sizes.lg.input.height,
      // Corners come from the radius.md steps (Decision 45).
      ...radiusGlobalTokens,
      controlOutline: 'transparent',
      controlOutlineWidth: 0,
      lineWidthFocus: 0,
      ...(isDark
        ? {
            colorBgLayout: darkPalette.layout,
            colorBgContainer: darkPalette.panel,
            colorBgElevated: darkPalette.elevated,
            colorBorder: darkPalette.border,
            colorBorderSecondary: darkPalette.borderSecondary,
            colorSplit: darkPalette.borderSecondary,
            colorTextPlaceholder: placeholder.dark,
          }
        : {}),
    },
    components: withRadius(
      {
        Button: {
          controlHeight: sizes.md.button.height,
          controlHeightSM: sizes.sm.button.height,
          controlHeightLG: sizes.lg.button.height,
          contentFontSize: sizes.md.button.fontSize,
          contentFontSizeSM: sizes.sm.button.fontSize,
          contentFontSizeLG: sizes.lg.button.fontSize,
          fontWeight: controlSizeConfig.fontWeight.md,
          primaryColor: accessiblePrimary[mode].text,
          primaryShadow: isDark ? DARK_SHADOWS.button : LIGHT_SHADOWS.button,
          defaultShadow: isDark ? DARK_SHADOWS.button : LIGHT_SHADOWS.button,
          dangerShadow: isDark ? DARK_SHADOWS.button : LIGHT_SHADOWS.button,
          ...(isDark
            ? {
                colorPrimaryBg: hexToRgba(primary.color, primary.dark.background),
                defaultBg: darkPalette.button,
                defaultHoverBg: darkPalette.buttonHover,
                defaultActiveBg: darkPalette.buttonHover,
                defaultBorderColor: darkPalette.buttonBorder,
                defaultHoverBorderColor: darkPalette.buttonBorder,
                defaultActiveBorderColor: darkPalette.buttonBorder,
              }
            : {}),
        },
        Input: {
          activeBorderColor: isDark ? darkPalette.border : BASE_ANTD_TOKENS.colorBorder,
          controlHeight: sizes.md.input.height,
          controlHeightSM: sizes.sm.input.height,
          controlHeightLG: sizes.lg.input.height,
          inputFontSize: sizes.md.input.fontSize,
          inputFontSizeSM: sizes.sm.input.fontSize,
          inputFontSizeLG: sizes.lg.input.fontSize,
          activeShadow: 'none',
          ...(isDark
            ? {
                colorBgContainer: darkPalette.input,
                activeBg: darkPalette.input,
                hoverBg: darkPalette.input,
                activeBorderColor: darkPalette.border,
              }
            : {}),
        },
        InputNumber: {
          // Border and prefix of a wrong number, in the readable error colour of the message.
          colorError: danger[mode].color,
          activeBorderColor: isDark ? darkPalette.border : BASE_ANTD_TOKENS.colorBorder,
          controlHeight: sizes.md.input.height,
          controlHeightSM: sizes.sm.input.height,
          controlHeightLG: sizes.lg.input.height,
          inputFontSize: sizes.md.input.fontSize,
          activeShadow: 'none',
          ...(isDark
            ? {
                colorBgContainer: darkPalette.input,
                activeBg: darkPalette.input,
                hoverBg: darkPalette.input,
                activeBorderColor: darkPalette.border,
              }
            : {}),
        },
        Select: {
          activeBorderColor: isDark ? darkPalette.border : BASE_ANTD_TOKENS.colorBorder,
          controlHeight: sizes.md.input.height,
          controlHeightSM: sizes.sm.input.height,
          controlHeightLG: sizes.lg.input.height,
          fontSize: sizes.md.input.fontSize,
          fontSizeLG: sizes.lg.input.fontSize,
          optionFontSize: controlSizeConfig.typography.default,
          activeOutlineColor: 'transparent',
          ...(isDark
            ? {
                selectorBg: darkPalette.input,
                colorBgContainer: darkPalette.input,
                activeBorderColor: darkPalette.border,
              }
            : {}),
        },
        Tabs: {
          titleFontSize: controlSizeConfig.choice.tabs.fontSize,
          horizontalItemGutter: controlSizeConfig.choice.tabs.gap,
          itemSelectedColor: isDark ? primary.hover : hexToRgba(primary.light.text, 1),
          itemHoverColor: isDark ? primary.hover : hexToRgba(primary.light.text, 1),
          inkBarColor: primary.color,
        },
      },
      controlSizeConfig.cards.radius,
    ),
  };
}

/**
 * Generates CSS custom properties strictly from control-size-config.json and resolved antd tokens (ST-2).
 */
export function buildRecordCssVariables(mode: RecordThemeMode): CSSProperties {
  const isDark = mode === 'dark';
  const themeConfig = buildRecordAntdTheme(mode);
  const resolved = antdTheme.getDesignToken(themeConfig);
  const sizes = controlSizeConfig.sizes;
  const typo = controlSizeConfig.typography;
  const primary = controlSizeConfig.primary;
  const darkPalette = controlSizeConfig.darkPalette;
  const shadows = isDark ? DARK_SHADOWS : LIGHT_SHADOWS;
  const headerCfg = controlSizeConfig.header.settings;
  const lineHeightDelta = Number.parseInt(typo.lineHeightRule.replace(/[^0-9]/g, ''), 10);

  const vars: Record<string, string> = {
    '--rv-color-primary': primary.color,
    '--rv-color-primary-hover': primary.hover,
    '--rv-color-primary-active': primary.active,
    '--rv-color-bg': resolved.colorBgLayout,
    '--rv-color-panel': resolved.colorBgContainer,
    '--rv-color-elevated': resolved.colorBgElevated,
    '--rv-color-input': isDark ? darkPalette.input : resolved.colorBgContainer,
    // A signature is ink on paper. The image is saved for good, so both colours are the light
    // theme's in both themes.
    '--rv-signature-paper': controlSizeConfig.lightPalette.input,
    '--rv-signature-ink': BASE_ANTD_TOKENS.colorText,
    '--rv-color-border': resolved.colorBorder,
    '--rv-color-border-secondary': resolved.colorBorderSecondary,
    '--rv-color-text': resolved.colorText,
    '--rv-color-text-secondary': resolved.colorTextSecondary,
    '--rv-color-danger': danger[mode].color,
    '--rv-focus-color': focusIndicator[mode].color,
    '--rv-color-danger-bg': resolved.colorErrorBg,
    '--rv-color-warning': resolved.colorWarningText,
    '--rv-color-warning-bg': resolved.colorWarningBg,
    '--rv-color-dirty-dot': resolved.colorWarning,
    '--rv-btn-primary-fg': accessiblePrimary[mode].text,
    '--rv-btn-primary-hover-fg': accessiblePrimary[mode].textHover,
    '--rv-btn-primary-dark-bg': accessiblePrimary.dark.background,
    '--rv-btn-primary-dark-hover-bg': accessiblePrimary.dark.backgroundHover,
    '--rv-btn-primary-dark-active-bg': accessiblePrimary.dark.backgroundActive,
    '--rv-pill-primary-fg': isDark ? primary.hover : hexToRgba(primary.light.text, 1),
    '--rv-pill-primary-bg': hexToRgba(primary.color, primary.dark.background),
    // The active date segment uses the brand tint instead of WebKit's native focus ring.
    '--rv-date-segment-bg': hexToRgba(primary.color, primary.dark.background),
    // The antd green and red are too light for small text on their own tint (below 4.5:1).
    '--rv-pill-success-fg': isDark ? resolved.colorSuccessText : hexToRgba(primary.light.text, 1),
    '--rv-pill-success-bg': resolved.colorSuccessBg,
    '--rv-pill-warning-fg': isDark ? resolved.colorWarningText : hexToRgba(primary.light.text, 1),
    '--rv-pill-warning-bg': resolved.colorWarningBg,
    '--rv-pill-danger-fg': danger[mode].color,
    '--rv-pill-danger-bg': resolved.colorErrorBg,
    '--rv-font-min': `${typo.min}px`,
    '--rv-font-ui': resolved.fontFamily,
    '--rv-font-section': `${typo.headings.h2}px`,
    '--rv-font-section-lh': `${typo.headings.h2 + lineHeightDelta}px`,
    '--rv-hit-target': `${hitTarget.coarse}px`,
    '--rv-font-min-lh': `${typo.min + lineHeightDelta}px`,
    '--rv-font-body': `${typo.default}px`,
    '--rv-font-body-lh': `${typo.default + lineHeightDelta}px`,
    '--rv-font-control-md': `${sizes.md.input.fontSize}px`,
    '--rv-font-control-md-lh': `${sizes.md.input.fontSize + lineHeightDelta}px`,
    '--rv-font-title': `${typo.headings.h1}px`,
    '--rv-font-title-lh': `${typo.headings.h1 + lineHeightDelta}px`,
    '--rv-font-title-mobile': `${typo.headings.h1}px`,
    '--rv-font-title-mobile-lh': `${typo.headings.h1 + lineHeightDelta}px`,
    '--rv-font-weight-sm': String(controlSizeConfig.fontWeight.sm),
    '--rv-font-weight-md': String(controlSizeConfig.fontWeight.md),
    '--rv-font-weight-lg': String(controlSizeConfig.fontWeight.lg),
    '--rv-font-mono': resolved.fontFamilyCode,
    '--rv-control-h-sm': `${sizes.sm.input.height}px`,
    '--rv-control-h-md': `${sizes.md.input.height}px`,
    '--rv-control-h-lg': `${sizes.lg.input.height}px`,
    '--rv-checkbox-h': `${controlSizeConfig.choice.checkbox.height}px`,
    '--rv-tag-h': `${controlSizeConfig.choice.tag.height}px`,
    '--rv-radius': `${controlSizeConfig.radius.default}px`,
    '--rv-card-radius': `${controlSizeConfig.cards.radius}px`,
    '--rv-space-2xs': `${resolved.paddingXXS}px`,
    '--rv-space-xs': `${resolved.paddingXS}px`,
    '--rv-space-sm': `${resolved.paddingSM}px`,
    '--rv-space-md': `${resolved.padding}px`,
    '--rv-space-lg': `${resolved.paddingMD}px`,
    '--rv-space-xl': `${controlSizeConfig.cards.padding}px`,
    '--rv-table-col-check-min': `${sizes.sm.input.height * 2}px`,
    '--rv-table-col-num-min': `${sizes.sm.input.height * 4}px`,
    '--rv-table-col-date-min': `${sizes.sm.input.height * 4.5}px`,
    '--rv-table-col-text-min': `${sizes.sm.input.height * 5}px`,
    '--rv-table-col-action-w': `${sizes.sm.button.height * 1.5}px`,
    '--rv-color-input-w': `${sizes.sm.input.height * 4}px`,
    '--rv-signature-w': `${sizes.lg.input.height * 6}px`,
    '--rv-signature-h': `${sizes.lg.input.height * 2.5}px`,
    '--rv-signature-font-size': `${headerCfg.titleSize}px`,
    '--rv-signature-pad-x': `${resolved.padding}px`,
    '--rv-shadow-card': shadows.card,
    '--rv-shadow-button': shadows.button,
    '--rv-shadow-input': shadows.input,
    '--rv-shadow-header': resolved.boxShadowSecondary,
    '--rv-motion-duration': `${controlSizeConfig.focusDim.duration}ms`,
    '--rv-motion-easing': controlSizeConfig.focusDim.easing,
    '--rv-focus-line-size': `${resolved.lineWidthBold}px`,
  };

  return vars as CSSProperties;
}
