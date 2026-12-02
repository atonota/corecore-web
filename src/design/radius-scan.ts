/**
 * TS ve JS kaynağındaki satır içi köşe değerlerini sözdizimi ağacıyla tarar.
 * Bu dosya yalnız testlerde ve denetimde yüklenir. Uygulama paketine girmez, çünkü TypeScript derleyicisini çeker.
 */
import ts from 'typescript';

import { isLadderRadius, radiusViolations } from './radius.ts';

const BORDER_NAME = /^border\w*Radius\w*$/;
/** CSS yazımı. Örnek: `border-top-left-radius`. Tırnaklı ya da hesaplanan anahtarda görülür. */
const BORDER_KEBAB = /^border(?:-[a-z]+)*-radius$/i;
const VARIABLE_NAME = /^--(?:[\w-]*radius[\w-]*|r-[\w-]+)$/;

function isRadiusKey(text: string): boolean {
  return BORDER_NAME.test(text) || BORDER_KEBAB.test(text) || VARIABLE_NAME.test(text);
}

/**
 * Özellik adının yazıldığı hâli ile adın kendisini döndürür.
 * Köşeli parantez içindeki sabit anahtar da çözülür. Örnek: `['borderRadius']`, `` [`border${'Radius'}`] ``.
 * Anahtar koşula bağlıysa bütün olası adlara bakılır. Hesaplanamayan anahtar taranmaz.
 */
