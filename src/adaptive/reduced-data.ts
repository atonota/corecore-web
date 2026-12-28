/**
 * Font delivery and the reduced-data mode (CW-P25).
 *
 * `src/main.tsx` calls `applyFontPolicy` once, before the first render.
 * - Reduced data (`prefers-reduced-data: reduce` or Save-Data): only Outfit may download.
 *   The code font is never requested; code text uses the system monospace font.
 * - Normal mode: the code font's `@font-face` rules load after start. Each rule has a
 *   `unicode-range`, so the browser downloads only the parts the text on screen needs.
 * - CJK languages: the text font lists the local CJK system fonts after Outfit. No CJK web font
 *   is declared. If one is ever needed, it must come in `unicode-range` parts like the code font.
 * - Every `@font-face` uses `font-display: swap`, so opening the page never waits for a font.
 *
 * The decision is read once at start. Optional chunks ask `isReducedDataActive` before any early
 * download. This file is not exported from `./index.ts`, so the engine size gate does not grow.
 */
import { foldCode } from '@/app/locale/code';
import { cjkFontFamily, fontFamily } from '@/design/tokens';

import { browserEnv, readReducedData } from './capabilities';
import type { CapabilityEnvironment } from './types';

export type FontScript = keyof typeof cjkFontFamily;

export const CJK_FONT_STACKS: Readonly<Record<FontScript, string>> = cjkFontFamily;

export const FONT_POLICY_STYLE_ID = 'atonota-font-policy';
const REDUCED_DATA_ATTR = 'data-reduced-data';
const FONT_SCRIPT_ATTR = 'data-font-script';

/**
 * The CJK script of the first browser language, or null.
 * Only the first language counts: it is the language the user reads first.
 */
export function fontScriptFor(languages: readonly string[]): FontScript | null {
  const first = languages[0];
  if (!first) return null;
  const tag = foldCode(first);
  const [lang, ...rest] = tag.split(/[-_]/);
  if (lang === 'ja') return 'ja';
  if (lang === 'ko') return 'ko';
  if (lang !== 'zh') return null;
  if (rest.includes('hant') || rest.some((p) => p === 'tw' || p === 'hk' || p === 'mo')) {
    return rest.includes('hans') ? 'zh-hans' : 'zh-hant';
  }
  return 'zh-hans';
}

/** CSS of the policy. Attribute selectors win over the `:root` variables of the design CSS. */
export function fontPolicyCss(): string {
  const cjk = (Object.keys(CJK_FONT_STACKS) as FontScript[]).map(
    (script) => `:root[${FONT_SCRIPT_ATTR}="${script}"] { --font-ui: ${CJK_FONT_STACKS[script]}; }`,
  );
  return [`:root[${REDUCED_DATA_ATTR}] { --font-code: ${fontFamily.codeSystem}; }`, ...cjk].join(
    '\n',
  );
}

/** True after `applyFontPolicy` found the reduced-data mode on. */
export function isReducedDataActive(doc: Document | undefined = globalThis.document): boolean {
  return doc?.documentElement.hasAttribute(REDUCED_DATA_ATTR) === true;
}

export interface FontPolicyOptions {
  env?: CapabilityEnvironment;
  doc?: Document;
  /** Browser languages, most preferred first. */
  languages?: readonly string[];
  /** Loads the code font's `@font-face` rules. Not called in reduced-data mode. */
  loadCodeFont: () => unknown;
}

export interface FontPolicyResult {
  reducedData: boolean;
  script: FontScript | null;
}

export function applyFontPolicy(options: FontPolicyOptions): FontPolicyResult {
  const doc = options.doc ?? document;
  const env = options.env ?? browserEnv();
  const languages =
    options.languages ??
    (typeof navigator === 'undefined'
      ? []
      : navigator.languages?.length
        ? navigator.languages
        : [navigator.language]);
  const reducedData = readReducedData(env);
  const script = fontScriptFor(languages);
  const root = doc.documentElement;

  root.toggleAttribute(REDUCED_DATA_ATTR, reducedData);
  if (script) root.setAttribute(FONT_SCRIPT_ATTR, script);
  else root.removeAttribute(FONT_SCRIPT_ATTR);

  let style = doc.getElementById(FONT_POLICY_STYLE_ID);
  if (!style) {
    style = doc.createElement('style');
    style.id = FONT_POLICY_STYLE_ID;
    doc.head.append(style);
  }
  style.textContent = fontPolicyCss();

  if (!reducedData) {
    // A failed download leaves the system monospace font; the page keeps working.
    try {
      void Promise.resolve(options.loadCodeFont()).catch(() => undefined);
    } catch {
      // Same as a failed download.
    }
  }
  return { reducedData, script };
}
