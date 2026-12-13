#!/usr/bin/env node
/**
 * Embedded text gate (G-73, IC-1). Fails if it finds screen text embedded in a component.
 * Screen text comes from the translation catalogue: `src/app/locale/messages/`.
 *
 * The gate reads `.tsx` files under `src/` with the TypeScript parser. It counts these as text:
 * - JSX text: `<p>No records</p>`.
 * - A literal in a text-carrying attribute: `aria-label="Indicators"`.
 *   An attribute whose name ends with a suffix such as `Label`, `Title` or `Text` also carries text: `confirmLabel="Delete"`.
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
 *   Object methods such as `render() { return "Cell"; }` are checked too.
 *   Form callbacks (`getValueFromEvent`, `getValueProps`, `normalize`) may return stored data.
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

/** Callback attributes returning events, styling, identifiers or form data rather than UI text. */
const NON_TEXT_CALLBACK =
  /^on[A-Z]|^(?:getValueFromEvent|getValueProps|normalize)$|(?:ClassName|className|Style|style|Key|key|Id)$/;

/** Inspect visible text inside form callbacks while exempting stored return values. */
const DATA_CALLBACK = /^(?:getValueFromEvent|getValueProps|normalize)$/;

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
 * Read identifiers and literal property names, including computed literals such as ['title'].
 */
function staticName(name) {
  if (!name) return null;
  if (ts.isIdentifier(name) || isLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) {
    let inner = name.expression;
    while (
      ts.isParenthesizedExpression(inner) ||
      ts.isAsExpression(inner) ||
      ts.isSatisfiesExpression(inner) ||
      ts.isNonNullExpression(inner)
    )
      inner = inner.expression;
    return isLiteral(inner) ? inner.text : null;
  }
  return null;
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

/** Unwrap parentheses and TypeScript assertions. */
function unwrap(node) {
  let inner = node;
  while (
    inner &&
    (ts.isParenthesizedExpression(inner) ||
      ts.isAsExpression(inner) ||
      ts.isSatisfiesExpression(inner) ||
      ts.isNonNullExpression(inner))
  )
    inner = inner.expression;
  return inner;
}

/** Recognize wrapped callback functions. */
function isFunction(node) {
  const inner = unwrap(node);
  return Boolean(inner && (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)));
}

/**
 * Literal text parts returned by a callback. Example: `() => 'Text'`, `() => { return 'Text'; }`.
 * Values returned by another nested function are not counted.
 */
function returnedParts(fn) {
  return returnedValues(fn).flatMap(textParts);
}

/** Collect return expressions while skipping nested functions. */
function returnedValues(fn) {
  const body = unwrap(fn).body;
  if (!body) return [];
  if (!ts.isBlock(body)) return [body];
  const values = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) values.push(node.expression);
    ts.forEachChild(node, visit);
  };
  visit(body);
  return values;
}

/** Operators that assign a value. */
const ASSIGNMENTS = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

/** Recognize assignment expressions. */
function isAssignment(node) {
  return ts.isBinaryExpression(node) && ASSIGNMENTS.has(node.operatorToken.kind);
}

/** Follow returned values, including the final operand of a comma expression. */
function formValues(expr) {
  const inner = unwrap(expr);
  if (!inner) return [];
  if (ts.isConditionalExpression(inner))
    return [...formValues(inner.whenTrue), ...formValues(inner.whenFalse)];
  if (ts.isBinaryExpression(inner)) {
    const op = inner.operatorToken.kind;
    if (op === ts.SyntaxKind.CommaToken) return formValues(inner.right);
    if (
      op === ts.SyntaxKind.AmpersandAmpersandToken ||
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken
    )
      return [...formValues(inner.left), ...formValues(inner.right)];
  }
  return [inner];
}

/** Recognize calls and constructor invocations. */
function isCall(node) {
  return ts.isCallExpression(node) || ts.isNewExpression(node);
}

/** Text parts of a value. If the value is a callback, the text it returns is counted. */
function valueParts(expr) {
  return isFunction(expr) ? returnedParts(unwrap(expr)) : textParts(expr);
}

