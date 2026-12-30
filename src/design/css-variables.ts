/**
 * Builds the CSS variables and base style rules from the source decisions.
 * The source `derived.css` is the starting point; the same names are kept here and
 * light/dark values are split into the right blocks.
 */
import { readCspNonce } from './csp-nonce';
import { RTL_ICON_SELECTOR } from './icon-direction';
import { densityCss } from './density';
import { dropdownAnimation, duration, easing, instantMs } from './motion';
import {
  popupRadiusSelectors,
  radiusCssVariables,
  segmentedLargeInnerSelectors,
  segmentedSmallBoxSelector,
} from './radius';
import type { ThemeMode } from './source';
import {
  cursiveLetterSpacing,
  brandTokensFor,
  danger,
  darkPalette,
  layer,
  layout,
  scriptFontStacks,
  space,
  table,
  focusDim,
  fontFamily,
  fontWeight,
  hitArea,
  hitTarget,
  iconDirection,
  textDescription,
  radius,
  shadowsFor,
  sizes,
  typography,
  type BrandTokens,
} from './tokens';

export interface DesignCssOptions {
  /** Tenant primary colour (`#rrggbb`) from bootstrap data (G-67). */
  primaryColor?: string | null | undefined;
}

const px = (n: number) => `${n}px`;
const ms = (n: number) => `${n}ms`;

function block(selector: string, lines: Record<string, string>): string {
  const body = Object.entries(lines)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');
  return `${selector} {\n${body}\n}`;
}

/** Background, text, line, status, link and focus colours. Light and dark themes produce the same names. */
function paletteVars(mode: ThemeMode, brand: BrandTokens): Record<string, string> {
  const p = brand.palette[mode];
  return {
    '--color-bg-layout': p.layout,
    '--color-bg-panel': p.panel,
    '--color-bg-panel-alt': p.panelAlt,
    '--color-bg-elevated': p.elevated,
    '--color-bg-input': p.input,
    '--color-bg-button': p.button,
    '--color-bg-button-hover': p.buttonHover,
    '--color-text': p.text,
    '--color-text-quiet': p.textQuiet,
    '--color-text-secondary': textDescription[mode].color,
    '--color-line': p.line,
    '--color-ink': p.ink,
    '--color-tint': p.tint,
    '--color-ok': p.ok,
    '--color-warn': p.warn,
    '--color-draft-bg': p.draftBg,
    '--color-draft-text': p.draftText,
    '--color-link': brand.link[mode].color,
    '--color-link-hover': brand.link[mode].hover,
    '--color-link-active': brand.link[mode].active,
    '--focus-indicator-color': brand.focusIndicator[mode].color,
  };
}

function shadowVars(mode: ThemeMode): Record<string, string> {
  const sh = shadowsFor(mode);
  return {
    '--shadow-card': sh.card,
    '--shadow-button': sh.button,
    '--shadow-input': sh.input,
    '--shadow-dropdown': sh.dropdown,
  };
}

