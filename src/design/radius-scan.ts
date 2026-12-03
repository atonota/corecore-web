/**
 * Scans inline corner values in TS and JS source using the syntax tree.
 * This file loads only in tests and checks. It stays out of the app bundle
 * because it pulls in the TypeScript compiler.
 */
import ts from 'typescript';

import { isLadderRadius, radiusViolations } from './radius.ts';

const BORDER_NAME = /^border\w*Radius\w*$/;
/** CSS spelling. Example: `border-top-left-radius`. Seen in quoted or computed keys. */
const BORDER_KEBAB = /^border(?:-[a-z]+)*-radius$/i;
const VARIABLE_NAME = /^--(?:[\w-]*radius[\w-]*|r-[\w-]+)$/;

function isRadiusKey(text: string): boolean {
  return BORDER_NAME.test(text) || BORDER_KEBAB.test(text) || VARIABLE_NAME.test(text);
}

/**
 * Returns the property name as written, which is the name itself.
 * A constant key in square brackets is resolved too. Example: `['borderRadius']`, `` [`border${'Radius'}`] ``.
 * If the key depends on a condition, all possible names are checked. A key that cannot be computed is not scanned.
 */
function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name)) return BORDER_NAME.test(name.text) ? name.text : undefined;
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return isRadiusKey(name.text) ? name.text : undefined;
  }
  if (ts.isComputedPropertyName(name)) {
    // If one possible key is a corner name, the value is checked.
    // Example: `[compact ? 'borderRadius' : 'padding']`.
    const keys = possibleValues(name.expression) ?? [];
    const radiusKey = keys.find((key) => typeof key === 'string' && isRadiusKey(key));
    return typeof radiusKey === 'string' ? radiusKey : undefined;
  }
  return undefined;
}

/**
 * Unwraps wrappers that do not change the value: parentheses, `as`, `<T>x`, `satisfies` and `!`.
 * Nested wrappers are unwrapped too.
 */
function unwrap(node: ts.Expression): ts.Expression {
  let value = node;
  while (
    ts.isParenthesizedExpression(value) ||
    ts.isAsExpression(value) ||
    ts.isTypeAssertionExpression(value) ||
    ts.isSatisfiesExpression(value) ||
    ts.isNonNullExpression(value)
  ) {
    value = value.expression;
  }
  return value;
}

const ARITHMETIC = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
]);

/** Operators whose result is not a number or string. Example: `size > 10`. Their leaves are not corner values. */
const BOOLEAN_RESULT = new Set([
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.InstanceOfKeyword,
  ts.SyntaxKind.InKeyword,
]);

type Constant = number | string | boolean;

/** Constant binary operators. JavaScript does the maths: `'5' * 2` gives 10, `'1' + 2` gives '12'. */
const BINARY_OPERATORS = new Map<ts.SyntaxKind, (a: Constant, b: Constant) => Constant>([
  [ts.SyntaxKind.PlusToken, (a, b) => (a as number) + (b as number)],
  [ts.SyntaxKind.MinusToken, (a, b) => (a as number) - (b as number)],
  [ts.SyntaxKind.AsteriskToken, (a, b) => (a as number) * (b as number)],
  [ts.SyntaxKind.SlashToken, (a, b) => (a as number) / (b as number)],
  [ts.SyntaxKind.PercentToken, (a, b) => (a as number) % (b as number)],
  [ts.SyntaxKind.AsteriskAsteriskToken, (a, b) => (a as number) ** (b as number)],
  [ts.SyntaxKind.BarToken, (a, b) => (a as number) | (b as number)],
  [ts.SyntaxKind.AmpersandToken, (a, b) => (a as number) & (b as number)],
  [ts.SyntaxKind.CaretToken, (a, b) => (a as number) ^ (b as number)],
  [ts.SyntaxKind.LessThanLessThanToken, (a, b) => (a as number) << (b as number)],
  [ts.SyntaxKind.GreaterThanGreaterThanToken, (a, b) => (a as number) >> (b as number)],
  [ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken, (a, b) => (a as number) >>> (b as number)],
]);

const UNARY_OPERATORS = new Map<ts.SyntaxKind, (a: Constant) => Constant>([
  [ts.SyntaxKind.PlusToken, (a) => +(a as number)],
  [ts.SyntaxKind.MinusToken, (a) => -(a as number)],
  [ts.SyntaxKind.TildeToken, (a) => ~(a as number)],
  [ts.SyntaxKind.ExclamationToken, (a) => !a],
]);