function isTextName(name) {
  return TEXT_ATTRIBUTES.has(name) || TEXT_NAME_SUFFIX.test(name);
}

/**
 * Name of a parameter or destructured field with a default value. Example: `title` for
 * `{ title: heading = 'Name' }`, `label` for `(label = 'Name')`. Returns `null` if the name is not literal.
 */
function defaultedName(node) {
  return staticName((ts.isBindingElement(node) && node.propertyName) || node.name);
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

/** Resolve inline or named form callbacks in JSX, properties and methods. */
function dataCallback(node, sf) {
  const resolve = (value, name) => {
    if (isFunction(value)) return { fn: unwrap(value), name };
    const fn = referencedCallback(value, name === 'getValueProps');
    return fn ? { fn, name } : null;
  };
  if (ts.isJsxAttribute(node)) {
    const init = node.initializer;
    const value = init && ts.isJsxExpression(init) ? init.expression : init;
    const name = node.name.getText(sf);
    return DATA_CALLBACK.test(name) ? resolve(value, name) : null;
  }
  // Shorthand properties reference the function of the same name.
  if (ts.isShorthandPropertyAssignment(node))
    return DATA_CALLBACK.test(node.name.text) ? resolve(node.name, node.name.text) : null;
  if (!ts.isPropertyAssignment(node) && !ts.isMethodDeclaration(node)) return null;
  const name = staticName(node.name);
  if (name === null || !DATA_CALLBACK.test(name)) return null;
  if (ts.isMethodDeclaration(node))
    return ts.isObjectLiteralExpression(node.parent) ? { fn: node, name } : null;
  return resolve(node.initializer, name);
}

/** Collect names from declarations and destructuring. */
function boundNames(name, decl, out = []) {
  if (ts.isIdentifier(name)) out.push({ text: name.text, decl });
  else
    for (const element of name.elements)
      if (ts.isBindingElement(element)) boundNames(element.name, element, out);
  return out;
}

/** Collect declarations introduced directly by a statement list. */
function statementNames(statements) {
  return statements.flatMap((statement) => {
    if (ts.isVariableStatement(statement))
      return statement.declarationList.declarations.flatMap((d) => boundNames(d.name, d));
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name)
      return [{ text: statement.name.text, decl: statement }];
    return [];
  });
}

/** Collect function-scoped var declarations, skipping nested functions. */
function hoistedNames(fn) {
  const names = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isVariableDeclarationList(node) && !(node.flags & ts.NodeFlags.BlockScoped))
      for (const d of node.declarations) boundNames(d.name, d, names);
    ts.forEachChild(node, visit);
  };
  if (fn.body) ts.forEachChild(fn.body, visit);
  return names;
}

/** List bindings introduced by this scope. */
function scopeNames(node) {
  if (ts.isBlock(node) || ts.isSourceFile(node) || ts.isModuleBlock(node))
    return statementNames(node.statements);
  if (ts.isCaseBlock(node)) return statementNames(node.clauses.flatMap((c) => [...c.statements]));
  if (ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node))
    return node.initializer && ts.isVariableDeclarationList(node.initializer)
      ? node.initializer.declarations.flatMap((d) => boundNames(d.name, d))
      : [];
  if (ts.isCatchClause(node))
    return node.variableDeclaration
      ? boundNames(node.variableDeclaration.name, node.variableDeclaration)
      : [];
  if (ts.isFunctionLike(node)) {
    const own =
      (ts.isFunctionExpression(node) || ts.isClassExpression(node)) && node.name
        ? [{ text: node.name.text, decl: node }]
        : [];
    return [
      ...node.parameters.flatMap((p) => boundNames(p.name, p)),
      ...hoistedNames(node),
      ...own,
    ];
  }
  return [];
}

/** Find the nearest binding within the callback, respecting shadowing. */
function resolveBinding(id, fn) {
  for (let node = id.parent; node; node = node.parent) {
    const match = scopeNames(node).find((entry) => entry.text === id.text);
    if (match) return match.decl;
    if (node === fn) return null;
  }
  return null;
}