/** Theme-independent variables. */
export function rootVariables(options: DesignCssOptions = {}): Record<string, string> {
  const { button, input } = sizes;
  const brand = brandTokensFor(options.primaryColor);
  const { primary, focusIndicator } = brand;
  return {
    '--font-ui': fontFamily.ui,
    '--font-ui-greek': scriptFontStacks.greek,
    '--font-ui-arabic': scriptFontStacks.arabic,
    '--font-ui-hebrew': scriptFontStacks.hebrew,
    '--font-ui-devanagari': scriptFontStacks.devanagari,
    '--font-ui-thai': scriptFontStacks.thai,
    '--font-ui-ja': scriptFontStacks.ja,
    '--font-ui-zh-hans': scriptFontStacks.zhHans,
    '--font-ui-zh-hant': scriptFontStacks.zhHant,
    '--font-ui-ko': scriptFontStacks.ko,
    '--letter-spacing-cursive': cursiveLetterSpacing,
    '--font-code': fontFamily.code,
    '--font-min': px(typography.min),
    '--font-default': px(typography.default),
    '--font-body': px(typography.default),
    '--font-h1': px(typography.headings.h1),
    '--font-h2': px(typography.headings.h2),
    '--font-h3': px(typography.headings.h3),
    '--control-h-sm': px(button.sm.height),
    '--control-h-md': px(button.md.height),
    '--control-h-lg': px(button.lg.height),
    '--btn-h-sm': px(button.sm.height),
    '--btn-fs-sm': px(button.sm.fontSize),
    '--btn-lh-sm': px(button.sm.lineBox),
    '--input-h-sm': px(input.sm.height),
    '--input-fs-sm': px(input.sm.fontSize),
    '--input-lh-sm': px(input.sm.lineBox),
    '--btn-h-md': px(button.md.height),
    '--btn-fs-md': px(button.md.fontSize),
    '--btn-lh-md': px(button.md.lineBox),
    '--input-h-md': px(input.md.height),
    '--input-fs-md': px(input.md.fontSize),
    '--input-lh-md': px(input.md.lineBox),
    '--btn-h-lg': px(button.lg.height),
    '--btn-fs-lg': px(button.lg.fontSize),
    '--btn-lh-lg': px(button.lg.lineBox),
    '--input-h-lg': px(input.lg.height),
    '--input-fs-lg': px(input.lg.fontSize),
    '--input-lh-lg': px(input.lg.lineBox),
    '--font-weight-sm': String(fontWeight.sm),
    '--font-weight-md': String(fontWeight.md),
    '--font-weight-lg': String(fontWeight.lg),
    '--color-primary': primary.color,
    '--color-primary-hover': primary.hover,
    '--color-primary-active': primary.active,
    '--primary-text': primary.light.text,
    '--primary-text-hover': primary.light.textHover,
    '--danger-text': danger.light.solidText,
    '--danger-bg': danger.light.background,
    '--danger-bg-hover': danger.light.backgroundHover,
    '--danger-bg-active': danger.light.backgroundActive,
    '--radius': px(radius.control),
    '--card-radius': px(radius.card),
    ...radiusCssVariables,
    '--hit-expand': String(hitArea.expand),
    '--hit-min-target': px(hitArea.minTarget),
    '--hit-target': px(hitTarget.fine),
    '--focus-indicator-size': px(focusIndicator.size),
    '--focus-dim-color': focusDim.light.color,
    '--focus-dim-transparent': focusDim.light.transparent,
    '--focus-dim-blur': px(focusDim.blur),
    '--motion-easing-standard': easing.standard,
    '--motion-easing-dropdown': easing.dropdown,
    '--motion-easing-owl-pop': easing.owlPop,
    '--motion-easing-glide': easing.glide,
    '--motion-easing-linear': easing.linear,
    '--motion-duration-fast': ms(duration.fast),
    '--motion-duration-mid': ms(duration.mid),
    '--motion-duration-slow': ms(duration.slow),
    '--motion-duration-dropdown': ms(duration.dropdown),
    '--motion-duration-focus-dim': ms(duration.focusDim),
    '--motion-duration-flyout': ms(duration.flyout),
    '--motion-duration-rail': ms(duration.rail),
    '--motion-duration-owl-pop': ms(duration.owlPop),
    '--motion-duration-glide': ms(duration.glide),
    '--motion-duration-glide-fade': ms(duration.glideFade),
    '--motion-duration-skeleton': ms(duration.skeleton),
    '--motion-duration-spin': ms(duration.spin),
    '--motion-duration-instant': ms(instantMs),
    '--space-xxs': px(space.xxs),
    '--space-xs': px(space.xs),
    '--space-sm': px(space.sm),
    '--space-md': px(space.md),
    '--space-lg': px(space.lg),
    '--space-xl': px(space.xl),
    '--space-xxl': px(space.xxl),
    '--z-popup-base': String(layer.popupBase),
    '--z-dim-overlay': String(layer.dimOverlay),
    '--z-dim-source': String(layer.dimSource),
    '--content-max-width': px(layout.contentMaxWidth),
    '--form-max-width': px(layout.formMaxWidth),
    '--topbar-height': px(layout.topbarHeight),
    '--sidebar-width': px(layout.sidebarWidth),
    '--sidebar-rail-width': px(layout.sidebarRailWidth),
    '--help-panel-width': px(layout.helpPanelWidth),
    '--content-min-width': px(layout.contentMinWidth),
    '--card-padding': px(layout.cardPadding),
    '--menu-width': px(layout.menuWidth),
    '--assist-width': px(layout.assistWidth),
    '--bar-height': px(layout.barHeight),
    '--rail-width': px(layout.railWidth),
    '--icon-size': px(layout.iconSize),
    '--icon-rtl-scale': iconDirection.rtlMirrorScale,
    '--table-col-min-action': px(table.columnMinWidth.action),
    '--table-col-min-number': px(table.columnMinWidth.number),
    '--table-col-min-date': px(table.columnMinWidth.date),
    '--table-col-min-text': px(table.columnMinWidth.text),
    '--table-col-min-title': px(table.columnMinWidth.title),
    ...paletteVars('light', brand),
    ...shadowVars('light'),
  };
}

