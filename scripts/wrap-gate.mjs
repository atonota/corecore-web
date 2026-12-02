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

// Each kind has three tests: the element name outside attribute selectors and strings, the `role`
// attribute selector, and a class name anywhere in the selector.
const roleAttribute = (roles) =>
  new RegExp(`^[\\t\\n\\f\\r ]*role[\\t\\n\\f\\r ]*[~|^$*]?=[\\t\\n\\f\\r ]*["']?(?:${roles})`);
const KINDS = [
  {
    kind: 'heading',
    element: /(?:^|[\s>+~(,|])h[1-6](?![-\w]|\|(?!\|))/,
    role: roleAttribute('heading'),
    className: /ant-typography-title/,
  },
  {
    kind: 'table cell',
    element: /(?:^|[\s>+~(,|])(?:td|th)(?![-\w]|\|(?!\|))/,
    role: roleAttribute('cell|gridcell|columnheader|rowheader'),
    className: /ant-table-cell|ant-descriptions-item-(?:label|content)/,
  },
];
const LINK_ROLE_RE = /^\[role=(?:"link"|'link'|link)(?=[\t\n\f\r \]])/;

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

// CSS Syntax §4.3.5, after CSS newline preprocessing.
function readCssStringEnd(text, start) {
  const quote = text[start];
  let end = start + 1;
  while (end < text.length) {
    const ch = text[end];
    if (ch === quote) return end + 1;
    if (ch === '\n') break;
    if (ch === '\\' && text[end + 1] === '\n') {
      end += 2;
      continue;
    }
    end = readCssEscape(text, end)?.end ?? end + 1;
  }
  return end;
}

// Source NULs are replaced before scanning, so this marker only represents block comments.
const CSS_COMMENT = '\0';

function skipDeclarationTrivia(text, start) {
  let end = start;
  while (end < text.length && (CSS_WHITESPACE.test(text[end]) || text[end] === CSS_COMMENT))
    end += 1;
  return end;
}

const NAME_ARGUMENT_FUNCTIONS = new Set(['env', 'attr']);

/**
 * Reads `overflow-wrap` or `word-wrap` whose value holds the keyword `anywhere`. The keyword may stand
 * next to other tokens or inside a function: `anywhere var(--x,)` and `var(--x, anywhere)` both
 * compute to `anywhere`. A string or a longer name such as `--anywhere` is not the keyword.
 */
function readWrapDeclaration(text) {
  const start = skipDeclarationTrivia(text, 0);
  const property = readCssName(text, start);
  if (!['overflow-wrap', 'word-wrap'].includes(property.value.toLowerCase())) return null;
  const colon = skipDeclarationTrivia(text, property.end);
  if (text[colon] !== ':') return null;

  for (let i = colon + 1; i < text.length; i += 1) {
    if (text[i] === '"' || text[i] === "'") {
      i = readCssStringEnd(text, i) - 1;
      continue;
    }
    const name = readCssName(text, i);
    if (name.end === i) continue;
    if (name.value.toLowerCase() === 'anywhere') return { start, end: name.end };
    i = name.end - 1;
    // The first argument of `env()` and `attr()` is a name. Only their fallback can be the keyword.
    if (text[name.end] === '(' && NAME_ARGUMENT_FUNCTIONS.has(name.value.toLowerCase()))
      i = readCssName(text, skipDeclarationTrivia(text, name.end + 1)).end - 1;
  }
  return null;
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

/** Masks comments and unquoted URLs without changing source offsets. */
function maskCommentsAndUrls(text, lineComments) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const end = readCssStringEnd(text, i);
      out += text.slice(i, end);
      i = end - 1;
      continue;
    } else if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const end = close === -1 ? text.length : close + 2;
      out += CSS_COMMENT.repeat(end - i);
      i = end - 1;
      continue;
    } else if (lineComments && ch === '/' && text[i + 1] === '/') {
      const newline = text.indexOf('\n', i + 2);
      const end = newline === -1 ? text.length : newline;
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
 * Splits at the separators `separatorLength` finds, but only outside brackets, parentheses and quotes.
 * `separatorLength(text, index)` returns the length of the separator at the index, or 0.
 * So `:is(td, th) a` stays one selector and keeps `td, th` together (AJA-3630).
 */
function splitTopLevel(text, separatorLength) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = readCssStringEnd(text, i) - 1;
      continue;
    }
    if (ch === '\\') {
      i = (readCssEscape(text, i)?.end ?? i + 1) - 1;
      continue;
    }
    if (ch === '(' || ch === '[') depth += 1;
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;
    else if (depth === 0) {
      const length = separatorLength(text, i);
      if (length === 0) continue;
      parts.push(text.slice(start, i));
      start = i + length;
      i = start - 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

const commaParts = (selector) =>
  splitTopLevel(selector, (text, i) => (text[i] === ',' ? 1 : 0))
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

const OPEN_HEX_ESCAPE = /^\\[a-f0-9]+$/i;

function normalise(selector) {
  // An escape may end in whitespace. Keep that character separate from any combinator after it.
  let spacing = false;
  // A hex escape takes one whitespace character after it. A comment ends the escape first, so the
  // removed comment leaves that whitespace character in its place: `\61/**/ b` stays `a b`.
  let openEscape = false;
  const normalized = mapSelectorEscapes(
    selector,
    (_value, raw) => {
      spacing = false;
      openEscape = OPEN_HEX_ESCAPE.test(raw);
      return raw;
    },
    (ch) => {
      if (ch === CSS_COMMENT) {
        if (!openEscape) return '';
        openEscape = false;
        return ' ';
      }
      openEscape = false;
      if (!CSS_WHITESPACE.test(ch)) {
        spacing = false;
        return ch;
      }
      if (spacing) return '';
      spacing = true;
      return ' ';
    },
  ).replace(/^[\t\n\f\r ]+/, '');
  // A hex escape at the end gets its closing space, so text joined after it cannot become part of it.
  if (openEscape) return `${normalized} `;
  return spacing ? normalized.slice(0, -1) : normalized;
}

/**
 * The length of the combinator at the index, or 0. Spaces around a combinator are optional, so each
 * combinator character separates on its own. `||` is the column combinator; a single `|` is the
 * namespace separator and stays inside the compound selector.
 */
function combinatorLength(text, i) {
  const ch = text[i];
  if (CSS_WHITESPACE.test(ch) || ch === '>' || ch === '+' || ch === '~') return 1;
  return ch === '|' && text[i + 1] === '|' ? 2 : 0;
}

/** The last compound selector of a complex selector: `.a > td.b` and `.a||td.b` give `td.b`. */
function subject(selector) {
  const parts = splitTopLevel(selector, combinatorLength).filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

const SELECTOR_LIST_PSEUDO = /^:(?:is|where)\(/i;

/** The index of the parenthesis that closes the one at `open`, or -1. */
function closingParenthesis(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") i = readCssStringEnd(text, i) - 1;
    else if (ch === '\\') i = (readCssEscape(text, i)?.end ?? i + 1) - 1;
    else if (ch === '(') depth += 1;
    else if (ch === ')' && (depth -= 1) === 0) return i;
  }
  return -1;
}

function isLinkSelector(selector) {
  const compound = subject(selector);
  // `:is(a.x, a.y)` selects links only when every option does.
  const list = SELECTOR_LIST_PSEUDO.exec(compound);
  if (list) {
    const close = closingParenthesis(compound, list[0].length - 1);
    if (close === -1) return false;
    const options = splitTopLevel(compound.slice(list[0].length, close), (text, i) =>
      text[i] === ',' ? 1 : 0,
    );
    return options.every((option) => subject(option) !== '' && isLinkSelector(option));
  }
  const prefix = readCssName(compound, 0);
  const separator = compound.startsWith('*') ? 1 : prefix.end;
  // A namespace separator is a single, unescaped pipe before the element name.
  const element =
    compound[separator] === '|' && compound[separator + 1] !== '|'
      ? readCssName(compound, separator + 1)
      : prefix;
  if (element.value.toLowerCase() === 'a') return true;
  return LINK_ROLE_RE.test(decodeSelectorEscapes(compound));
}

// Escaped punctuation belongs to a CSS name and must not become selector syntax.
function decodeSelectorEscapes(selector) {
  return mapSelectorEscapes(selector, (value) => (/^[-\w]$/.test(value) ? value : '_'));
}

/**
 * Splits a selector into the text outside attribute selectors and strings, and the contents of its
 * attribute selectors. `.note[data-kind="x|td"]` gives `.note[]` and `data-kind="x|td"`: the text in
 * the attribute is not an element name.
 */
function selectorStructure(selector) {
  let outside = '';
  const attributes = [];
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (ch === '\\') {
      const end = readCssEscape(selector, i)?.end ?? i + 1;
      outside += selector.slice(i, end);
      i = end - 1;
    } else if (ch === '"' || ch === "'") {
      outside += '""';
      i = readCssStringEnd(selector, i) - 1;
    } else if (ch === '[') {
      let end = i + 1;
      while (end < selector.length && selector[end] !== ']') {
        if (selector[end] === '"' || selector[end] === "'") end = readCssStringEnd(selector, end);
        else end = readCssEscape(selector, end)?.end ?? end + 1;
      }
      attributes.push(selector.slice(i + 1, end));
      outside += '[]';
      i = end;
    } else {
      outside += ch;
    }
  }
  return { outside, attributes };
}

function classify(selector) {
  const parts = commaParts(selector)
    .filter((part) => !isLinkSelector(part))
    .map((part) => {
      const { outside, attributes } = selectorStructure(part);
      return {
        elements: ` ${decodeSelectorEscapes(outside)}`,
        attributes: attributes.map(decodeSelectorEscapes),
        text: decodeSelectorEscapes(part),
      };
    });
  for (const { kind, element, role, className } of KINDS) {
    const matches = (part) =>
      element.test(part.elements) ||
      part.attributes.some((attribute) => role.test(attribute)) ||
      className.test(part.text);
    if (parts.some(matches)) return kind;
  }
  return parts.length === 0 ? 'link' : 'other';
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
  // A semicolon inside parentheses belongs to the value: `if(style(--a: b): normal; else: anywhere)`.
  let parentheses = 0;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      i = readCssStringEnd(css, i) - 1;
      continue;
    }
    if (ch === '\\') {
      i = (readCssEscape(css, i)?.end ?? i + 1) - 1;
      continue;
    }
    if (ch === '(') parentheses += 1;
    else if (ch === ')' && parentheses > 0) parentheses -= 1;
    if (ch !== '{' && ch !== '}' && (ch !== ';' || parentheses > 0)) continue;
    parentheses = 0;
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

  const source = clean.replace(/[\r\f]/g, '\n').replace(/\0/g, '\uFFFD');
  const css = maskCommentsAndUrls(source, ext === '.scss' || ext === '.less');
  for (const { selector, start, text: declaration } of cssDeclarations(css)) {
    const match = readWrapDeclaration(declaration);
    if (!match) continue;
    const kind = classify(selector);
    if (kind === 'link') continue;
    if (kind === 'other' && allow.some((a) => a.dosya === f && normalise(a.secici) === selector))
      continue;
    out.push({
      file: f,
      line: lineAt(source, start + match.start),
      selector,
      reason:
        kind === 'other'
          ? 'overflow-wrap: anywhere is only allowed on a long link (or an allow list entry)'
          : `overflow-wrap: anywhere is forbidden on a ${kind}: it splits a word that fits its line`,
      text: source.slice(start + match.start, start + match.end),
    });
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