/** Distinguish value references from property names. */
function isReference(id) {
  const parent = id.parent;
  if (ts.isShorthandPropertyAssignment(parent)) return true;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === id;
  if (ts.isBindingElement(parent)) return parent.initializer === id;
  if (ts.isJsxAttribute(parent)) return false;
  if (
    ts.isPropertyAssignment(parent) ||
    ts.isMethodDeclaration(parent) ||
    ts.isVariableDeclaration(parent) ||
    ts.isParameter(parent) ||
    ts.isFunctionDeclaration(parent) ||
    ts.isFunctionExpression(parent) ||
    ts.isClassDeclaration(parent) ||
    ts.isClassExpression(parent)
  )
    return parent.name !== id;
  return true;
}

/** Collect references to a binding, including uses in nested functions. */
function bindingUses(decl, name, fn) {
  const uses = [];
  const visit = (node) => {
    if (
      ts.isIdentifier(node) &&
      node.text === name &&
      isReference(node) &&
      resolveBinding(node, fn) === decl
    )
      uses.push(node);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(fn, visit);
  return uses;
}

/** Find the nearest enclosing function. */
function enclosingFunction(node) {
  let current = node.parent;
  while (current && !ts.isFunctionLike(current)) current = current.parent;
  return current;
}

/** Check whether the parent carries the child value onward. */
function carriesValue(parent, node) {
  if (
    ts.isParenthesizedExpression(parent) ||
    ts.isAsExpression(parent) ||
    ts.isSatisfiesExpression(parent) ||
    ts.isNonNullExpression(parent) ||
    ts.isShorthandPropertyAssignment(parent) ||
    ts.isSpreadAssignment(parent) ||
    ts.isSpreadElement(parent) ||
    ts.isObjectLiteralExpression(parent) ||
    ts.isArrayLiteralExpression(parent)
  )
    return true;
  if (ts.isPropertyAssignment(parent)) return parent.initializer === node;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === node;
  if (ts.isConditionalExpression(parent)) return parent.condition !== node;
  if (ts.isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    return (
      op === ts.SyntaxKind.AmpersandAmpersandToken ||
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      (op === ts.SyntaxKind.CommaToken && parent.right === node)
    );
  }
  return false;
}

const COMPARISONS = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.InKeyword,
  ts.SyntaxKind.InstanceOfKeyword,
]);

/** Resolve local variables, excluding parameters and destructured bindings. */
function localVariable(id, fn) {
  const decl = resolveBinding(id, fn);
  return decl && ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name) ? decl : null;
}

/** Read a statically known property name. */
function propertyKey(prop) {
  return staticName(prop.name) ?? '';
}

/** Classify uses as stored data, returned props or potentially visible values. Unknown uses count as visible. */
function useRoles(use, ctx, visiting) {
  let node = use;
  let outer = null;
  let partial = false;
  /** Map the destination role back to the value being traced. */
  const place = (role) => {
    if (role !== 'props') return role;
    if (outer === null) return partial ? 'shown' : 'props';
    return outer === 'value' ? 'data' : 'shown';
  };
  const through = (decl) => [...bindingRoles(decl, ctx, visiting)].map(place);
  const returned = () => [place(ctx.props ? 'props' : 'data')];
  const roles = [];
  for (;;) {
    const parent = node.parent;
    if (isAssignment(parent) && parent.right === node) {
      // Follow both the assignment target and the resulting expression value.
      const target = unwrap(parent.left);
      const decl = ts.isIdentifier(target) ? localVariable(target, ctx.fn) : null;
      roles.push(...(decl ? through(decl) : ['shown']));
    } else if (!carriesValue(parent, node)) break;
    else if (ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent))
      outer = propertyKey(parent);
    else if (ts.isArrayLiteralExpression(parent)) outer = '';
    else if (ts.isPropertyAccessExpression(parent)) partial = true;
    node = parent;
  }
  const parent = node.parent;
  if (parent === ctx.fn) return [...roles, ...(ctx.fn.body === node ? returned() : ['shown'])];
  if (ts.isReturnStatement(parent))
    return [...roles, ...(enclosingFunction(parent) === ctx.fn ? returned() : ['shown'])];
  if (ts.isVariableDeclaration(parent)) {
    const local =
      parent.initializer === node &&
      ts.isIdentifier(parent.name) &&
      resolveBinding(parent.name, ctx.fn) === parent;
    return [...roles, ...(local ? through(parent) : ['shown'])];
  }
  if (ts.isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    const neutral =
      COMPARISONS.has(op) ||
      (op === ts.SyntaxKind.CommaToken && parent.left === node) ||
      (ASSIGNMENTS.has(op) && parent.left === node);
    return neutral ? roles : [...roles, 'shown'];
  }
  const tested =
    (ts.isConditionalExpression(parent) && parent.condition === node) ||
    ts.isIfStatement(parent) ||
    ts.isWhileStatement(parent) ||
    ts.isSwitchStatement(parent) ||
    ts.isExpressionStatement(parent) ||
    ts.isTypeOfExpression(parent) ||
    (ts.isPrefixUnaryExpression(parent) && parent.operator === ts.SyntaxKind.ExclamationToken);
  return tested ? roles : [...roles, 'shown'];
}