/** Variables that change only in the dark theme. */
export function darkVariables(options: DesignCssOptions = {}): Record<string, string> {
  const brand = brandTokensFor(options.primaryColor);
  const { primary } = brand;
  return {
    '--primary-text': primary.dark.text,
    '--primary-text-hover': primary.dark.textHover,
    '--danger-text': danger.dark.solidText,
    '--danger-bg': danger.dark.background,
    '--danger-bg-hover': danger.dark.backgroundHover,
    '--danger-bg-active': danger.dark.backgroundActive,
    '--primary-bg': primary.dark.background,
    '--primary-bg-hover': primary.dark.backgroundHover,
    '--primary-bg-active': primary.dark.backgroundActive,
    '--bg-layout': darkPalette.layout,
    '--bg-panel': darkPalette.panel,
    '--bg-elevated': darkPalette.elevated,
    '--bg-input': darkPalette.input,
    '--bg-button': darkPalette.button,
    '--focus-dim-color': focusDim.dark.color,
    '--focus-dim-transparent': focusDim.dark.transparent,
    ...paletteVars('dark', brand),
    ...shadowVars('dark'),
  };
}

/** Line box and height fixes from the source (same as derived.css). */
function controlFixCss(): string {
  const { button, input } = sizes;
  return [
    '/* Input line box = fontSize + 8. Height is fixed to the system size. */',
    `.ant-input, .ant-input-affix-wrapper, .ant-input-affix-wrapper > input.ant-input { line-height: ${px(input.md.lineBox)}; }`,
    `.ant-input-sm, .ant-input-affix-wrapper.ant-input-affix-wrapper-sm, .ant-input-affix-wrapper-sm > input.ant-input { line-height: ${px(input.sm.lineBox)}; }`,
    `.ant-input-lg, .ant-input-affix-wrapper.ant-input-affix-wrapper-lg, .ant-input-affix-wrapper-lg > input.ant-input { line-height: ${px(input.lg.lineBox)}; }`,
    `.ant-input-affix-wrapper { height: ${px(input.md.height)}; }`,
    `.ant-input-affix-wrapper.ant-input-affix-wrapper-sm { height: ${px(input.sm.height)}; }`,
    `.ant-input-affix-wrapper.ant-input-affix-wrapper-lg { height: ${px(input.lg.height)}; }`,
    `.ant-select-sm .ant-select-selection-item, .ant-select-sm .ant-select-selection-placeholder { font-size: ${px(input.sm.fontSize)}; }`,
    `.ant-btn { font-size: ${px(button.md.fontSize)}; line-height: ${px(button.md.lineBox)}; }`,
    `.ant-btn.ant-btn-sm { font-size: ${px(button.sm.fontSize)}; line-height: ${px(button.sm.lineBox)}; }`,
    `.ant-btn.ant-btn-lg { font-size: ${px(button.lg.fontSize)}; line-height: ${px(button.lg.lineBox)}; }`,
    '.ant-btn:not(:disabled):active, .ant-btn.ant-dropdown-open { box-shadow: none; }',
    '/* A text button wraps a long translation between words instead of cutting it (CW-P22). */',
    '/* A single word wider than the button breaks only as the last resort (`break-word`, not `anywhere`). */',
    '.ant-btn:not(.ant-btn-icon-only) { white-space: normal; overflow-wrap: break-word; text-align: center; height: auto; }',
    '/* The label is a flex item. Without `min-width: 0` a long word keeps it wider than the button. */',
    '/* Only the plain label span: a badge or an icon inside the button keeps its own width. */',
    '.ant-btn:not(.ant-btn-icon-only) > span:not([class]) { min-width: 0; }',
    '/* The system height stays the minimum, so a one-line button keeps its size. */',
    '/* One class of weight only: a screen rule for touch height (for example the record form) still wins. */',
    `:where(.ant-btn):not(.ant-btn-icon-only) { min-height: ${px(button.md.height)}; }`,
    `:where(.ant-btn-sm):not(.ant-btn-icon-only) { min-height: ${px(button.sm.height)}; }`,
    `:where(.ant-btn-lg):not(.ant-btn-icon-only) { min-height: ${px(button.lg.height)}; }`,
    '/* An open Select without search does not fade the selected text. There is no typing, so the value stays readable (AA). */',
    '.ant-select-single:not(.ant-select-show-search).ant-select-open .ant-select-selection-item { color: inherit; }',
    '/* Muted text (Typography type="secondary") gives 4.5:1 outside the theme wrapper too (AJA-1007). */',
    ':root .ant-typography.ant-typography-secondary { color: var(--color-text-secondary); }',
    '/* A selected outlined radio button takes its text colour from the colorPrimary token. The text is the accent colour (AJA-1007). */',
    '/* In a solid group the background is the primary colour. Its text keeps the antd rule. */',
    ':not(.ant-radio-group-solid) > .ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled) { color: var(--color-ink); }',
    '/* Hovered and pressed radio button text takes colorPrimary and colorPrimaryHover (2.5:1). The text is the link colour (AJA-1023). */',
    ':not(.ant-radio-group-solid) > .ant-radio-button-wrapper:not(.ant-radio-button-wrapper-disabled):hover { color: var(--color-link-hover); }',
    ':not(.ant-radio-group-solid) > .ant-radio-button-wrapper:not(.ant-radio-button-wrapper-disabled):active { color: var(--color-link-active); }',
    '.ant-btn, .ant-input, .ant-select-selection-item { font-weight: var(--font-weight-md); }',
    '.ant-btn-sm, .ant-input-sm, .ant-input-affix-wrapper-sm .ant-input, .ant-select-sm .ant-select-selection-item { font-weight: var(--font-weight-sm); }',
    '.ant-btn-lg, .ant-input-lg, .ant-input-affix-wrapper-lg .ant-input, .ant-select-lg .ant-select-selection-item { font-weight: var(--font-weight-lg); }',
  ].join('\n');
}

