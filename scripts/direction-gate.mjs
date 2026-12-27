#!/usr/bin/env node
/**
 * Direction gate (IC-14, AJA-1364). Fails if new CSS uses a physical direction property.
 * New CSS uses logical properties. Example: `margin-inline-start` instead of `margin-left`,
 * `inset-inline-start` instead of `left`, `text-align: start` instead of `text-align: left`.
 * Then the layout mirrors automatically when `<html dir="rtl">`.
 *
 * What is caught:
 * - In every scanned file: `margin-left`, `padding-right`, `scroll-margin-left`,
 *   `border-left(-width|-style|-color)`, `border-top-left-radius` and similar;
 *   `text-align`, `float` and `clear` with `left` or `right`.
 *   In a `.ts` file this also covers CSS written inside a string.
 * - Only in `.css` and `.html` files: the `left:` and `right:` properties. In TS code these names
 *   are usually geometry (`{ left: 0, right: 10 }`), so the gate does not read them there.
 * - Only in `.ts`/`.tsx`/`.js`/`.jsx` files: style object keys such as `marginLeft`,
 *   `paddingRight`, `borderLeftWidth` and `textAlign: 'left'`.
 *
 * Existing rules are on the allow list `scripts/direction-gate.allow.json`. Each entry holds the
 * file, owner, reason and exact declarations with occurrence counts. A new physical rule fails even
 * in an allowed file. When an owner migrates a rule to a logical property, the entry is removed.
 *
 * Usage: node scripts/direction-gate.mjs [root]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCAN_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.html']);
const CSS_EXT = new Set(['.css', '.html']);
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'coverage',
  'playwright-report',
  'test-results',
  '.git',
  '.pane',
  '.serena',
]);
const MIN_REASON_LENGTH = 10;

/** Exempt paths: tests, browser tests, the GILT test tool, design source and scripts. */
export function isDirectionExempt(file) {
  const normalized = file.split(sep).join('/');
  return (
    normalized.startsWith('design/') ||
    normalized.startsWith('tests/') ||
    normalized.startsWith('scripts/') ||
    normalized.startsWith('src/testing/') ||
    normalized.startsWith('src/api/generated/') ||
    /\/(__fixtures__|__tests__)\//.test(normalized) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(normalized) ||
    /\/e2e\//.test(normalized)
  );
}

/** CSS property names written with a hyphen. Valid in CSS files and in CSS strings. */
const CSS_PHYSICAL =
  /(?<![-\w])((?:scroll-)?(?:margin|padding)-(?:left|right)|border-(?:left|right)(?:-(?:width|style|color))?|border-(?:top|bottom)-(?:left|right)-radius)\s*:/g;
