#!/usr/bin/env node
/**
 * Embedded text gate (G-73, IC-1). Fails if it finds screen text embedded in a component.
 * Screen text comes from the translation catalogue: `src/app/locale/messages/`.
 *
 * The gate reads `.tsx` files under `src/` with the TypeScript parser. It counts these as text:
 * - JSX text: `<p>No records</p>`.
 * - A literal in a text-carrying attribute: `aria-label="Indicators"`.
 * - A literal in a JSX expression: `<b>{'Source'}</b>`.
 * - Conditional text: `{x ? 'Open' : 'Close'}`, `{x && 'Open'}`. Also in attributes: `aria-label={x ? 'Open' : 'Close'}`.
 * - The literal part of interpolated text: `` {`Total ${n}`} `` → "Total".
 * - JSX text inside an attribute: `extra={<span>More info</span>}`.
 * - Text joined with `+`: `{'Total: ' + n}`. Text inside an array: `{['List']}`.
 * - A text field of an object: `options={[{ label: 'Option' }]}`. The object can also be at file level:
 *   `const options = [{ label: 'Name' }]`.
 * - The default value of a text-carrying parameter: `function A({ label = 'Search' })`. The parameter name
 *   is a text attribute or ends with a suffix such as `Label`, `Title` or `Text`. Example: `emptyLabel`.
 * - Text returned by a callback: `render={() => 'Text'}`, `{ render: () => 'Cell' }`.
 *   Event handlers (`onClick`) and class, style and key callbacks (`rowClassName`) are not counted.
 * Text without letters is not counted. Example: `·`, `/`, `—`. HTML entities do not count as letters either: `&nbsp;`.
 *
 * The gate does not scan these places:
 * - Fields and parameters with a name that does not carry text. Example: `{ body: 'Text' }`, `mode = 'Dark'`.
 * - `.ts` files. The gate reads only `.tsx` files.
 * A file known to have such text is listed in the `kapsamDisi` list of the allow file. Each entry
 * needs the file path, an owner and a reason of at least 10 characters. Delete the entry when the file is deleted.
 * This entry does not allow text that the gate finds in the file.
 *
 * Test, sample data and e2e files are not scanned. `preview` and `harness` folders are skipped only
 * if they are demo pages. A demo page folder contains an `index.html` file.
 *
 * Inline allow: if the text is not screen text, write a comment. A comment next to code covers its own line.
 * A comment alone on a line covers the next line.
 * Syntax: `ui-text-gate: allow sahip=<task> neden=<at least 10 characters>`.
 * A comment without an owner or a reason is an error. A comment that lets no text through is also an error.
 *
 * Existing files are in the `scripts/ui-text-gate.allow.json` allow list. A file is removed from the
 * list once it moves to the catalogue. If a file with no text left stays in the list, the gate still fails, so
 * the list only shrinks. The gate runs before the `npm run build` and `npm run build:e2e` commands.
 *
 * Usage: node scripts/ui-text-gate.mjs [root]
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'e2e',
  'mocks',
  '__tests__',
  'test-support',
  'generated',
]);

/**
 * Demo page folders. A folder is skipped only if it contains `index.html` (see vite.config.ts).
 * A product folder with the same name is scanned. Example: `src/modules/invoice/preview/`.
 */
const HARNESS_DIRS = new Set(['preview', 'harness']);

/** Attributes that are read on screen or announced by a screen reader. */
const TEXT_ATTRIBUTES = new Set([
  'aria-label',
  'aria-description',
  'aria-roledescription',
  'aria-valuetext',
  'title',
  'placeholder',
  'alt',
  'label',
  'tooltip',
  'okText',
  'cancelText',
  'description',
  'message',
  'content',
  'emptyText',
  'extra',
  'help',
  'addonBefore',
  'addonAfter',
  'caption',
  'summary',
  'heading',
  'subtitle',
  'text',
  'hint',
  'children',
]);

/** Object fields that carry text. Example: `options={[{ label: 'Option' }]}`. */
const TEXT_PROPERTIES = new Set([
  'label',
  'title',
  'message',
  'description',
  'children',
  'placeholder',
]);