/**
 * A possible result. It is either a constant or a node whose value is unknown.
 * An unknown node is a name, a call or an unrecognised expression. Example: `count`, `theme.radius`, `height / 2`.
 * An unknown node is scanned leaf by leaf, only within itself. A constant that only decides a condition is not a result.
 */
type Possible = Constant | ts.Node | PartialText;

/**
 * A string that is partly unknown. Each unknown part is replaced by the `HOLE` marker.
 * Example: `${size}px 10%` becomes `HOLE` + `px 10%`. `holes` are the nodes of the unknown parts.
 */
interface PartialText {
  text: string;
  holes: ts.Node[];
}

/** Placeholder for an unknown part. If constant source text contains this marker, it becomes `?`. */
const HOLE = '\uE000';

function isConstant(value: Possible): value is Constant {
  return typeof value !== 'object';
}

function isPartialText(value: Possible): value is PartialText {
  return typeof value === 'object' && 'holes' in value;
}

function fixedText(text: string): string {
  return text.replaceAll(HOLE, '?');
}

function asPartialText(value: Possible): PartialText {
  if (isConstant(value)) return { text: fixedText(String(value)), holes: [] };
  return isPartialText(value) ? value : { text: HOLE, holes: [value] };
}

function joinText(...parts: Possible[]): PartialText {
  const texts = parts.map(asPartialText);
  return { text: texts.map((part) => part.text).join(''), holes: texts.flatMap((part) => part.holes) };
}

/** Is this surely string concatenation? With `+`, if one side is a string the result is a string. Example: `size + 'px'`. */
function isText(value: Possible): boolean {
  return typeof value === 'string' || isPartialText(value);
}

/** If an expression has more possible results than this, evaluation stops and the leaf scan rule applies. */
const MAX_COMBINATIONS = 64;

function unique(values: Possible[]): Possible[] | undefined {
  const set = [...new Set(values)];
  return set.length > MAX_COMBINATIONS ? undefined : set;
}

/**
 * Computes every result the expression can have, using JavaScript rules.
 * Both branches of a condition, and both sides of `??`, `||` and `&&`, are possible results.
 * Example: `(a ? 3 : 5) * 2` gives 6 and 10. `4 + 5` gives 9, `'5' * 2` 10, `10 + 'px'` '10px'.
 * A name or unrecognised expression returns its own node. Returns `undefined` if there are more than 64 results.
 */
function possibleValues(node: ts.Expression): Possible[] | undefined {
  const value = unwrap(node);
  if (ts.isNumericLiteral(value)) return [Number(value.text)];
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return [value.text];
  if (value.kind === ts.SyntaxKind.TrueKeyword) return [true];
  if (value.kind === ts.SyntaxKind.FalseKeyword) return [false];
  if (ts.isConditionalExpression(value)) {
    const whenTrue = possibleValues(value.whenTrue);
    const whenFalse = possibleValues(value.whenFalse);
    return whenTrue && whenFalse ? unique([...whenTrue, ...whenFalse]) : undefined;
  }
  if (ts.isTemplateExpression(value)) {
    let texts: Possible[] = [value.head.text];
    for (const span of value.templateSpans) {
      const parts = possibleValues(span.expression);
      if (parts === undefined) return undefined;
      const next: Possible[] = [];
      for (const text of texts) {
        for (const part of parts) {
          // The unknown part joins as a placeholder, so the string's constant values are checked too.
          next.push(
            isConstant(text) && isConstant(part)
              ? text + String(part) + span.literal.text
              : joinText(text, part, span.literal.text),
          );
        }
      }
      const merged = unique(next);
      if (merged === undefined) return undefined;
      texts = merged;
    }
    return texts;
  }
  if (ts.isPrefixUnaryExpression(value)) {
    const operator = UNARY_OPERATORS.get(value.operator);
    const operands = operator && possibleValues(value.operand);
    if (operator === undefined || operands === undefined) return [value];
    return unique(operands.map((operand) => (isConstant(operand) ? operator(operand) : value)));
  }
  if (!ts.isBinaryExpression(value)) return [value];
  const kind = value.operatorToken.kind;
  const left = possibleValues(value.left);
  const right = possibleValues(value.right);
  if (left === undefined || right === undefined) return undefined;
  if (
    kind === ts.SyntaxKind.QuestionQuestionToken ||
    kind === ts.SyntaxKind.BarBarToken ||
    kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    // Short circuit: the result is computed separately for each possible left value.
    // If the left value is unknown, the result is either the left value itself or the right side.
    // Example: `(count ?? 10) && theme.radius` gives `count` or `theme.radius`. 10 only decides the condition.
    const results: Possible[] = [];
    for (const a of left) {
      if (!isConstant(a)) results.push(a, ...right);
      else if (kind === ts.SyntaxKind.QuestionQuestionToken) results.push(a);
      else if (kind === ts.SyntaxKind.BarBarToken) results.push(...(a ? [a] : right));
      else results.push(...(a ? right : [a]));
    }
    return unique(results);
  }
  if (kind === ts.SyntaxKind.CommaToken) return right;
  const operator = BINARY_OPERATORS.get(kind);
  if (operator === undefined) return [value];
  const results: Possible[] = [];
  for (const a of left) {
    for (const b of right) {
      if (isConstant(a) && isConstant(b)) results.push(operator(a, b));
      // If one side is a string, `+` concatenates. Example: `size + 'px 10%'` gives `HOLE` + `px 10%`.
      else if (kind === ts.SyntaxKind.PlusToken && (isText(a) || isText(b))) results.push(joinText(a, b));
      else results.push(value);
    }
  }
  return unique(results);
}