/** Collect all roles of a binding through its uses and aliases. */
function bindingRoles(decl, ctx, visiting = new Set()) {
  ctx.roles ??= new Map();
  const known = ctx.roles.get(decl);
  if (known) return known;
  const roles = new Set();
  if (visiting.has(decl)) {
    // A cycle produces incomplete results. Skip caching them.
    ctx.cut = true;
    return roles;
  }
  const cutBefore = ctx.cut;
  ctx.cut = false;
  visiting.add(decl);
  for (const use of bindingUses(decl, decl.name.text, ctx.fn))
    for (const role of useRoles(use, ctx, visiting)) roles.add(role);
  visiting.delete(decl);
  // Cache completed results for the remaining traversal.
  const complete = !ctx.cut || visiting.size === 0;
  if (complete) ctx.roles.set(decl, roles);
  ctx.cut = cutBefore || !complete;
  return roles;
}

/** Accept locals used solely for data or, when requested, returned props. */
function localRoles(id, ctx, asProps) {
  const decl = localVariable(id, ctx.fn);
  if (!decl) return null;
  const roles = bindingRoles(decl, ctx);
  return roles.has('shown') || (roles.has('props') && !asProps) ? null : decl;
}

/** Collect initializers and subsequent assignments for eligible locals, respecting scope. */
function localValues(id, ctx, asProps) {
  const decl = localRoles(id, ctx, asProps);
  if (!decl) return [];
  const values = decl.initializer ? [decl.initializer] : [];
  for (const use of bindingUses(decl, id.text, ctx.fn)) {
    const parent = use.parent;
    if (isAssignment(parent) && parent.left === use) values.push(parent.right);
  }
  return values;
}

/** Find values carried by fields, arrays and spreads. Skip call arguments and property receivers. */
function nestedNames(expr) {
  return formValues(expr).flatMap((value) => {
    if (ts.isIdentifier(value) || isAssignment(value)) return [value];
    if (ts.isArrayLiteralExpression(value))
      return value.elements.flatMap((el) =>
        nestedNames(ts.isSpreadElement(el) ? el.expression : el),
      );
    if (ts.isObjectLiteralExpression(value))
      return value.properties.flatMap((prop) => {
        if (ts.isShorthandPropertyAssignment(prop)) return [prop.name];
        if (ts.isPropertyAssignment(prop)) return nestedNames(prop.initializer);
        if (ts.isSpreadAssignment(prop)) return nestedNames(prop.expression);
        return [];
      });
    return [];
  });
}

/** Recognize the value field, including shorthand. */
function isValueProperty(prop) {
  if (ts.isShorthandPropertyAssignment(prop)) return prop.name.text === 'value';
  return ts.isPropertyAssignment(prop) && staticName(prop.name) === 'value';
}