/** `text-align`, `float` and `clear` with a physical value. */
const CSS_PHYSICAL_VALUE = /(?<![-\w])(text-align|float|clear)\s*:\s*(?:left|right)(?![-\w])/g;
/** `left:` and `right:` as CSS properties. Only in CSS and HTML files. */
const CSS_OFFSET = /(?<![-\w.$])(left|right)\s*:(?!:)/g;
/** Style object keys in JS/TS. Example: `marginLeft: 4`, `'paddingRight': 0`. */
const JS_PHYSICAL =
  /(?<![\w.$])['"]?((?:scroll)?(?:margin|padding)(?:Left|Right)|border(?:Left|Right)(?:Width|Style|Color)?|border(?:Top|Bottom)(?:Left|Right)Radius)['"]?\s*:/g;
/** `textAlign`, `float` and `clear` with a physical value in JS/TS. */
const JS_PHYSICAL_VALUE =
  /(?<![\w.$])['"]?(textAlign|float|cssFloat|clear)['"]?\s*:\s*['"`](?:left|right)['"`]/g;

const REASON =
  'Physical direction property. Use logical properties instead: margin-inline-start, inset-inline-start, text-align: start.';

/** Replaces comments with spaces so line numbers stay unchanged. */
function stripComments(text, isCss) {
  const blank = (match) => match.replace(/[^\n]/g, ' ');
  let out = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (!isCss) {
    out = out.replace(/(^|[^:\\'"`])\/\/[^\n]*/g, (match, lead) => lead + blank(match.slice(1)));
  }
  out = out.replace(/<!--[\s\S]*?-->/g, blank);
  return out;
}

function lineAt(text, index) {
  return text.slice(0, index).split('\n').length;
}

/** Extracts the declaration from the property start to `;`, `}`, `,` (JS) or the line end. */
function declarationAt(text, start, isCss) {
  const stop = isCss ? /[;}\n]/ : /[;},\n]/;
  let end = start;
  while (end < text.length && !stop.test(text[end])) end += 1;
  return text
    .slice(start, end)
    .replace(/\s+/g, ' ')
    .replace(/^['"]([\w-]+)['"]/, '$1')
    .trim();
}

const CANDIDATE = /left|right/i;

/** Returns all physical direction declarations found in one file. */
export function findDirectionViolations(source, file) {
  if (isDirectionExempt(file) || !CANDIDATE.test(source)) return [];
  const ext = file.slice(file.lastIndexOf('.'));
  const isCss = CSS_EXT.has(ext);
  const text = stripComments(source, isCss);
  const patterns = isCss
    ? [CSS_PHYSICAL, CSS_PHYSICAL_VALUE, CSS_OFFSET]
    : [CSS_PHYSICAL, CSS_PHYSICAL_VALUE, JS_PHYSICAL, JS_PHYSICAL_VALUE];
  const seen = new Set();
  const out = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (seen.has(match.index)) continue;
      seen.add(match.index);
      out.push({
        file,
        line: lineAt(text, match.index),
        index: match.index,
        reason: REASON,
        text: declarationAt(text, match.index, isCss),
      });
    }
  }
  out.sort((a, b) => a.index - b.index);
  for (const violation of out) delete violation.index;
  return out;
}

/**
 * Splits violations into allowed and disallowed. `allow` maps a file to
 * `[{ declaration, count }]` records. Each record allows `count` declarations with the exact text.
 */
export function applyAllowList(violations, allow) {
  const remaining = new Map();
  for (const [file, records] of allow) {
    for (const { declaration, count = 1 } of records) {
      const key = `${file}\u0000${declaration}`;
      remaining.set(key, (remaining.get(key) ?? 0) + count);
    }
  }
  const allowed = [];
  const rest = [];
  for (const violation of violations) {
    const key = `${violation.file}\u0000${violation.text}`;
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      remaining.set(key, count - 1);
      allowed.push(violation);
    } else {
      rest.push(violation);
    }
  }
  return { violations: rest, allowed };
}

function walk(dir, root, acc) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, root, acc);
    else if (SCAN_EXT.has(name.slice(name.lastIndexOf('.')))) acc.push(relative(root, full));
  }
  return acc;
}

/** Reads `scripts/direction-gate.allow.json`. Each entry requires file, owner, reason and declarations. */
export function readAllowList(
  file = join(dirname(fileURLToPath(import.meta.url)), 'direction-gate.allow.json'),
) {
  if (!existsSync(file)) return new Map();
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const out = new Map();
  for (const item of data.entries ?? []) {
    if (
      typeof item.file !== 'string' ||
      !item.file ||
      typeof item.owner !== 'string' ||
      !item.owner ||
      typeof item.reason !== 'string' ||
      item.reason.trim().length < MIN_REASON_LENGTH ||
      !Array.isArray(item.declarations)
    ) {
      throw new Error(
        `Invalid allow list entry: file, owner, reason (>= 10 chars) and declarations are required: ${JSON.stringify(item)}`,
      );
    }
    out.set(item.file, item.declarations);
  }
  return out;
}

/** Scans `src/` and `index.html`. */
export function scanProject(root = process.cwd(), allow = readAllowList()) {
  const files = walk(join(root, 'src'), root, []);
  if (existsSync(join(root, 'index.html'))) files.push('index.html');
  const all = files
    .map((file) => file.split(sep).join('/'))
    .flatMap((file) => findDirectionViolations(readFileSync(join(root, file), 'utf8'), file));
  return applyAllowList(all, allow);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const root = process.argv[2] ?? process.cwd();
  const { violations, allowed } = scanProject(root);
  if (allowed.length) {
    const files = new Set(allowed.map((violation) => violation.file));
    console.log(
      `Direction gate: ${allowed.length} legacy declaration(s) across ${files.size} file(s) in allow list (scripts/direction-gate.allow.json).`,
    );
  }
  if (violations.length) {
    console.error(`Direction gate: ${violations.length} violation(s).`);
    for (const violation of violations) {
      console.error(
        `  ${violation.file}:${violation.line}  ${violation.reason}\n      ${violation.text}`,
      );
    }
    process.exit(1);
  }
  console.log('Direction gate: no violations.');
}