/**
 * Primary button text and dark theme background (source: primary.light / primary.dark; the dark
 * background is a solid colour). The dangerous primary button (`danger`) also has the
 * `ant-btn-primary` class; the rules leave it out. The solid danger button takes its background from
 * the `--danger-bg*` variables and its text from `--danger-text`. In this project antd's
 * `colorError*` tokens are text colours (tokens.ts: danger); the solid background is kept apart from
 * those tokens so that outlined, text and link variants give 4.5:1 text.
 */
function primaryButtonCss(): string {
  const primary = '.ant-btn-primary:not(.ant-btn-dangerous):not(:disabled):not(.ant-btn-disabled)';
  const dangerSolid = '.ant-btn-dangerous.ant-btn-variant-solid:not(:disabled):not(.ant-btn-disabled)';
  return [
    `${primary} { color: var(--primary-text); }`,
    `${primary}:hover { color: var(--primary-text-hover); }`,
    `[data-theme="dark"] ${primary} { background: var(--primary-bg); color: var(--primary-text); }`,
    `[data-theme="dark"] ${primary}:hover { background: var(--primary-bg-hover); color: var(--primary-text-hover); }`,
    '/* Pressed: the Space key gives no hover. The text still stays at 100% (AA). */',
    `[data-theme="dark"] ${primary}:active { background: var(--primary-bg-active); color: var(--primary-text-hover); }`,
    '/* Solid danger button: the background comes from its own steps. antd sets the solid button hover text to primaryColor. Here it stays white. */',
    `${dangerSolid} { background: var(--danger-bg); color: var(--danger-text); }`,
    `${dangerSolid}:hover { background: var(--danger-bg-hover); color: var(--danger-text); }`,
    `${dangerSolid}:active { background: var(--danger-bg-active); color: var(--danger-text); }`,
  ].join('\n');
}

