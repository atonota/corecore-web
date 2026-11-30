/**
 * TS ve JS kaynağındaki satır içi köşe değerlerini sözdizimi ağacıyla tarar.
 * Bu dosya yalnız testlerde ve denetimde yüklenir. Uygulama paketine girmez, çünkü TypeScript derleyicisini çeker.
 */
import ts from 'typescript';

import { isLadderRadius, radiusViolations } from './radius.ts';

const BORDER_NAME = /^border\w*Radius\w*$/;
const VARIABLE_NAME = /^--(?:[\w-]*radius[\w-]*|r-[\w-]+)$/;

/** Özellik adının yazıldığı hâli ile adın kendisini döndürür. Hesaplanan ad taranmaz. */
function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name)) return BORDER_NAME.test(name.text) ? name.text : undefined;
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return BORDER_NAME.test(name.text) || VARIABLE_NAME.test(name.text) ? name.text : undefined;
  }
  return undefined;
}

/**
 * Değeri değiştirmeyen sarmalayıcıları açar: parantez, `as`, `<T>x`, `satisfies` ve `!`.
 * İç içe yazımlar da açılır.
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

/** Sonucu sayı ya da metin olmayan işleçler. Örnek: `size > 10`. Bu işleçlerin yaprakları köşe değeri değildir. */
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

/** Sabit ikili işleçler. Hesabı JavaScript yapar: `'5' * 2` sonucu 10, `'1' + 2` sonucu '12' olur. */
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
 * Yalnız yazılı sabitlerden oluşan ifadenin sonucunu JavaScript kuralıyla hesaplar.
 * Örnek: `4 + 5` 9, `'5' * 2` 10, `10 + 'px'` '10px', `${10}px` '10px', `-'-10'` 10 olur.
 * Bir ad varsa ya da işleç tanınmıyorsa `undefined` döner. Bu durumda yaprak tarama kuralı sürer.
 */
function constantValue(node: ts.Expression): Constant | undefined {
  const value = unwrap(node);
  if (ts.isNumericLiteral(value)) return Number(value.text);
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text;
  if (value.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (value.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isTemplateExpression(value)) {
    let text = value.head.text;
    for (const span of value.templateSpans) {
      const part = constantValue(span.expression);
      if (part === undefined) return undefined;
      text += String(part) + span.literal.text;
    }
    return text;
  }
  if (ts.isPrefixUnaryExpression(value)) {
    const operator = UNARY_OPERATORS.get(value.operator);
    const operand = operator && constantValue(value.operand);
    return operator === undefined || operand === undefined ? undefined : operator(operand);
  }
  if (!ts.isBinaryExpression(value)) return undefined;
  const operator = BINARY_OPERATORS.get(value.operatorToken.kind);
  const left = constantValue(value.left);
  const right = constantValue(value.right);
  if (operator === undefined || left === undefined || right === undefined) return undefined;
  return operator(left, right);
}

/** Yalnız yazılı sayılardan oluşan hesabı çözer. Örnek: `4 + 5` 9 olur. Bir ad ya da metin varsa `undefined` döner. */
function constantNumber(node: ts.Expression): number | undefined {
  const value = constantValue(node);
  return typeof value === 'number' ? value : undefined;
}

/** Şablon metnindeki `px` sayılarını denetler. Örnek: `${size}px 10px` içinde 10 izinsizdir. */
function isAllowedTemplateText(text: string): boolean {
  return [...text.matchAll(/(\d*\.?\d+(?:e[+-]?\d+)?)px/gi)].every((m) => isLadderRadius(Number(m[1])));
}

/**
 * Değerin içinde ulaşılabilen her sayı ve metin yaprağını denetler. Bir yaprak izinsizse değer izinsizdir.
 * Örnek: `radius ?? 10`, `on && 10`, `(a, 10)` ve `compact ? 5 : 10` reddedilir.
 * Ad, özellik ve çağrı sonucu taranmaz: değeri tema ve değişken testleri denetler.
 * Tanınmayan ifade türünde bütün alt öğeler taranır. Bilinmeyen tür sessizce geçmez.
 */
function isAllowedValue(node: ts.Node): boolean {
  if (ts.isTypeNode(node)) return true;
  const value = ts.isExpression(node) ? unwrap(node) : node;
  if (ts.isExpression(value)) {
    // Sabitlerden oluşan ifadenin sonucu denetlenir. Örnek: `10 + 'px'` sonucu '10px' olur ve reddedilir.
    const folded = constantValue(value);
    if (typeof folded === 'boolean') return true;
    if (typeof folded === 'number' && Number.isFinite(folded)) return isLadderRadius(folded);
    if (typeof folded === 'string') return radiusViolations(folded).length === 0;
  }
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return radiusViolations(value.text).length === 0;
  }
  if (ts.isTemplateExpression(value)) {
    return (
      isAllowedTemplateText(value.head.text) &&
      value.templateSpans.every((span) => isAllowedTemplateText(span.literal.text) && isAllowedValue(span.expression))
    );
  }
  // Koşul kapalıyken de bir dal çalışır. Bu yüzden iki dal da denetlenir. Koşulun kendisi köşe değeri değildir.
  if (ts.isConditionalExpression(value)) return isAllowedValue(value.whenTrue) && isAllowedValue(value.whenFalse);
  if (ts.isBinaryExpression(value) && BOOLEAN_RESULT.has(value.operatorToken.kind)) return true;
  // Hesapta bir ad varsa sonuç addan gelir. Sabit işlenen köşe değeri değildir, metin işlenendeki `px` sayısı denetlenir.
  // Örnek: `height / 2` ve `size + 'px'` geçer. `(radius ?? 10) * 1` ve `size + '10px'` geçmez.
  if (ts.isBinaryExpression(value) && ARITHMETIC.has(value.operatorToken.kind)) {
    return [value.left, value.right].every((side) => {
      const operand = unwrap(side);
      if (constantNumber(operand) !== undefined) return true;
      if (ts.isStringLiteral(operand) || ts.isNoSubstitutionTemplateLiteral(operand)) {
        return isAllowedTemplateText(operand.text);
      }
      return isAllowedValue(operand);
    });
  }
  if (ts.isIdentifier(value) || ts.isPrivateIdentifier(value) || value.kind === ts.SyntaxKind.ThisKeyword) return true;
  // Özellik, öğe ve çağrıda yalnız sol taraf taranır. Örnek: `steps[10]` ve `theme.radius(10)` geçer, `[10][0]` geçmez.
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
 * Bir TS ya da JS kaynağındaki izinsiz satır içi köşe değerlerini döndürür.
 * Ayrıştırıcı dili dosya adından seçer. `.ts`, `.mts` ve `.cts` dosyasında `<T>` JSX etiketi sayılmaz.
 * Yalnız nesne özelliği taranır. Yorum, metin ve JSX metni özellik sayılmaz.
 * Örnek: `style={{ borderRadius: 10 }}`. Değer bir addan gelirse satır geçer.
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

/** Köşe taramasına giren kaynak dosyalar. */
export function isScannedSource(name: string): boolean {
  return /\.[cm]?[jt]sx?$/.test(name) && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(name) && !/\.d\.[cm]?ts$/.test(name);
}
