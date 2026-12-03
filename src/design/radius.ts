/**
 * Corner steps (Karar 45, `docs/standards/radius.md` in the `metafrappe/backend` repo).
 *
 * A corner value comes only from the step list. Capsule elements are outside the list.
 * A capsule element takes half of its short side. Example: round button, avatar and pill.
 */
import type { ThemeConfig } from 'antd';

import { designSource } from './source';

export const radiusLadder: readonly number[] = designSource.radius.ladder;

export function isLadderRadius(px: number): boolean {
  return radiusLadder.includes(px);
}

/**
 * Splits on top-level whitespace. Whitespace inside parentheses does not split.
 * Space, tab and line break are separators. Example: `5px` and `9px` on the next line.
 */
function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if ((/\s/.test(ch) || ch === '/') && depth === 0) {
      if (current) parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * Capsule form: `50%` or half of a height token, for example `calc(var(--tag-h) / 2)`.
 * A height token name contains an `h` or `height` part. Example: `--btn-h-sm`.
 * Half of a fixed number is not a capsule. For example `calc(20px / 2)` is rejected.
 */
function isCapsule(part: string): boolean {
  return part === '50%' || /^calc\(var\(--(?:\w+-)*(?:h|height)(?:-\w+)*\)\s*\/\s*2\)$/.test(part);
}

const STEP_NAMES = 'none|micro|control|ring|menu|surface|surface-lg|panel|shell-sm|shell';
/** Corner token: a variable with `radius` in its name, or a step variable (like `--r-menu`). */
const RADIUS_VAR = new RegExp(`^var\\(--(?:[\\w-]*radius[\\w-]*|r-(?:${STEP_NAMES}))\\)$`);

/**
 * Returns the disallowed parts of a CSS `border-radius` value.
 * An empty array means the value follows the guideline.
 * A corner token is accepted. A separate test checks the token's value.
 */
export function radiusViolations(value: string): string[] {
  const clean = value.replace(/!important/gi, '').trim();
  return splitTopLevel(clean).filter((part) => {
    if (part === '0' || isCapsule(part)) return false;
    if (RADIUS_VAR.test(part)) return false;
    const px = /^(\d+(?:\.\d+)?)px$/.exec(part);
    return !(px && isLadderRadius(Number(px[1])));
  });
}

/**
 * Returns the disallowed corner declarations in a stylesheet.
 * Two forms are scanned: the `border-radius` family and corner variable definitions.
 * A corner variable has `radius` in its name or starts with `--r-`. Example: `--foo-radius: 10px`.
 * CSS property names are case-insensitive. Example: `BORDER-RADIUS: 10px` is scanned too.
 */
export function cssRadiusViolations(css: string): string[] {
  // Parentheses in conditions like `@supports (border-radius: 5px)` are not declarations.
  // A condition ends with `{` or `;`.
  const clean = stripCssCommentsAndStrings(css).replace(/@[\w-]+[^{};]*/g, ' ');
  const declaration = /(--[\w-]+|\bborder(?:-[a-z]+)*-radius)\s*:\s*([^;{}]+)/gi;
  return [...clean.matchAll(declaration)].flatMap((m) => {
    const name = m[1] ?? '';
    const value = (m[2] ?? '').trim();
    if (name.startsWith('--') && !/radius/.test(name) && !name.startsWith('--r-')) return [];
    return radiusViolations(value).length > 0 ? [`${name}: ${value}`] : [];
  });
}

/**
 * Replaces comments in CSS source with a space and empties the inside of strings.
 * A `/*` inside quotes does not open a comment. Example: `content: "/*"`.
 * String contents are not declarations. Example: `content: "border-radius: 10px"`.
 * The quotes stay in place, so declaration boundaries are kept.
 */
function stripCssCommentsAndStrings(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const ch = css[i] ?? '';
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
      // A space replaces the comment, so `5px/**/9px` becomes two separate values.
      out += ' ';
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1;
      out += ch + ch;
      i = css[j] === '\n' ? j : j + 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

const [none, micro, control, ring, menu, surface, surfaceLg, panel, shellSm, shell] =
  radiusLadder as [number, number, number, number, number, number, number, number, number, number];

/** Step names (radius.md section 2). The values come from the source list. */
export const radiusStep = {
  none,
  micro,
  control,
  ring,
  menu,
  surface,
  surfaceLg,
  panel,
  shellSm,
  shell,
} as const;

/** Step CSS variables (radius.md 7.1). Stylesheets take corners by these names. */
export const radiusCssVariables = {
  '--r-none': `${none}px`,
  '--r-micro': `${micro}px`,
  '--r-control': `${control}px`,
  '--r-ring': `${ring}px`,
  '--r-menu': `${menu}px`,
  '--r-surface': `${surface}px`,
  '--r-surface-lg': `${surfaceLg}px`,
  '--r-panel': `${panel}px`,
  '--r-shell-sm': `${shellSm}px`,
  '--r-shell': `${shell}px`,
} as const;

/**
 * Global antd corner tokens (radius.md 7.3).
 * `borderRadiusLG` draws the dropdown menu: 5 + 4 px padding = 9.
 */
export const radiusGlobalTokens = {
  borderRadiusXS: micro,
  borderRadiusSM: control,
  borderRadius: control,
  borderRadiusLG: menu,
  borderRadiusOuter: control,
} as const;

/**
 * The control corner stays 5 px at every size (Kural 1).
 * With `size="large"`, antd reads the `borderRadiusLG` token in these components.
 */
const anchorAllSizes = {
  borderRadius: control,
  borderRadiusSM: control,
  borderRadiusLG: control,
} as const;

/** Component-level corner tokens (radius.md 7.3). The card corner is the source card value. */
export function radiusComponentTokens(cardRadius: number) {
  return {
    Button: anchorAllSizes,
    Input: anchorAllSizes,
    InputNumber: anchorAllSizes,
    Select: anchorAllSizes,
    DatePicker: anchorAllSizes,
    Cascader: anchorAllSizes,
    Mentions: anchorAllSizes,
    Radio: anchorAllSizes,
    Pagination: anchorAllSizes,
    ColorPicker: anchorAllSizes,
    // A Space.Compact addon behaves like a single control (Kural 10).
    Space: anchorAllSizes,
    // The container is 7 px: 5 px item + 2 px padding. This is the same at all three sizes.
    // The small item reads `borderRadiusXS`, so that token is 5 px here.
    // For the large item see `segmentedLargeInnerSelectors`.
    // For the small container see the `segmentedSmallBoxSelector` rule.
    Segmented: { borderRadius: ring, borderRadiusXS: control, borderRadiusSM: control, borderRadiusLG: ring },
    Popover: { borderRadiusLG: surfaceLg },
    Card: { borderRadiusLG: cardRadius },
    Modal: { borderRadiusLG: panel },
    Notification: { borderRadiusLG: surfaceLg },
    Message: { borderRadiusLG: surfaceLg },
  } as const;
}

/**
 * Selectors for antd popups.
 * antd reads the component's `borderRadiusLG` token for the popup too.
 * When the control is fixed at 5 px, the popup becomes 5 px as well.
 * So the popup corner is set separately: 9 px (radius.md 5.3, 5 + 4 px padding).
 * The project's own attached popup (`.atonota-control-popup`) is left out.
 * That popup has no padding and gets a 5 px corner by the source decision.
 */
export const popupRadiusSelectors = {
  Select: '.ant-select-dropdown:not(.atonota-control-popup)',
  Cascader: '.ant-cascader-dropdown:not(.atonota-control-popup)',
  Mentions: '.ant-mentions-dropdown.ant-mentions-dropdown',
  DatePicker: '.ant-picker-dropdown.ant-picker-dropdown .ant-picker-panel-container',
} as const;

/**
 * The item and sliding indicator of the large Segmented control.
 * antd 6.7.2 (as 5.29.3) draws the default container with `borderRadius`, the large one with `borderRadiusLG`.
 * antd still draws the large item and indicator with `borderRadius`. That token is 7 px for the container.
 * One token cannot hold two values. So the large item takes its corner from a separate rule: 5 px.
 * The antd rule has three classes. This selector beats it with four.
 * The round form (`shape="round"`) stays a capsule.
 */
export const segmentedLargeInnerSelectors = ['item', 'thumb'].map(
  (part) => `.ant-segmented.ant-segmented-lg:not(.ant-segmented-shape-round) .ant-segmented-${part}`,
);

/**
 * The container of the small Segmented control.
 * antd 6.7.2 (as 5.29.3) draws the small container with `borderRadiusSM`.
 * The medium item reads the same token: 5 px.
 * One token cannot hold two values. So the small container takes its corner from a separate rule: 7 px.
 * The antd rule has two classes. This selector beats it with three.
 * The round form (`shape="round"`) stays a capsule.
 */
export const segmentedSmallBoxSelector = '.ant-segmented.ant-segmented-sm:not(.ant-segmented-shape-round)';

type Components = NonNullable<ThemeConfig['components']>;

/** Adds corner tokens to the component tokens. Other tokens are kept. */
export function withRadius(components: Components, cardRadius: number): Components {
  const out: Record<string, object> = { ...components };
  for (const [name, tokens] of Object.entries(radiusComponentTokens(cardRadius))) {
    out[name] = { ...(out[name] ?? {}), ...tokens };
  }
  return out as Components;
}