/**
 * Focus indicator. A surrounding ring is forbidden. The indicator is a single line on the bottom edge.
 * Visible focus mode is turned on only by the keyboard: `html[data-focus-mode="keyboard"]`.
 */
/**
 * Text link selector. Links styled as buttons, menus and tabs are excluded (derived decision 3).
 * Features with their own menu component give the link the `data-nav-link` attribute (e.g. the shell menu).
 */
const TEXT_LINK = 'a:not(.ant-btn):not(.ant-menu-item):not(.ant-tabs-tab):not([data-nav-link])';

function focusCss(): string {
  const on = 'html[data-focus-mode="keyboard"]';
  const bar = 'inset 0 calc(var(--focus-indicator-size) * -1) 0 0 var(--focus-indicator-color)';
  return [
    '/* A surrounding focus ring is not allowed. Browser and antd outlines are off. The indicator is below. */',
    ':focus { outline: none; }',
    ':focus-visible { outline: none; }',
    '/* The antd button rule leaves 0 px solid. The style is turned off too (computed outline-style: none). */',
    '.ant-btn.ant-btn:not(:disabled):focus-visible, .ant-btn.ant-btn:focus-visible { outline: none; }',
    '/* Radio button: the input is invisible. antd draws focus as an outline on the visible label. It is turned off. */',
    '.ant-radio-button-wrapper.ant-radio-button-wrapper:has(:focus-visible) { outline: none; }',
    `${on} :focus-visible { box-shadow: ${bar}; }`,
    '/* Focused text link: the selector is more specific than the text link rule. Weight and colour are not overridden. A menu link (data-nav-link) carries its own single indicator. */',
    `${on} ${TEXT_LINK}:focus-visible { box-shadow: none; text-decoration: underline; text-decoration-thickness: var(--focus-indicator-size); text-underline-offset: 0.2em; text-decoration-color: var(--focus-indicator-color); }`,
    `${on} [data-nav-link]:focus-visible { box-shadow: none; }`,
    `${on} .ant-btn:focus-visible { box-shadow: var(--shadow-button), ${bar}; }`,
    `${on} .ant-input:focus-visible, ${on} .ant-input-affix-wrapper:focus-within { box-shadow: var(--shadow-input), ${bar}; }`,
    `${on} .ant-input-affix-wrapper > .ant-input:focus-visible { box-shadow: none; }`,
    `${on} .ant-select.ant-select.ant-select-focused:not(.ant-select-disabled):not(.ant-select-customize-input) .ant-select-selector, ${on} .ant-select.ant-select.ant-select:focus-within:not(.ant-select-disabled):not(.ant-select-customize-input) .ant-select-selector { box-shadow: var(--shadow-input), ${bar}; }`,
    `${on} .ant-select .ant-select-selection-search-input:focus-visible { box-shadow: none; }`,
    `${on} .ant-checkbox-input:focus-visible, ${on} .ant-radio-input:focus-visible, ${on} .ant-radio-button-input:focus-visible { box-shadow: none; }`,
    `${on} .ant-checkbox-wrapper:focus-within, ${on} .ant-radio-wrapper:focus-within, ${on} .ant-radio-button-wrapper.ant-radio-button-wrapper:has(:focus-visible), ${on} .ant-switch:focus-visible, ${on} .ant-segmented-item:focus-within { box-shadow: ${bar}; }`,
    '/* High contrast: no shadow is drawn, only a 2 px CanvasText outline. The selectors are more specific than the antd rules. */',
    '@media (forced-colors: active) {',
    `  ${on} :focus-visible, ${on} .ant-btn:not(:disabled):focus-visible, ${on} .ant-btn.ant-btn:focus-visible { outline: 2px solid CanvasText; outline-offset: 0; box-shadow: none; }`,
    `  ${on} .ant-input-affix-wrapper.ant-input-affix-wrapper:focus-within, ${on} .ant-select.ant-select.ant-select-focused:not(.ant-select-disabled):not(.ant-select-customize-input) .ant-select-selector, ${on} .ant-select.ant-select.ant-select:focus-within:not(.ant-select-disabled):not(.ant-select-customize-input) .ant-select-selector, ${on} .ant-checkbox-wrapper:focus-within, ${on} .ant-radio-wrapper:focus-within, ${on} .ant-radio-button-wrapper.ant-radio-button-wrapper:has(:focus-visible), ${on} .ant-segmented-item:focus-within { outline: 2px solid CanvasText; outline-offset: 0; }`,
    `  ${on} .ant-input-affix-wrapper.ant-input-affix-wrapper > .ant-input.ant-input:focus-visible, ${on} .ant-input-affix-wrapper.ant-input-affix-wrapper > .ant-input.ant-input:focus, ${on} .ant-select .ant-select-selection-search-input:focus-visible, ${on} .ant-select .ant-select-selection-search-input:focus, ${on} .ant-checkbox-input:focus-visible, ${on} .ant-radio-input:focus-visible, ${on} .ant-radio-button-input:focus-visible, ${on} .ant-segmented-item-input:focus-visible { outline: none; }`,
    '}',
  ].join('\n');
}