/** Returns the single constant result, if any. Example: `4 + 5` gives 9. Returns `undefined` for a name, condition or choice. */
function constantValue(node: ts.Expression): Constant | undefined {
  const values = possibleValues(node);
  const [first] = values ?? [];
  return values?.length === 1 && first !== undefined && isConstant(first) ? first : undefined;
}

/** Resolves maths made only of literal numbers. Example: `4 + 5` gives 9. Returns `undefined` for a name or string. */
function constantNumber(node: ts.Expression): number | undefined {
  const value = constantValue(node);
  return typeof value === 'number' ? value : undefined;
}

/** Checks the `px` numbers in a string. Example: in `'10px' * size`, 10 is not allowed. */
function isAllowedPxText(text: string): boolean {
  return [...text.matchAll(/(\d*\.?\d+(?:e[+-]?\d+)?)px/gi)].every((m) => isLadderRadius(Number(m[1])));
}

/** A number with a unit. A number inside a name does not count. Example: `2xl` in `--r-2xl` is not one. */
const UNIT_NUMBER = /(?<![A-Za-z_][\w-]*)(\d*\.?\d+(?:e[+-]?\d+)?)([a-z%]+)/gi;
const HOLE_BESIDE_DIGIT = new RegExp(`[\\d.]${HOLE}|${HOLE}[\\d.]`);
/** A unit right after the placeholder. A placeholder inside a name is not a number. Example: `var(--HOLE-radius)`. */
const HOLE_UNIT = new RegExp(`(?<![A-Za-z_][\\w-]*|--[\\w-]*)${HOLE}([a-z%]+)`, 'gi');

/**
 * Checks a value that touches the placeholder. Its size is unknown, so the constant part is checked.
 * Every constant number with a unit must be `px` and come from the steps. Example: `calc(HOLEpx + 1em)` is not allowed.
 * A digit next to the placeholder is not allowed, because the number's size is unknown. Example: `HOLE0px`.
 * A unit next to the placeholder may only be `px`. An unknown number in another unit cannot be checked against the steps.
 * Example: `HOLEpx` passes. `HOLErem`, `HOLEem` and `HOLE%` are not allowed.
 */
function isAllowedHolePart(part: string): boolean {
  if (HOLE_BESIDE_DIGIT.test(part)) return false;
  if ([...part.matchAll(HOLE_UNIT)].some((m) => !/^px$/i.test(m[1] ?? ''))) return false;
  return [...part.matchAll(UNIT_NUMBER)].every((m) => /^px$/i.test(m[2] ?? '') && isLadderRadius(Number(m[1])));
}

/**
 * Checks a partly unknown string with the plain string rule.
 * The string is split into values on whitespace and `/`. A value that does not touch the placeholder is fully constant.
 * A fully constant value follows the plain string rule. Example: in `HOLEpx 10%`, `10%` is not allowed; `HOLEpx 5px` passes.
 */
function isAllowedPartialText(text: string): boolean {
  return radiusViolations(text).every((part) => part.includes(HOLE) && isAllowedHolePart(part));
}

/**
 * Checks every reachable number and string leaf in the value. If one leaf is not allowed, the value is not allowed.
 * Example: `radius ?? 10`, `on && 10`, `(a, 10)` and `compact ? 5 : 10` are rejected.
 * Names, properties and call results are not scanned. Theme and variable tests check their values.
 * For an unrecognised expression kind, all children are scanned. An unknown kind does not pass silently.
 */