function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name)) return BORDER_NAME.test(name.text) ? name.text : undefined;
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return isRadiusKey(name.text) ? name.text : undefined;
  }
  if (ts.isComputedPropertyName(name)) {
    // Anahtarın olası sonuçlarından biri köşe adıysa değer denetlenir. Örnek: `[compact ? 'borderRadius' : 'padding']`.
    const keys = possibleValues(name.expression) ?? [];
    const radiusKey = keys.find((key) => typeof key === 'string' && isRadiusKey(key));
    return typeof radiusKey === 'string' ? radiusKey : undefined;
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
 * Olası bir sonuç. Sonuç ya bir sabittir ya da değeri bilinmeyen bir düğümdür.
 * Bilinmeyen düğüm bir ad, çağrı ya da tanınmayan ifadedir. Örnek: `count`, `theme.radius`, `height / 2`.
 * Bilinmeyen düğüm yalnız kendi içinde yaprak yaprak taranır. Koşulu belirleyen sabit sonuç sayılmaz.
 */
type Possible = Constant | ts.Node | PartialText;

/**
 * Bir kısmı bilinmeyen metin. Bilinmeyen her parçanın yerinde `HOLE` işareti durur.
 * Örnek: `${size}px 10%` metni `HOLE` + `px 10%` olur. `holes` bilinmeyen parçaların düğümleridir.
 */
interface PartialText {
  text: string;
  holes: ts.Node[];
}

/** Bilinmeyen parçanın yer tutucusu. Kaynaktaki sabit metinde bu işaret geçerse `?` ile değişir. */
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

/** Metin birleşimi kesin mi? `+` işlecinde bir taraf metinse sonuç metindir. Örnek: `size + 'px'`. */
function isText(value: Possible): boolean {
  return typeof value === 'string' || isPartialText(value);
}

/** Bir ifadenin olası sonuç sayısı bunu aşarsa hesap bırakılır ve yaprak tarama kuralı sürer. */
const MAX_COMBINATIONS = 64;

function unique(values: Possible[]): Possible[] | undefined {
  const set = [...new Set(values)];
  return set.length > MAX_COMBINATIONS ? undefined : set;
}

/**
 * İfadenin alabileceği bütün sonuçları JavaScript kuralıyla hesaplar.
 * Koşulda iki dal da, `??`, `||` ve `&&` işleçlerinde iki taraf da olası sonuçtur.
 * Örnek: `(a ? 3 : 5) * 2` sonucu 6 ve 10 olur. `4 + 5` 9, `'5' * 2` 10, `10 + 'px'` '10px' olur.
 * Bir ad ya da tanınmayan ifade kendi düğümüyle döner. Olası sonuç sayısı 64'ü aşarsa `undefined` döner.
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
          // Bilinmeyen parça yer tutucuyla birleşir. Böylece metnin sabit değerleri de denetlenir.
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
    // Kısa devre: her olası sol değer için sonuç ayrı hesaplanır.
    // Sol değer bilinmiyorsa sonuç ya sol değerin kendisi ya da sağ taraftır.
    // Örnek: `(count ?? 10) && theme.radius` sonucu `count` ya da `theme.radius` olur. 10 yalnız koşulu belirler.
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
      // Bir taraf metinse `+` metin birleştirir. Örnek: `size + 'px 10%'` sonucu `HOLE` + `px 10%` olur.
      else if (kind === ts.SyntaxKind.PlusToken && (isText(a) || isText(b))) results.push(joinText(a, b));
      else results.push(value);
    }
  }
  return unique(results);
}

/** Tek bir sabit sonuç varsa döndürür. Örnek: `4 + 5` 9 olur. Ad, koşul ya da seçenek varsa `undefined` döner. */
function constantValue(node: ts.Expression): Constant | undefined {
  const values = possibleValues(node);
  const [first] = values ?? [];
  return values?.length === 1 && first !== undefined && isConstant(first) ? first : undefined;
}

/** Yalnız yazılı sayılardan oluşan hesabı çözer. Örnek: `4 + 5` 9 olur. Bir ad ya da metin varsa `undefined` döner. */
function constantNumber(node: ts.Expression): number | undefined {
  const value = constantValue(node);
  return typeof value === 'number' ? value : undefined;
}

/** Metindeki `px` sayılarını denetler. Örnek: `'10px' * size` içinde 10 izinsizdir. */
function isAllowedPxText(text: string): boolean {
  return [...text.matchAll(/(\d*\.?\d+(?:e[+-]?\d+)?)px/gi)].every((m) => isLadderRadius(Number(m[1])));
}

/** Birimli sayı. Bir adın içindeki sayı sayılmaz. Örnek: `--r-2xl` içindeki `2xl` birimli sayı değildir. */
const UNIT_NUMBER = /(?<![A-Za-z_][\w-]*)(\d*\.?\d+(?:e[+-]?\d+)?)([a-z%]+)/gi;
const HOLE_BESIDE_DIGIT = new RegExp(`[\\d.]${HOLE}|${HOLE}[\\d.]`);
/** Yer tutucuya bitişik birim. Bir adın içindeki yer tutucu sayı değildir. Örnek: `var(--HOLE-radius)`. */
const HOLE_UNIT = new RegExp(`(?<![A-Za-z_][\\w-]*|--[\\w-]*)${HOLE}([a-z%]+)`, 'gi');

/**
 * Yer tutucuya değen değeri denetler. Değerin büyüklüğü bilinmez, sabit kısmı denetlenir.
 * Birimli her sabit sayı `px` olmalı ve basamaktan gelmelidir. Örnek: `calc(HOLEpx + 1em)` izinsizdir.
 * Yer tutucuya bitişik rakam izinsizdir, çünkü sayının büyüklüğü bilinmez. Örnek: `HOLE0px`.
 * Yer tutucuya bitişik birim yalnız `px` olabilir. Başka birimde bilinmeyen sayı basamakla denetlenemez.
 * Örnek: `HOLEpx` geçer. `HOLErem`, `HOLEem` ve `HOLE%` izinsizdir.
 */
function isAllowedHolePart(part: string): boolean {
  if (HOLE_BESIDE_DIGIT.test(part)) return false;
  if ([...part.matchAll(HOLE_UNIT)].some((m) => !/^px$/i.test(m[1] ?? ''))) return false;
  return [...part.matchAll(UNIT_NUMBER)].every((m) => /^px$/i.test(m[2] ?? '') && isLadderRadius(Number(m[1])));
}

/**
 * Bir kısmı bilinmeyen metni düz metin kuralıyla denetler.
 * Metin boşlukla ve `/` işaretiyle değerlere bölünür. Yer tutucuya değmeyen değer tam sabittir.
 * Tam sabit değer düz metin kuralına uyar. Örnek: `HOLEpx 10%` içinde `10%` izinsizdir, `HOLEpx 5px` geçer.
 */
function isAllowedPartialText(text: string): boolean {
  return radiusViolations(text).every((part) => part.includes(HOLE) && isAllowedHolePart(part));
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
  if (!ts.isExpression(value)) return isAllowedLeaves(value);
  // Olası her sonuç denetlenir. Örnek: `(a ? 3 : 5) * 2` sonuçları 6 ve 10 olur, ikisi de reddedilir.
  // Bilinmeyen sonuç yalnız kendi düğümünde taranır. Örnek: `(count ?? 10) && theme.radius` geçer.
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
 * Değeri bilinmeyen bir düğümün sayı ve metin yapraklarını denetler.
 * Alt ifadeler yine `isAllowedValue` ile denetlenir. Alt düğüm her zaman daha küçüktür, bu yüzden tarama biter.
 */
function isAllowedLeaves(value: ts.Node): boolean {
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return radiusViolations(value.text).length === 0;
  }
  if (ts.isTemplateExpression(value)) {
    // Olası sonuç sayısı sınırı aşınca buraya gelinir. Her yer bilinmeyen sayılır, sabit değerler yine denetlenir.
    const text = value.templateSpans.reduce(
      (all, span) => all + HOLE + fixedText(span.literal.text),
      fixedText(value.head.text),
    );
    return isAllowedPartialText(text) && value.templateSpans.every((span) => isAllowedValue(span.expression));
  }
  // Koşul kapalıyken de bir dal çalışır. Bu yüzden iki dal da denetlenir. Koşulun kendisi köşe değeri değildir.
  if (ts.isConditionalExpression(value)) return isAllowedValue(value.whenTrue) && isAllowedValue(value.whenFalse);
  if (ts.isBinaryExpression(value) && BOOLEAN_RESULT.has(value.operatorToken.kind)) return true;
  // Hesapta bir ad varsa sonuç addan gelir. Sabit işlenen köşe değeri değildir, metin işlenendeki `px` sayısı denetlenir.
  // Örnek: `height / 2` ve `size + 'px'` geçer. `(radius ?? 10) * 1` ve `size + '10px'` geçmez.
  if (ts.isBinaryExpression(value) && ARITHMETIC.has(value.operatorToken.kind)) {
    const plus = value.operatorToken.kind === ts.SyntaxKind.PlusToken;
    return [value.left, value.right].every((side, index) => {
      const operand = unwrap(side);
      if (constantNumber(operand) !== undefined) return true;
      if (ts.isStringLiteral(operand) || ts.isNoSubstitutionTemplateLiteral(operand)) {
        if (!plus) return isAllowedPxText(operand.text);
        // `+` metin birleştirir. Öteki taraf bilinmeyen sayılır, metnin sabit değerleri denetlenir.
        const text = fixedText(operand.text);
        return isAllowedPartialText(index === 0 ? text + HOLE : HOLE + text);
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
