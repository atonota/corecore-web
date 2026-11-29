import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const ladder = new Set([0, 3, 5, 7, 9, 13, 17, 21, 25, 29]);
const radiusKey = (key) => /radius/i.test(key) || /^--r-/.test(key);
/** `borderRadius`, `borderRadiusLG`, `borderTopLeftRadius`, `border-radius` and logical corners. */
const cornerProperty = (key) => /^border.*Radius/.test(key) || /^border-(?:.+-)?radius$/i.test(key);
/** A radius token map: `radius`, `radii`, `cardRadius`, `radiusTokens`. Not `radiusBox`. */
const radiusTokenMap = (name) =>
  /^(?:radius|radii)(?:Tokens?|Scale|Steps|Map)?$/i.test(name) ||
  /(?:Radius|Radii)(?:Tokens?|Scale|Steps|Map)?$/.test(name);
const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Computed geometry is not an authored corner. Blank out `calc()`, `min()`, `max()` and `clamp()`. */
function withoutMath(value) {
  let out = '';
  let index = 0;
  for (const match of value.matchAll(/(?<![\w-])(?:calc|min|max|clamp)\(/gi)) {
    if (match.index < index) continue;
    let depth = 1;
    let end = match.index + match[0].length;
    while (end < value.length && depth > 0) {
      if (value[end] === '(') depth += 1;
      else if (value[end] === ')') depth -= 1;
      end += 1;
    }
    out += `${value.slice(index, match.index)} `;
    index = end;
  }
  return out + value.slice(index);
}

/** Inspect authored literals only. Geometry expressions are not evaluated. */
export function findRadiusViolations(source, file) {
  const violations = [];
  const report = (value, line, key) => violations.push({ file, line, reason: `${key}: ${value}` });
  const check = (value, line, key) => {
    // The guideline's geometry constants are not authored component radii.
    if (
      (key === '--r-bind' && value.trim() === '16px') ||
      (key === '--r-floor' && value.trim() === '2px')
    )
      return;
    // Any unit is read, in any letter case. Only `px` on a ladder step and `%` are valid.
    for (const match of withoutMath(value).matchAll(
      /(?<![\w-])(-?\d*\.?\d+)([a-z]+|%)?(?![\w.%])/gi,
    )) {
      const [, number, unit] = match;
      if (unit === '%') continue;
      if ((unit && unit.toLowerCase() !== 'px') || !ladder.has(Number(number)))
        report(match[0], line, key);
    }
  };
  const css = (text, baseLine = 1) => {
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
    for (const match of clean.matchAll(/(?:^|[;{}])\s*([\w-]+)\s*:\s*([^;{}]+)/dg)) {
      if (!radiusKey(match[1])) continue;
      // The line is the property's own line, not the line of the `;` before it.
      check(match[2], baseLine + lineAt(clean, match.indices[1][0]) - 1, match[1]);
    }
  };
  if (extname(file) === '.css') css(source);
  else if (extname(file) === '.json') {
    const walk = (value, path = '', radiusContext = false) => {
      if (typeof value === 'number' && radiusContext && !ladder.has(value)) report(value, 1, path);
      else if (typeof value === 'string') {
        if (value.includes('{')) css(value);
        else if (radiusContext) check(value, 1, path);
      } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          // Prose is not a declaration. Numeric radius fields and token maps are.
          if (['decision', 'rule', 'locked'].includes(key)) continue;
          walk(child, path ? `${path}.${key}` : key, radiusContext || radiusKey(key));
        }
      }
    };
    walk(JSON.parse(source));
  } else {
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const lineOf = (node) => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
    const unquote = (text) => text.replace(/^['"`]|['"`]$/g, '');
    /** `Object.freeze({ card: 5 })` is still an authored map. Any other call is computed geometry. */
    const computes = (node) =>
      ts.isFunctionLike(node) ||
      ts.isNewExpression(node) ||
      (ts.isCallExpression(node) && node.expression.getText(ast) !== 'Object.freeze');
    const inRadiusTokens = (node) => {
      for (let parent = node.parent; parent; parent = parent.parent) {
        // `outerRadius([{ r: 5, dx: 24, dy: 24 }])` takes geometry, not corners. Stay out of it.
        if (computes(parent)) return false;
        if (
          (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) &&
          radiusTokenMap(unquote(parent.name.getText(ast)))
        )
          return true;
      }
      return false;
    };
    /**
     * Check every literal the expression can evaluate to: both branches of a condition, the
     * fallback of `??` and `||`, and values behind `as`, `satisfies`, `!` or parentheses.
     * Arithmetic and calls are computed geometry and stay out of scope.
     */
    const checkValue = (value, key) => {
      if (
        ts.isParenthesizedExpression(value) ||
        ts.isAsExpression(value) ||
        ts.isSatisfiesExpression(value) ||
        ts.isNonNullExpression(value) ||
        ts.isTypeAssertionExpression(value)
      )
        checkValue(value.expression, key);
      else if (ts.isConditionalExpression(value)) {
        checkValue(value.whenTrue, key);
        checkValue(value.whenFalse, key);
      } else if (
        ts.isBinaryExpression(value) &&
        [
          ts.SyntaxKind.BarBarToken,
          ts.SyntaxKind.QuestionQuestionToken,
          ts.SyntaxKind.AmpersandAmpersandToken,
        ].includes(value.operatorToken.kind)
      ) {
        checkValue(value.left, key);
        checkValue(value.right, key);
      } else if (ts.isArrayLiteralExpression(value)) {
        for (const element of value.elements) checkValue(element, key);
      } else if (ts.isNumericLiteral(value) || ts.isStringLiteralLike(value))
        check(value.text, lineOf(value), key);
      else if (ts.isPrefixUnaryExpression(value) && ts.isNumericLiteral(value.operand))
        check(value.getText(ast), lineOf(value), key);
      else if (ts.isTemplateExpression(value)) {
        // `10px ${x}` keeps an authored literal. `${size}px` has none.
        const text = [value.head, ...value.templateSpans.map((span) => span.literal)]
          .map((part) => part.text)
          .join(' ');
        check(text, lineOf(value), key);
      }
    };
    const visit = (node) => {
      if (ts.isPropertyAssignment(node)) {
        const key = unquote(node.name.getText(ast));
        if (cornerProperty(key) || (key.startsWith('--') && radiusKey(key)) || inRadiusTokens(node))
          checkValue(node.initializer, key);
      }
      // `el.style.borderRadius = '10px'` and `el.style['borderRadius'] = 10`.
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        const target = node.left;
        const key = ts.isPropertyAccessExpression(target)
          ? target.name.text
          : ts.isElementAccessExpression(target) &&
              ts.isStringLiteralLike(target.argumentExpression)
            ? target.argumentExpression.text
            : '';
        if (cornerProperty(key) || (key.startsWith('--') && radiusKey(key)))
          checkValue(node.right, key);
      }
      // `el.style.setProperty('border-radius', '10px')`.
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'setProperty' &&
        node.arguments.length >= 2 &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        const key = node.arguments[0].text;
        if (cornerProperty(key) || (key.startsWith('--') && radiusKey(key)))
          checkValue(node.arguments[1], key);
      }
      // Generated design CSS can live in template literals rather than .css files.
      if (
        (ts.isStringLiteral(node) && node.text.includes('{')) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      ) {
        css(node.text, lineOf(node));
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  return violations;
}

export function checkRadiusFiles(root) {
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (
        [
          'node_modules',
          'dist',
          '.git',
          '.serena',
          '.pane',
          'test-results',
          'playwright-report',
        ].includes(entry.name)
      )
        continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        const name = relative(root, path);
        if (
          name.endsWith('.css') ||
          (/^src\/.*\.[cm]?[jt]sx?$/.test(name) && !/\.(?:test|spec)\./.test(name)) ||
          name === 'design/source/control-size-config.json'
        )
          files.push(path);
      }
    }
  };
  walk(root);
  return files.flatMap((file) =>
    findRadiusViolations(readFileSync(file, 'utf8'), relative(root, file)),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const violations = checkRadiusFiles(resolve(process.argv[2] ?? '.'));
  for (const { file, line, reason } of violations) {
    const location = extname(file) === '.json' ? file : `${file}:${line}`;
    console.error(`${location}: ${reason}`);
  }
  if (violations.length) process.exitCode = 1;
  else console.log('Radius gate passed.');
}