/** Object callback fields whose result is written to the screen. Example: `columns={[{ render: () => 'Cell' }]}`. */
const RENDER_PROPERTIES = new Set(['render']);

/** Suffixes of text-carrying parameter names. Example: `emptyLabel`, `helpText`, `dialogTitle`. */
const TEXT_NAME_SUFFIX =
  /(?:Label|Title|Text|Placeholder|Message|Description|Hint|Caption|Heading|Tooltip)$/;

/** Callback attributes whose result is not screen text: event handlers, class, style, key and id. */
const NON_TEXT_CALLBACK = /^on[A-Z]|(?:ClassName|className|Style|style|Key|key|Id)$/;

const LETTER = /\p{L}/u;
/** HTML entity: `&nbsp;`, `&#160;`, `&#xA0;`. The entity name is not text to translate. */
const ENTITY = /&(?:[A-Za-z][A-Za-z0-9]*|#\d+|#[xX][0-9A-Fa-f]+);/g;
const ALLOW_MARK = /ui-text-gate:\s*allow\b/;
const ALLOW_FULL = /ui-text-gate:\s*allow\s+sahip=(\S+)\s+neden=(.+?)\s*(?:\*\/|$)/;
const ALLOW_MIN_REASON = 10;
const ALLOW_FILE = join('scripts', 'ui-text-gate.allow.json');

function hasLetter(text) {
  return LETTER.test(text.replace(ENTITY, ''));
}

function isLiteral(node) {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node));
}

/**
 * Literal text parts of an expression that appear on screen. Returns a list of `{ node, text }`.
 * The branches of a conditional (`x ? 'Open' : 'Close'`), the result of a logical operator (`x && 'Open'`, `x ?? 'None'`) and
 * the literal parts of a template (`` `Total ${n}` `` → "Total") count as text. Both sides of `+`,
 * array elements and template expressions are also walked. The condition itself, comparisons and function
 * calls (`m('key')`) do not count as text.
 */
function textParts(expr) {
  if (!expr) return [];
  if (isLiteral(expr)) return [{ node: expr, text: expr.text.trim() }];
  if (ts.isTemplateExpression(expr)) {
    const parts = [expr.head.text, ...expr.templateSpans.map((span) => span.literal.text)];
    return [
      { node: expr, text: parts.join(' ').replace(/\s+/g, ' ').trim() },
      ...expr.templateSpans.flatMap((span) => textParts(span.expression)),
    ];
  }
  if (ts.isArrayLiteralExpression(expr)) return expr.elements.flatMap(textParts);
  if (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr) ||
    ts.isNonNullExpression(expr)
  )
    return textParts(expr.expression);
  if (ts.isConditionalExpression(expr))
    return [...textParts(expr.whenTrue), ...textParts(expr.whenFalse)];
  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return textParts(expr.right);
    if (
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.PlusToken
    )
      return [...textParts(expr.left), ...textParts(expr.right)];
  }
  return [];
}

function isFunction(node) {
  return node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));
}

/**
 * Literal text parts returned by a callback. Example: `() => 'Text'`, `() => { return 'Text'; }`.
 * Values returned by another nested function are not counted.
 */
function returnedParts(fn) {
  if (!ts.isBlock(fn.body)) return textParts(fn.body);
  const parts = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node)) parts.push(...textParts(node.expression));
    ts.forEachChild(node, visit);
  };
  visit(fn.body);
  return parts;
}

/** Text parts of a value. If the value is a callback, the text it returns is counted. */
function valueParts(expr) {
  return isFunction(expr) ? returnedParts(expr) : textParts(expr);
}

function isTextName(name) {
  return TEXT_ATTRIBUTES.has(name) || TEXT_NAME_SUFFIX.test(name);
}

/**
 * Name of a parameter or destructured field with a default value. Example: `title` for
 * `{ title: heading = 'Name' }`, `label` for `(label = 'Name')`. Returns `null` if the name is not literal.
 */