/** Find stored value fields in object spreads and local props bindings. */
function propsData(expr, ctx, seen) {
  const inner = unwrap(expr);
  return inner ? dataNodes(inner, ctx, true, seen).filter((node) => node !== inner) : [];
}

/** Trace stored returns through local bindings. Only the value field of getValueProps is form data. */
function dataNodes(expr, ctx, valueOnly, seen = new Set()) {
  const inner = unwrap(expr);
  if (!inner) return [];
  const mark = `${valueOnly ? 'p' : 'd'}${inner.pos}:${inner.end}`;
  if (seen.has(mark)) return [];
  seen.add(mark);
  if (isAssignment(inner)) {
    // An assignment can expose data through its target.
    // For example, notify(tmp) may display a title previously assigned to tmp.
    const target = unwrap(inner.left);
    const held = ts.isIdentifier(target) && localRoles(target, ctx, valueOnly);
    return held ? formValues(inner.right).flatMap((v) => dataNodes(v, ctx, valueOnly, seen)) : [];
  }
  if (ts.isIdentifier(inner)) {
    const values = localValues(inner, ctx, valueOnly).flatMap(formValues);
    return values.length ? values.flatMap((v) => dataNodes(v, ctx, valueOnly, seen)) : [inner];
  }
  if (valueOnly && ts.isObjectLiteralExpression(inner))
    return inner.properties.flatMap((prop) => {
      if (ts.isSpreadAssignment(prop))
        return formValues(prop.expression).flatMap((v) => propsData(v, ctx, seen));
      if (!isValueProperty(prop)) return [];
      return ts.isShorthandPropertyAssignment(prop)
        ? dataNodes(prop.name, ctx, false, seen)
        : formValues(prop.initializer).flatMap((v) => dataNodes(v, ctx, false, seen));
    });
  // Continue scanning unresolved props expressions.
  if (valueOnly) return [];
  return [inner, ...nestedNames(inner).flatMap((name) => dataNodes(name, ctx, false, seen))];
}

/** Identify the form callback slot containing a reference. */
function callbackSlot(use) {
  let node = use;
  while (unwrap(node.parent) !== node.parent) node = node.parent;
  const parent = node.parent;
  if (ts.isShorthandPropertyAssignment(parent))
    return DATA_CALLBACK.test(parent.name.text) ? parent.name.text : null;
  if (ts.isPropertyAssignment(parent)) {
    const name = parent.initializer === node ? staticName(parent.name) : null;
    return name !== null && DATA_CALLBACK.test(name) ? name : null;
  }
  const attribute = ts.isJsxExpression(parent) ? parent.parent : null;
  if (!attribute || !ts.isJsxAttribute(attribute) || attribute.initializer !== parent) return null;
  const name = attribute.name.getText();
  return DATA_CALLBACK.test(name) ? name : null;
}

/** Check whether a declaration is exported. */
function isExported(decl) {
  const owner = ts.isVariableDeclaration(decl) ? decl.parent.parent : decl;
  return Boolean(
    ts.canHaveModifiers(owner) &&
    ts.getModifiers(owner)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
  );
}

/** Recognize a const variable with a single identifier. */
function isConstVariable(decl) {
  return (
    ts.isVariableDeclaration(decl) &&
    ts.isIdentifier(decl.name) &&
    Boolean(decl.parent.flags & ts.NodeFlags.Const)
  );
}

/** Follow const aliases and require every use to occupy a compatible form callback slot. */
function onlyFormSlots(decl, name, props, root, seen) {
  if (seen.has(decl)) return true;
  seen.add(decl);
  return bindingUses(decl, name, root).every((use) => {
    const slot = callbackSlot(use);
    if (slot !== null) return (slot === 'getValueProps') === props;
    let node = use;
    while (unwrap(node.parent) !== node.parent) node = node.parent;
    const alias = node.parent;
    return (
      isConstVariable(alias) &&
      alias.initializer === node &&
      !isExported(alias) &&
      onlyFormSlots(alias, alias.name.text, props, root, seen)
    );
  });
}

