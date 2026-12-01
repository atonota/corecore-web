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
const LINK_SUBJECT_RE = /^(?:a(?![-\w])|\[role=["']?link)/;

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

/**
 * Replaces comments with spaces and keeps the newlines, so line numbers stay correct. Quoted strings
 * and unquoted URLs keep their contents, including any comment openers (AJA-3630).
 */
function stripComments(text) {
  // Match at the current offset so comments and quoted strings still take precedence.
  // Hex escapes consume up to six digits and one optional CSS whitespace (CRLF counts as one).
  const unquotedUrl =
    /(?<![\w\u0080-\uFFFF-])url\([\t\n\f\r ]*(?:\\(?:(?:[a-f0-9]{6}|[a-f0-9]{1,5}(?![a-f0-9]))(?:\r\n|[\t\n\f\r ])?|[^a-f0-9\n\r\f])|[^\\()"'\t\n\f\r ])*[\t\n\f\r ]*\)/iy;
  let out = '';
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < text.length) out += text[++i];
      else if (ch === quote || ch === '\n') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === 'u' || ch === 'U') {
      unquotedUrl.lastIndex = i;
      const url = unquotedUrl.exec(text);
      if (url) {
        out += url[0];
        i = unquotedUrl.lastIndex - 1;
        continue;
      }
    }
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const end = close === -1 ? text.length : close + 2;
      out += text.slice(i, end).replace(/[^\n]/g, ' ');
      i = end - 1;
      continue;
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
      i += 1;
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
    .map((s) => s.trim())
    .filter(Boolean);

const normalise = (selector) => selector.replace(/\s+/g, ' ').trim();

/** The last compound selector of a complex selector: `.a > td.b` gives `td.b`. */
function subject(selector) {
  const parts = splitTopLevel(selector.trim(), (ch) => /[\s>+~]/.test(ch)).filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

function classify(selector) {
  const parts = commaParts(selector);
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
  const childParts = splitSelector(child);
  if (!parent) return childParts.join(', ');
  const parentParts = splitSelector(parent);
  return parentParts
    .flatMap((p) => childParts.map((c) => (c.includes('&') ? c.replaceAll('&', p) : `${p} ${c}`)))
    .join(', ');
}

function splitSelector(selector) {
  return commaParts(normalise(selector));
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
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = '';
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

  const css = stripComments(clean);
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
