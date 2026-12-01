#!/usr/bin/env node
/**
 * Wrap gate (AJA-1747). `overflow-wrap: anywhere` breaks a word between any two letters and lowers the
 * min-content width. A heading or a table cell must never use it: a word that fits its line would be
 * split. The value is only free on a long link (the rule's subject is an `a` element or a link role).
 *
 * - CSS, SCSS and Less files are read rule by rule. A heading or table cell rule always fails.
 * - Any other rule with `anywhere` fails unless `scripts/wrap-gate.allow.json` lists its file and
 *   selector with an owner and a reason. The `word-wrap` alias counts too.
 * - TypeScript and JavaScript inline styles (`overflowWrap: 'anywhere'`, CSS text in strings) always
 *   fail: the element they reach is not known.
 *
 * Every violation prints the file name and the line. Usage: node scripts/wrap-gate.mjs [root]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CSS_EXT = new Set(['.css', '.scss', '.less']);
const JS_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git', '.pane', '.serena']);
const MIN_REASON = 10;

const ANYWHERE_DECL = /(?<![-\w])(?:overflow-wrap|word-wrap)\s*:\s*anywhere(?![-\w])/g;
const ANYWHERE_JS = /(?<![-\w])(?:overflowWrap|wordWrap)['"]?\s*:\s*['"`]anywhere['"`]/g;

const HEADING_RE = /(?:^|[\s>+~(,])h[1-6](?![-\w])|\[role=["']?heading|ant-typography-title/;
const CELL_RE =
  /(?:^|[\s>+~(,])(?:td|th)(?![-\w])|\[role=["']?(?:cell|gridcell|columnheader|rowheader)|ant-table-cell|ant-descriptions-item-(?:label|content)/;
const LINK_SUBJECT_RE = /^(?:a(?![-\w])|\[role=(?:"link"|'link'|link)(?=[\t\n\f\r \]]))/;

/** Test and script files are not product styles. */
export function isWrapExempt(file) {
  const f = file.split(sep).join('/');
  return (
    f.startsWith('tests/') ||
    f.startsWith('scripts/') ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(f) ||
    /\/e2e\//.test(f)
  );
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

const CSS_NAME_CHARACTER = /[-\w\u0080-\uFFFF]/;
const CSS_WHITESPACE = /[\t\n\f\r ]/;
const CSS_ESCAPE = /\\(?:([a-f0-9]{1,6})(?:\r\n|[\t\n\f\r ])?|([^\n\r\f]))/iuy;

function readCssEscape(text, start) {
  CSS_ESCAPE.lastIndex = start;
  const match = CSS_ESCAPE.exec(text);
  if (!match) return null;
  const code = match[1] ? Number.parseInt(match[1], 16) : match[2].codePointAt(0);
  const value =
    code === 0 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff
      ? '\uFFFD'
      : String.fromCodePoint(code);
  return { end: CSS_ESCAPE.lastIndex, value };
}

function readCssName(text, start) {
  let value = '';
  let end = start;
  while (end < text.length) {
    if (CSS_NAME_CHARACTER.test(text[end])) {
      value += text[end++];
      continue;
    }
    const escape = readCssEscape(text, end);
    if (!escape) break;
    value += escape.value;
    end = escape.end;
  }
  return { end, value };
}

function unquotedUrlEnd(text, start) {
  let i = start;
  while (i < text.length && CSS_WHITESPACE.test(text[i])) i += 1;
  for (; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === ')') return i + 1;
    if (ch === '"' || ch === "'" || ch === '(') return start;
    if (CSS_WHITESPACE.test(ch)) {
      while (i < text.length && CSS_WHITESPACE.test(text[i])) i += 1;
      return text[i] === ')' ? i + 1 : start;
    }
    if (ch === '\\') {
      const escape = readCssEscape(text, i);
      if (!escape) return start;
      i = escape.end - 1;
    }
  }
  return start;
}

const blankCss = (text) => text.replace(/[^\n]/g, ' ');