/** Resolve local callbacks used exclusively in compatible form slots. Exported and shared callbacks can return visible text. */
function referencedCallback(value, props) {
  let id = unwrap(value);
  if (!id || !ts.isIdentifier(id)) return null;
  const root = id.getSourceFile();
  const followed = new Set();
  for (;;) {
    if (!id || !ts.isIdentifier(id)) return null;
    const decl = resolveBinding(id, root);
    if (!decl || followed.has(decl) || isExported(decl)) return null;
    followed.add(decl);
    if (!onlyFormSlots(decl, id.text, props, root, new Set())) return null;
    if (ts.isFunctionDeclaration(decl)) return decl.body ? decl : null;
    if (!isConstVariable(decl)) return null;
    if (isFunction(decl.initializer)) return unwrap(decl.initializer);
    id = unwrap(decl.initializer);
  }
}

/** Propagate the data context through expressions that carry values and resume scanning elsewhere. */
function keepsData(node) {
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    return (
      op === ts.SyntaxKind.AmpersandAmpersandToken ||
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.CommaToken
    );
  }
  return (
    ts.isObjectLiteralExpression(node) ||
    ts.isArrayLiteralExpression(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isShorthandPropertyAssignment(node) ||
    ts.isSpreadAssignment(node) ||
    ts.isSpreadElement(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isConditionalExpression(node)
  );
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
  /** Identify stored callback results while scanning side effects and call arguments for visible text. */
  const dataValues = new Set();
  const collect = (node) => {
    const callback = dataCallback(node, sf);
    if (callback) {
      const props = callback.name === 'getValueProps';
      const ctx = { fn: callback.fn, props };
      for (const value of returnedValues(callback.fn).flatMap(formValues))
        for (const data of dataNodes(value, ctx, props)) dataValues.add(data);
    }
    ts.forEachChild(node, collect);
  };
  // Collect stored values first because callbacks can be declared before use.
  collect(sf);
  const visit = (node, inData = false) => {
    const inDataValue = inData;
    if (ts.isFunctionLike(node) || isCall(node)) inData = false;
    else if (dataValues.has(node)) inData = true;
    else if (inData && !keepsData(node)) inData = false;
    // Functions inside form data may themselves return stored data.
    // Continue scanning their bodies for visible text such as notification titles.
    if (inDataValue && ts.isFunctionLike(node) && node.body) {
      const ctx = { fn: node, props: false };
      for (const value of returnedValues(node).flatMap(formValues))
        for (const data of dataNodes(value, ctx, false)) dataValues.add(data);
    }
    const next = (child) => visit(child, inData);
    if (
      (inData && ts.isPropertyAssignment(node)) ||
      (inDataValue && ts.isMethodDeclaration(node))
    ) {
      ts.forEachChild(node, next);
      return;
    }
    if (ts.isJsxText(node)) {
      const text = node.text.trim();
      if (hasLetter(text)) add(node, text.replace(/\s+/g, ' '));
    } else if (ts.isJsxAttribute(node)) {
      const init = node.initializer;
      const name = node.name.getText(sf);
      const value = init && ts.isJsxExpression(init) ? init.expression : init;
      if (isTextName(name)) addValue(value);
      else if (isFunction(value) && !NON_TEXT_CALLBACK.test(name)) addValue(value);
    } else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) {
      addParts(node.expression);
    } else if (ts.isPropertyAssignment(node)) {
      const name = staticName(node.name);
      if (
        name !== null &&
        (TEXT_PROPERTIES.has(name) || (RENDER_PROPERTIES.has(name) && isFunction(node.initializer)))
      )
        addValue(node.initializer);
    } else if (
      ts.isMethodDeclaration(node) &&
      node.body &&
      ts.isObjectLiteralExpression(node.parent)
    ) {
      const name = staticName(node.name);
      if (name !== null && (TEXT_PROPERTIES.has(name) || RENDER_PROPERTIES.has(name)))
        addAll(returnedParts(node));
    } else if ((ts.isBindingElement(node) || ts.isParameter(node)) && node.initializer) {
      const name = defaultedName(node);
      if (name && isTextName(name)) addParts(node.initializer);
    }
    ts.forEachChild(node, next);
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
