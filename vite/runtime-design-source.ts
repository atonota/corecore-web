import source from '../design/source/control-size-config.json' with { type: 'json' };

const { defaultColor, defaultHoverColor } = source.derived.antdTheme.components.Button;
// Decision texts (decision) do not go into the runtime data.
const { decision: _lightPaletteDecision, ...lightPalette } = source.lightPalette;
const { decision: _layoutDecision, ...layoutTokens } = source.layoutTokens;

/**
 * Brand colours are not part of the bundle (AJA-4625). They come from the brand tokens.json at
 * start-up; `src/design/source.ts` adds them. The source rules (opacities) stay here.
 */
const primaryRules = {
  light: source.primary.light,
  dark: {
    opacity: source.primary.dark.opacity,
    hoverOpacity: source.primary.dark.hoverOpacity,
    background: source.primary.dark.background,
    hoverBackground: source.primary.dark.hoverBackground,
    activeBackground: source.primary.dark.activeBackground,
  },
};

/** Drops the snapshot antd colour tokens of a choice control. The live theme sets them from the brand. */
function withoutBrandColours<T extends { antdTheme: { token: Record<string, unknown> } }>(
  item: T,
): T {
  const {
    colorPrimary: _colorPrimary,
    colorPrimaryHover: _colorPrimaryHover,
    colorPrimaryActive: _colorPrimaryActive,
    ...token
  } = item.antdTheme.token;
  return { ...item, antdTheme: { ...item.antdTheme, token } };
}

/** Rule texts name the primary colour by role, not by value. */
const genuiRules = source.aiStudio.genui.rules.map((item) => ({
  ...item,
  rule: item.rule.replace(/#[0-9a-f]{6}/gi, 'primary'),
}));

/** The mascot body takes the primary colour at start-up. */
const { body: _mascotBody, ...mascotColors } = source.mascot.colors;

// Keep documentation, examples, and test fixtures out of the runtime design data.
export const runtimeDesignSource = {
  typography: {
    min: source.typography.min,
    default: source.typography.default,
    headings: source.typography.headings,
    lineHeightRule: source.typography.lineHeightRule,
  },
  primary: primaryRules,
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
    checkbox: withoutBrandColours(source.choice.checkbox),
    radio: withoutBrandColours(source.choice.radio),
    switch: withoutBrandColours(source.choice.switch),
    tabs: withoutBrandColours(source.choice.tabs),
    tag: withoutBrandColours(source.choice.tag),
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
    colors: mascotColors,
    motion: source.mascot.motion,
  },
  aiStudio: { layout: source.aiStudio.layout, genui: { rules: genuiRules } },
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