/** The antd popup gets a 9 px corner. The control itself stays at 5 px (radius.md 5.3). */
function popupRadiusCss(): string {
  return `${Object.values(popupRadiusSelectors).join(', ')} { border-radius: var(--r-menu); }`;
}

/**
 * At every size, Segmented gets a 7 px corner on the container and 5 px on the items.
 * A separate rule fixes the item and indicator at large size, and the container at small size.
 */
function segmentedRadiusCss(): string {
  return [
    `${segmentedLargeInnerSelectors.join(', ')} { border-radius: var(--r-control); }`,
    `${segmentedSmallBoxSelector} { border-radius: var(--r-ring); }`,
  ].join('\n');
}

/** Items that mark their chosen state with a ground colour: the base item and its chosen state. */
const chosenItems: readonly (readonly [item: string, state: string])[] = [
  ['.ant-segmented-item', ':has(:checked)'],
  ['.ant-radio-button-wrapper', ':has(:checked)'],
  ['.shell-assist-mode', ':has(:checked)'],
  ['.collection-saved-option', ':has(:checked)'],
  ['.collection-button', '[aria-pressed="true"]'],
  ['.shell-item', ':is([aria-current="page"], [data-active="true"])'],
  ['.shell-bar-item', '[aria-current="page"]'],
  ['.ant-dropdown-menu-item', '.ant-dropdown-menu-item-selected'],
  ['.ant-select-item-option', '.ant-select-item-option-selected'],
  ['.ant-conversations-item', '.ant-conversations-item-active'],
];

/**
 * High contrast mode drops the ground and the shadow that mark a chosen item. So every item of the list
 * above gets a filled system ground and a short bar, a mark that does not depend on colour. Both are
 * backgrounds: nothing moves. On focus a strip of the page ground parts the fill from the outline.
 * The state comes from the control itself (checked, pressed, current). The antd selected class is
 * missing while the Segmented thumb slides. Colours do not fade, so the text stays readable.
 */
