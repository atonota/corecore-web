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

/** Yalnız yazılı değer denetlenir. Ad, çağrı ya da şablon bileşimi geçer. Sayı değeri ayrıştırıcıdan gelir. */
function isAllowedValue(node: ts.Expression): boolean {
  let value = node;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
    value = value.expression;
  }
  if (ts.isNumericLiteral(value)) return isLadderRadius(Number(value.text));
  if (ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken) {
    return ts.isNumericLiteral(value.operand) ? isLadderRadius(-Number(value.operand.text)) : true;
  }
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return radiusViolations(value.text).length === 0;
  }
  return true;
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