/** Masks comments and unquoted URLs while retaining their offsets and line breaks. */
function maskCommentsAndUrls(text) {
  let out = '';
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') {
        const end = readCssEscape(text, i)?.end ?? Math.min(i + 2, text.length);
        out += text.slice(i, end);
        i = end - 1;
        continue;
      }
      if (ch === quote || ch === '\n') quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const end = close === -1 ? text.length : close + 2;
      out += blankCss(text.slice(i, end));
      i = end - 1;
      continue;
    } else if (CSS_NAME_CHARACTER.test(ch) || ch === '\\') {
      const name = readCssName(text, i);
      if (name.end > i) {
        let end = name.end;
        if (text[end] === '(' && name.value.toLowerCase() === 'url') {
          end = unquotedUrlEnd(text, end + 1);
          if (end > name.end + 1) {
            out += '_' + blankCss(text.slice(i + 1, end));
            i = end - 1;
            continue;
          }
          end = name.end;
        }
        out += text.slice(i, end);
        i = end - 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/**
 * Splits at the characters `isSeparator` accepts, but only outside brackets, parentheses and quotes.
 * So `:is(td, th) a` stays one selector and keeps `td, th` together (AJA-3630).
 */
function splitTopLevel(text, isSeparator) {
  const parts = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') {
      i = (readCssEscape(text, i)?.end ?? i + 1) - 1;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;
    else if (depth === 0 && isSeparator(ch)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

const commaParts = (selector) =>
  splitTopLevel(selector, (ch) => ch === ',')
    .map(normalise)
    .filter(Boolean);

function mapSelectorEscapes(selector, mapEscape, mapCharacter = (ch) => ch) {
  let result = '';
  for (let i = 0; i < selector.length; i += 1) {
    const escape = readCssEscape(selector, i);
    if (escape) {
      result += mapEscape(escape.value, selector.slice(i, escape.end));
      i = escape.end - 1;
    } else {
      result += mapCharacter(selector[i]);
    }
  }
  return result;
}

function normalise(selector) {
  // An escape may end in whitespace. Keep that character separate from any combinator after it.
  let spacing = false;
  const normalized = mapSelectorEscapes(
    selector,
    (_value, raw) => {
      spacing = false;
      return raw;
    },
    (ch) => {
      if (!CSS_WHITESPACE.test(ch)) {
        spacing = false;
        return ch;
      }
      if (spacing) return '';
      spacing = true;
      return ' ';
    },
  ).trimStart();
  return spacing ? normalized.slice(0, -1) : normalized;
}

/** The last compound selector of a complex selector: `.a > td.b` gives `td.b`. */
function subject(selector) {
  const parts = splitTopLevel(selector.trim(), (ch) => /[\s>+~]/.test(ch)).filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

function classify(selector) {
  // Escaped punctuation is part of a CSS name, so it must never become selector syntax.
  const decoded = mapSelectorEscapes(selector, (value) => (/^[-\w]$/.test(value) ? value : '_'));
  const parts = commaParts(decoded);
  if (parts.some((p) => HEADING_RE.test(` ${p}`) && !LINK_SUBJECT_RE.test(subject(p))))
    return 'heading';
  if (parts.some((p) => CELL_RE.test(` ${p}`) && !LINK_SUBJECT_RE.test(subject(p))))
    return 'table cell';
  if (parts.every((p) => LINK_SUBJECT_RE.test(subject(p)))) return 'link';
  return 'other';
}

/**
 * Joins a nested selector with its parent (CSS Nesting). `&` stands for the parent; without `&` the
 * nested selector is a descendant of the parent. Every comma part of both sides is combined.
 */
function nestSelector(parent, child) {
  const childParts = commaParts(child);
  if (!parent) return childParts.join(', ');
  const parentParts = commaParts(parent);
  return parentParts.flatMap((p) => childParts.map((c) => applyParentSelector(p, c))).join(', ');
}

function applyParentSelector(parent, child) {
  let hasNesting = false;
  const combined = mapSelectorEscapes(
    child,
    (_value, raw) => raw,
    (ch) => {
      if (ch !== '&') return ch;
      hasNesting = true;
      return parent;
    },
  );
  return hasNesting ? combined : `${parent} ${child}`;
}

/**
 * Walks the CSS with balanced braces and returns every declaration with the full selector of the
 * rule it belongs to: { selector, start, text }. A rule may hold declarations and nested rules in any
 * order. Conditional at-rules (`@media`, `@container`, `@supports`, `@layer`) keep the selector of
 * the rule around them.
 */
function cssDeclarations(css) {
  const out = [];
  const stack = [''];
  let segmentStart = 0;
  let quote = '';
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '\\') {
      i = (readCssEscape(css, i)?.end ?? i + (quote ? 2 : 1)) - 1;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch !== '{' && ch !== '}' && ch !== ';') continue;
    const segment = css.slice(segmentStart, i);
    const current = stack[stack.length - 1] ?? '';
    if (ch === '{') {
      const prelude = normalise(segment);
      stack.push(prelude.startsWith('@') ? current : nestSelector(current, prelude));
    } else {
      if (segment.trim()) out.push({ selector: current, start: segmentStart, text: segment });
      if (ch === '}' && stack.length > 1) stack.pop();
    }
    segmentStart = i + 1;
  }
  return out;
}

/**
 * Returns the violations in the text: { file, line, selector, reason, text }.
 * `allow` is the list from `readWrapAllowList()`.
 */
export function findWrapViolations(text, file, allow = []) {
  const f = file.split(sep).join('/');
  if (isWrapExempt(f)) return [];
  const ext = f.slice(f.lastIndexOf('.'));
  const clean = text.replace(/\r\n/g, '\n');
  const out = [];

  if (JS_EXT.has(ext)) {
    for (const re of [ANYWHERE_JS, ANYWHERE_DECL]) {
      for (const m of clean.matchAll(re)) {
        out.push({
          file: f,
          line: lineAt(clean, m.index),
          selector: '',
          reason:
            'overflow-wrap: anywhere in an inline style: the element is unknown, use a CSS rule on a link',
          text: m[0],
        });
      }
    }
    return out.sort((a, b) => a.line - b.line);
  }
  if (!CSS_EXT.has(ext)) return [];

  const css = maskCommentsAndUrls(clean);
  for (const { selector, start, text: declaration } of cssDeclarations(css)) {
    for (const m of declaration.matchAll(ANYWHERE_DECL)) {
      const kind = classify(selector);
      if (kind === 'link') continue;
      if (kind === 'other' && allow.some((a) => a.dosya === f && normalise(a.secici) === selector))
        continue;
      out.push({
        file: f,
        line: lineAt(css, start + m.index),
        selector,
        reason:
          kind === 'other'
            ? 'overflow-wrap: anywhere is only allowed on a long link (or an allow list entry)'
            : `overflow-wrap: anywhere is forbidden on a ${kind}: it splits a word that fits its line`,
        text: m[0],
      });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

/** Allow list: scripts/wrap-gate.allow.json. Each entry holds file, selector, owner and reason. */
export function readWrapAllowList(
  file = join(dirname(fileURLToPath(import.meta.url)), 'wrap-gate.allow.json'),
) {
  if (!existsSync(file)) return [];
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const item of data.izinler ?? []) {
    if (!item.dosya || !item.secici || !item.sahip || (item.neden ?? '').length < MIN_REASON) {
      throw new Error(
        `Wrap gate allow entry needs dosya, secici, sahip and neden (${MIN_REASON}+ characters): ${JSON.stringify(item)}`,
      );
    }
  }
  return data.izinler ?? [];
}

function walk(dir, root, acc) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, root, acc);
    else {
      const ext = name.slice(name.lastIndexOf('.'));
      if (CSS_EXT.has(ext) || JS_EXT.has(ext)) acc.push(relative(root, full));
    }
  }
  return acc;
}

/** Scans `src` under the root and returns every violation. */
export function scanWrapProject(root = process.cwd(), allow = readWrapAllowList()) {
  return walk(join(root, 'src'), root, []).flatMap((f) =>
    findWrapViolations(readFileSync(join(root, f), 'utf8'), f, allow),
  );
}

const isMain =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].split(sep).join('/').replace(/^.*\//, ''));
if (isMain) {
  const violations = scanWrapProject(process.argv[2] ?? process.cwd());
  if (violations.length) {
    console.error(`Kırma kapısı: ${violations.length} ihlal.`);
    for (const v of violations)
      console.error(`  ${v.file}:${v.line}  ${v.reason}\n      ${v.selector} ${v.text}`);
    process.exit(1);
  }
  console.log('Kırma kapısı: ihlal yok.');
}