function chosenContrastCss(): string {
  // The repeated `:root` beats the antd and feature rules with one shared weight.
  const root = ':root:root:root:root';
  const items = `${root} :is(${chosenItems.map(([item]) => item).join(', ')})`;
  const chosen = `${root} :is(${chosenItems.map((parts) => parts.join('')).join(', ')})`;
  const disabled = ':is(.ant-segmented-item-disabled, .ant-radio-button-wrapper-disabled, .ant-dropdown-menu-item-disabled, .ant-select-item-option-disabled)';
  const focused = `${root}[data-focus-mode="keyboard"]`;
  const size = 'var(--focus-indicator-size)';
  // A chat row takes no focus. The button inside it does.
  const notRow = ':where(:not(.ant-conversations-item))';
  const look = (ground: string, ink: string) =>
    `background: linear-gradient(${ink}, ${ink}) 50% calc(100% - ${size}) / 50% calc(${size} * 1.5) no-repeat ${ground}; color: ${ink};`;
  return [
    '@media (forced-colors: active) {',
    `  ${items} { transition: none; }`,
    `  ${items}${disabled} { color: GrayText; }`,
    `  ${chosen} { forced-color-adjust: none; border-color: CanvasText; box-shadow: none; ${look('Highlight', 'HighlightText')} }`,
    `  ${chosen}${disabled} { ${look('GrayText', 'Canvas')} }`,
    `  ${chosen} * { background-color: transparent; color: inherit; }`,
    '  /* Only these two draw a line with `::before`. In a Segmented it is the clear touch layer over the text. */',
    `  ${root} :is(.shell-item, .ant-radio-button-wrapper)::before { background-color: CanvasText; }`,
    `  ${chosen.replace(root, focused)}:focus-within${notRow} { outline: 2px solid CanvasText; outline-offset: 0; box-shadow: inset 0 0 0 ${size} Canvas; }`,
    '  /* The screen edge cuts off an outline outside the bottom bar. So the line, the strip and the bar go inside. */',
    `  ${focused} .shell-bar-item[aria-current="page"]:focus-within { outline-offset: calc(${size} * -1); background-position-y: calc(100% - ${size} * 2.5); box-shadow: inset 0 0 0 calc(${size} * 2) Canvas; }`,
    `  ${focused} .ant-conversations-item-active :is(.ant-btn, button):focus-visible { outline-color: HighlightText; box-shadow: none; }`,
    '  /* The focus stays in the Select field. The row that Enter picks gets an underline, and with the keyboard a line, too. */',
    `  ${root} .ant-select-item-option-active { text-decoration: underline; }`,
    `  ${focused} :is(.ant-select-item-option-active, .ant-dropdown-menu-item:focus) { outline: 2px solid CanvasText; outline-offset: calc(${size} * -1); }`,
    `  ${focused} :is(.ant-select-item-option-active.ant-select-item-option-selected, .ant-dropdown-menu-item.ant-dropdown-menu-item-selected:focus) { outline-offset: calc(${size} * -1); background-position-y: calc(100% - ${size} * 2); box-shadow: inset 0 0 0 calc(${size} * 2) Canvas; }`,
    '  /* The Switch loses its track and its handle. The place of the handle shows the state. */',
    `  ${root} .ant-switch { forced-color-adjust: none; background: Canvas; color: CanvasText; box-shadow: inset 0 0 0 1px CanvasText; }`,
    `  ${root} .ant-switch .ant-switch-inner > span.ant-switch-inner-unchecked { color: CanvasText; }`,
    `  ${root} .ant-switch .ant-switch-handle::before { background-color: CanvasText; box-shadow: none; }`,
    `  ${root} .ant-switch.ant-switch-checked { background: Highlight; }`,
    `  ${root} .ant-switch.ant-switch-checked .ant-switch-inner > span.ant-switch-inner-checked { color: HighlightText; }`,
    `  ${root} .ant-switch.ant-switch-checked .ant-switch-handle::before { background-color: HighlightText; }`,
    `  ${root} .ant-switch.ant-switch-disabled { opacity: 1; background: Canvas; box-shadow: inset 0 0 0 1px GrayText; }`,
    `  ${root} .ant-switch.ant-switch-disabled.ant-switch-disabled .ant-switch-inner > span { color: GrayText; }`,
    `  ${root} .ant-switch.ant-switch-disabled .ant-switch-handle::before { background-color: GrayText; }`,
    '  /* An empty star keeps only its outline. */',
    `  ${root} .ant-rate-star svg { overflow: visible; fill: Canvas; stroke: CanvasText; stroke-width: 64; }`,
    `  ${root} :is(.ant-rate-star-full .ant-rate-star-second, .ant-rate-star-half .ant-rate-star-first) svg { fill: CanvasText; }`,
    `  ${root} .ant-checkbox-indeterminate .ant-checkbox-inner::after { background-color: CanvasText; }`,
    `  ${root} .ant-checkbox-indeterminate.ant-checkbox-disabled .ant-checkbox-inner::after { background-color: GrayText; }`,
    '  /* These two draw their mark as a ground too. A system colour keeps it. The open tab is marked by thickness. */',
    `  ${root} .ant-radio-inner::after { background-color: CanvasText; }`,
    `  ${root} .ant-radio-disabled .ant-radio-inner::after { background-color: GrayText; }`,
    `  ${root} .ant-tabs-top > .ant-tabs-nav .ant-tabs-ink-bar { height: calc(${size} * 2); background: CanvasText; }`,
    '  /* antd turns the tab outline off, and the tab row cuts off what lies outside. So the line goes inside. */',
    `  ${focused} .ant-tabs-tab .ant-tabs-tab-btn:focus-visible { outline: 2px solid CanvasText; outline-offset: calc(${size} * -1); }`,
    '}',
  ].join('\n');
}