function defaultedName(node) {
  const name = (ts.isBindingElement(node) && node.propertyName) || node.name;
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
}

/** Reads the comments between the tokens that TypeScript produces. */
function allowComments(sf) {
  const source = sf.text;
  const comments = [];
  let previousEnd = 0;

  function visit(node) {
    const children = node.getChildren(sf).filter((child) => !ts.isJSDoc(child));
    if (children.length) {
      children.forEach(visit);
      return;
    }

    const start = ts.isJsxText(node) ? node.getFullStart() : node.getStart(sf);
    const trivia = source.slice(previousEnd, start);
    for (const range of ts.getLeadingCommentRanges(trivia, 0) ?? []) {
      const comment = trivia.slice(range.pos, range.end);
      const marker = comment.search(ALLOW_MARK);
      if (marker < 0) continue;
      const full = comment.slice(marker).match(ALLOW_FULL);
      const ok = full && full[2].trim().length >= ALLOW_MIN_REASON;
      const position = previousEnd + range.pos;
      const { line } = sf.getLineAndCharacterOfPosition(position);
      const end = previousEnd + range.end;
      const endLine = sf.getLineAndCharacterOfPosition(end).line;
      const prefix = source.slice(sf.getPositionOfLineAndCharacter(line, 0), position);
      const lineSuffix = source.slice(end).split(/[\r\n\u2028\u2029]/, 1)[0];
      const suffix = lineSuffix.slice(start - end);
      const codeBefore = !/^\s*\{?\s*$/.test(prefix);
      const codeAfter = (prefix.trim() === '{' ? suffix.replace(/^\s*\}/, '') : suffix).trim();
      const targetLine = codeAfter ? endLine : codeBefore ? line : endLine + 1;
      comments.push({
        line: line + 1,
        target: targetLine + 1,
        problem: ok
          ? null
          : `izin yorumu sahip=<iş> ve neden=<en az ${ALLOW_MIN_REASON} karakter> ister`,
      });
    }
    previousEnd = node.end;
  }

  visit(sf);
  return comments;
}

/**
 * Embedded texts of a file. Returns a list of `{ file, line, text }`.
 * A faulty or unneeded allow comment is returned as `{ file, line, text, kind: 'comment' }`.
 */
export function findEmbeddedText(source, file) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits = [];
  const add = (node, text) => hits.push({ node, text });
  const addAll = (parts) => {
    for (const part of parts) if (hasLetter(part.text)) add(part.node, part.text);
  };
  const addParts = (expr) => addAll(textParts(expr));
  const addValue = (expr) => addAll(valueParts(expr));
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const text = node.text.trim();
      if (hasLetter(text)) add(node, text.replace(/\s+/g, ' '));
    } else if (ts.isJsxAttribute(node)) {
      const init = node.initializer;
      const name = node.name.getText(sf);
      const value = init && ts.isJsxExpression(init) ? init.expression : init;
      if (TEXT_ATTRIBUTES.has(name)) addValue(value);
      else if (isFunction(value) && !NON_TEXT_CALLBACK.test(name)) addValue(value);
    } else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) {
      addParts(node.expression);
    } else if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      (TEXT_PROPERTIES.has(node.name.text) ||
        (RENDER_PROPERTIES.has(node.name.text) && isFunction(node.initializer)))
    ) {
      addValue(node.initializer);
    } else if ((ts.isBindingElement(node) || ts.isParameter(node)) && node.initializer) {
      const name = defaultedName(node);
      if (name && isTextName(name)) addParts(node.initializer);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const found = hits
    .sort((a, b) => a.node.getStart(sf) - b.node.getStart(sf))
    .map(({ node, text }) => ({
      file,
      line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
      text,
    }));

  const comments = allowComments(sf);
  const covers = (comment, hit) => hit.line === comment.target;
  const valid = comments.filter((comment) => !comment.problem);
  const problems = comments
    .map((comment) => ({
      file,
      line: comment.line,
      text:
        comment.problem ??
        (found.some((hit) => covers(comment, hit))
          ? null
          : 'izin yorumu gereksiz: kapsadığı satırda gömülü metin yok'),
      kind: 'comment',
    }))
    .filter((problem) => problem.text);
  return [
    ...found.filter((hit) => !valid.some((comment) => covers(comment, hit))),
    ...problems,
  ].sort((a, b) => a.line - b.line);
}