function isAllowedValue(node: ts.Node): boolean {
  if (ts.isTypeNode(node)) return true;
  const value = ts.isExpression(node) ? unwrap(node) : node;
  if (!ts.isExpression(value)) return isAllowedLeaves(value);
  // Every possible result is checked. Example: `(a ? 3 : 5) * 2` gives 6 and 10, and both are rejected.
  // An unknown result is scanned only in its own node. Example: `(count ?? 10) && theme.radius` passes.
  const possible = possibleValues(value);
  if (possible === undefined) return isAllowedLeaves(value);
  return possible.every((result) => {
    if (isPartialText(result)) return isAllowedPartialText(result.text) && result.holes.every(isAllowedLeaves);
    if (!isConstant(result)) return isAllowedLeaves(result);
    if (typeof result === 'boolean') return true;
    if (typeof result === 'number') return !Number.isFinite(result) || isLadderRadius(result);
    return radiusViolations(result).length === 0;
  });
}

/**
 * Checks the number and string leaves of a node whose value is unknown.
 * Sub-expressions are checked with `isAllowedValue` again. A child is always smaller, so the scan ends.
 */
function isAllowedLeaves(value: ts.Node): boolean {
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return radiusViolations(value.text).length === 0;
  }
  if (ts.isTemplateExpression(value)) {
    // We get here when the result count exceeds the limit. Every slot is unknown; constants are still checked.
    const text = value.templateSpans.reduce(
      (all, span) => all + HOLE + fixedText(span.literal.text),
      fixedText(value.head.text),
    );
    return isAllowedPartialText(text) && value.templateSpans.every((span) => isAllowedValue(span.expression));
  }
  // One branch runs even when the condition is false, so both branches are checked.
  // The condition itself is not a corner value.
  if (ts.isConditionalExpression(value)) return isAllowedValue(value.whenTrue) && isAllowedValue(value.whenFalse);
  if (ts.isBinaryExpression(value) && BOOLEAN_RESULT.has(value.operatorToken.kind)) return true;
  // If the maths contains a name, the result comes from that name. A constant operand is not a corner value.
  // The `px` number in a string operand is checked.
  // Example: `height / 2` and `size + 'px'` pass. `(radius ?? 10) * 1` and `size + '10px'` fail.
  if (ts.isBinaryExpression(value) && ARITHMETIC.has(value.operatorToken.kind)) {
    const plus = value.operatorToken.kind === ts.SyntaxKind.PlusToken;
    return [value.left, value.right].every((side, index) => {
      const operand = unwrap(side);
      if (constantNumber(operand) !== undefined) return true;
      if (ts.isStringLiteral(operand) || ts.isNoSubstitutionTemplateLiteral(operand)) {
        if (!plus) return isAllowedPxText(operand.text);
        // `+` concatenates. The other side counts as unknown; the string's constants are checked.
        const text = fixedText(operand.text);
        return isAllowedPartialText(index === 0 ? text + HOLE : HOLE + text);
      }
      return isAllowedValue(operand);
    });
  }
  if (ts.isIdentifier(value) || ts.isPrivateIdentifier(value) || value.kind === ts.SyntaxKind.ThisKeyword) return true;
  // For property, element and call, only the left side is scanned.
  // Example: `steps[10]` and `theme.radius(10)` pass, `[10][0]` fails.
  if (ts.isPropertyAccessExpression(value) || ts.isElementAccessExpression(value)) {
    return isAllowedValue(value.expression);
  }
  if (ts.isCallExpression(value) || ts.isNewExpression(value)) return isAllowedValue(value.expression);
  let allowed = true;
  ts.forEachChild(value, (child) => {
    if (allowed && !isAllowedValue(child)) allowed = false;
  });
  return allowed;
}

/**
 * Returns disallowed inline corner values in TS or JS source.
 * The parser picks the language from the file name. In `.ts`, `.mts` and `.cts` files `<T>` is not a JSX tag.
 * Only object properties are scanned. Comments, strings and JSX text are not properties.
 * Example: `style={{ borderRadius: 10 }}`. If the value comes from a name, the line passes.
 */
export function inlineRadiusViolations(source: string, fileName = 'x.tsx'): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && propertyName(node.name) !== undefined && !isAllowedValue(node.initializer)) {
      found.push(`${node.name.getText(file)}: ${node.initializer.getText(file)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Source files included in the corner scan. */
export function isScannedSource(name: string): boolean {
  return /\.[cm]?[jt]sx?$/.test(name) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(name) && !/\.d\.[cm]?ts$/.test(name);
}