/**
 * Dropdown opening motion (source: dropdown.animation). The Controls task uses this name.
 * The curve is the default curve; the duration is the short dropdown duration (AJA-997). There is no tilt.
 */
function dropdownMotionCss(): string {
  const frames = Object.entries(dropdownAnimation.keyframes).map(([at, rule]) => `  ${at} { ${rule}; }`);
  return [`@keyframes atonota-dropdown-in {`, ...frames, `}`].join('\n');
}

/** On touch screens the touch area token grows. The visible control size does not change. */
function hitTargetCss(): string {
  return `@media (any-pointer: coarse) { :root { --hit-target: ${px(hitTarget.coarse)}; } }`;
}

function reducedMotionCss(): string {
  return [
    '/* Reduced motion: transitions and animations stop fully. The duration is 0 s. Even a short',
    '   0.01 ms transition makes the dropdown position measurement (getBoundingClientRect) catch a midway value. */',
    '@media (prefers-reduced-motion: reduce) {',
    '  *, *::before, *::after {',
    '    animation-duration: 0s !important;',
    '    animation-delay: 0s !important;',
    '    animation-iteration-count: 1 !important;',
    '    transition-duration: 0s !important;',
    '    transition-delay: 0s !important;',
    '    scroll-behavior: auto !important;',
    '  }',
    '}',
  ].join('\n');
}

function baseCss(): string {
  return [
    'html { font-family: var(--font-ui); font-size: 100%; -webkit-text-size-adjust: 100%; }',
    'body { margin: 0; font-family: var(--font-ui); font-size: var(--font-body); line-height: calc(var(--font-body) + 8px); min-width: 320px; }',
    '/* Tables scroll inside their own container. The header and first column do not break mid-word. */',
    '[data-scroll-x] { overflow-x: auto; overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch; }',
    '.ant-table-thead > tr > th, .ant-table-tbody > tr > td:first-child { word-break: normal; overflow-wrap: normal; white-space: nowrap; }',
    'code, kbd, pre, samp { font-family: var(--font-code); }',
    '*, *::before, *::after { box-sizing: border-box; }',
    'img, svg, video { max-width: 100%; height: auto; }',
    '/* The half star shows one half of a full-size star. The rule above would shrink it into that half. */',
    '.ant-rate-star-first svg { max-width: none; }',
    '/* Directional icons mirror horizontally in right-to-left layouts via the central token. */',
    `${RTL_ICON_SELECTOR} { scale: var(--icon-rtl-scale); }`,
    '/* Text links are underlined, so colour is not the only cue (WCAG 1.4.1). */',
    '/* Specificity (0,3,1) beats the antd `a { text-decoration: none }` rule. If `:where()` resets it, antd wins. */',
    `${TEXT_LINK} { text-decoration: underline; text-underline-offset: 0.15em; }`,
  ].join('\n');
}

export const DESIGN_STYLE_ID = 'atonota-design';

/** All design CSS: variables, base rules, focus, touch area, motion. */
export function buildDesignCss(options: DesignCssOptions = {}): string {
  return [
    block(':root', rootVariables(options)),
    block('[data-theme="dark"]', darkVariables(options)),
    baseCss(),
    controlFixCss(),
    primaryButtonCss(),
    focusCss(),
    hitArea.css,
    hitTargetCss(),
    popupRadiusCss(),
    segmentedRadiusCss(),
    chosenContrastCss(),
    dropdownMotionCss(),
    reducedMotionCss(),
    densityCss(),
  ].join('\n\n');
}

/** Adds the CSS to the document once. A repeat call updates the same element. */
export function ensureDesignStyles(
  doc: Document = document,
  options: DesignCssOptions = {},
): HTMLStyleElement {
  let el = doc.getElementById(DESIGN_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = doc.createElement('style');
    el.id = DESIGN_STYLE_ID;
    // If the server gave a CSP nonce, the style element carries it too (src/app/csp-nonce.ts).
    const nonce = readCspNonce(doc);
    if (nonce) el.nonce = nonce;
    doc.head.appendChild(el);
  }
  const css = buildDesignCss(options);
  if (el.textContent !== css) {
    el.textContent = css;
  }
  return el;
}