function isSkippedDir(path, name) {
  if (SKIP_DIRS.has(name)) return true;
  return HARNESS_DIRS.has(name) && existsSync(join(path, 'index.html'));
}

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return isSkippedDir(path, name) ? [] : sourceFiles(path);
    return name.endsWith('.tsx') && !/\.(test|spec)\.tsx$/.test(name) ? [path] : [];
  });
}

/** All embedded texts under `src/` in the root. Paths are relative to the root and use `/`. */
export function scanEmbeddedText(root) {
  const src = join(root, 'src');
  if (!existsSync(src)) return [];
  return sourceFiles(src).flatMap((path) =>
    findEmbeddedText(readFileSync(path, 'utf8'), relative(root, path).split(sep).join('/')),
  );
}

/** Allow list. Each entry has the form `{ dosya, sahip, neden }`. */
export function readAllowList(root) {
  const path = join(root, ALLOW_FILE);
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, 'utf8')).izinler ?? [];
}

/**
 * Out-of-scope list. Files known to have text where the gate does not scan are listed here.
 * Each entry has the form `{ dosya, sahip, neden }`. The gate does not report "no text left" for these files.
 */
export function readOutOfScope(root) {
  const path = join(root, ALLOW_FILE);
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, 'utf8')).kapsamDisi ?? [];
}

/** Problems in out-of-scope entries. Returns a list of `{ kind: 'list', file, text }`. */
function outOfScopeProblems(root, entries) {
  return entries.flatMap((entry) => {
    const file = String(entry.dosya ?? '');
    const problems = [];
    if (!file || !existsSync(join(root, file)))
      problems.push('kapsam dışı kaydının dosyası yok. Kaydı silin');
    if (!String(entry.sahip ?? '').trim()) problems.push('kapsam dışı kaydı sahip ister');
    if (String(entry.neden ?? '').trim().length < ALLOW_MIN_REASON)
      problems.push(`kapsam dışı kaydı en az ${ALLOW_MIN_REASON} karakterlik neden ister`);
    return problems.map((text) => ({ kind: 'list', file: file || ALLOW_FILE, text }));
  });
}

/** Gate result: texts without permission, broken entries and leftover allow entries. */
export function checkEmbeddedText(root) {
  const allowed = new Set(readAllowList(root).map((entry) => entry.dosya));
  const outOfScope = readOutOfScope(root);
  const hits = scanEmbeddedText(root);
  const withText = new Set(hits.filter((hit) => hit.kind !== 'comment').map((hit) => hit.file));
  return {
    violations: [
      ...hits.filter((hit) => hit.kind === 'comment' || !allowed.has(hit.file)),
      ...outOfScopeProblems(root, outOfScope),
    ],
    stale: [...allowed].filter((file) => !withText.has(file)),
  };
}

/** Was the file run directly? A symlinked path is resolved to the real path; otherwise the gate passes silently. */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isMain()) {
  const root = process.argv[2] ?? process.cwd();
  const { violations, stale } = checkEmbeddedText(root);
  for (const hit of violations)
    console.error(
      hit.kind === 'list'
        ? `${hit.file}: ${hit.text}.`
        : hit.kind === 'comment'
          ? `${hit.file}:${hit.line}: ${hit.text}.`
          : `${hit.file}:${hit.line}: gömülü metin "${hit.text}". Metni kataloğa taşıyın.`,
    );
  for (const file of stale)
    console.error(`${file}: gömülü metin kalmadı. Dosyayı ${ALLOW_FILE} listesinden çıkarın.`);
  if (violations.length || stale.length) {
    console.error(
      `Gömülü metin kapısı başarısız: ${violations.length} bulgu, ${stale.length} gereksiz izin.`,
    );
    process.exit(1);
  }
  console.log('Gömülü metin kapısı geçti.');
}
