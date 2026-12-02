import source from '../design/source/control-size-config.json' with { type: 'json' };

const { defaultColor, defaultHoverColor } = source.derived.antdTheme.components.Button;
// Decision texts (decision) do not go into the runtime data.
const { decision: _lightPaletteDecision, ...lightPalette } = source.lightPalette;
const { decision: _layoutDecision, ...layoutTokens } = source.layoutTokens;

// Keep documentation, examples, and test fixtures out of the runtime design data.
export const runtimeDesignSource = {
  typography: {
    min: source.typography.min,
    default: source.typography.default,
    headings: source.typography.headings,
    lineHeightRule: source.typography.lineHeightRule,
  },
  primary: source.primary,
  lightPalette,
  textPalette: { light: source.textPalette.light, dark: source.textPalette.dark },
  layoutTokens,
  radius: { default: source.radius.default, ladder: source.radius.ladder },
  sizes: { sm: source.sizes.sm, md: source.sizes.md, lg: source.sizes.lg },
  fontWeight: {
    sm: source.fontWeight.sm,
    md: source.fontWeight.md,
    lg: source.fontWeight.lg,
    lgFallback: source.fontWeight.lgFallback,
  },
  darkPalette: source.darkPalette,
  cards: { radius: source.cards.radius, padding: source.cards.padding },
  hitArea: {
    expand: source.hitArea.expand,
    minTarget: source.hitArea.minTarget,
    css: source.hitArea.css,
    rules: source.hitArea.rules,
    target: { fine: source.hitArea.target.fine, coarse: source.hitArea.target.coarse },
  },
  focusDim: source.focusDim,
  choice: {
    checkbox: source.choice.checkbox,
    radio: source.choice.radio,
    switch: source.choice.switch,
    tabs: source.choice.tabs,
    tag: source.choice.tag,
    tagHeights: source.choice.tagHeights,
  },
  header: {
    settings: source.header.settings,
    viewTypes: source.header.viewTypes,
    dataStates: source.header.dataStates,
  },
  aiMotion: { items: source.aiMotion.items },
  mascot: {
    sizes: source.mascot.sizes,
    colors: source.mascot.colors,
    motion: source.mascot.motion,
  },
  aiStudio: { layout: source.aiStudio.layout, genui: { rules: source.aiStudio.genui.rules } },
  sidebar: {
    widthExpanded: source.sidebar.widthExpanded,
    widthCollapsed: source.sidebar.widthCollapsed,
    item: source.sidebar.item,
    active: source.sidebar.active,
    footer: source.sidebar.footer,
    flyout: source.sidebar.flyout,
    railToggle: { motion: source.sidebar.railToggle.motion },
  },
  dropdown: {
    defaultStyle: source.dropdown.defaultStyle,
    animation: source.dropdown.animation,
    styles: source.dropdown.styles,
    joinedItems: { value: source.dropdown.joinedItems.value },
    attachedSelect: { value: source.dropdown.attachedSelect.value },
    attachedButton: { value: source.dropdown.attachedButton.value },
  },
  owlAssist: {
    badge: { animation: source.owlAssist.badge.animation },
    dwell: source.owlAssist.dwell,
  },
  derived: {
    antdTheme: { components: { Button: { defaultColor, defaultHoverColor } } },
    shadowCss: source.derived.shadowCss,
    shadowCssDark: source.derived.shadowCssDark,
  },
};
