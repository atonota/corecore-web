#!/usr/bin/env node
/**
 * Gömülü metin kapısı (G-73, IC-1). Bileşene gömülü ekran metni bulursa başarısız olur.
 * Ekran metni çeviri kataloğundan gelir: `src/app/locale/messages/`.
 *
 * Kapı `src/` altındaki `.tsx` dosyalarını TypeScript ayrıştırıcısıyla okur. Şunları metin sayar:
 * - JSX metni: `<p>Kayıt yok</p>`.
 * - Metin taşıyan öznitelikteki sabit metin: `aria-label="Göstergeler"`.
 * - JSX ifadesindeki sabit metin: `<b>{'Kaynak'}</b>`.
 * - Koşullu metin: `{x ? 'Aç' : 'Kapat'}`, `{x && 'Aç'}`. Öznitelikte de: `aria-label={x ? 'Aç' : 'Kapat'}`.
 * - Değişkenli metnin sabit parçası: `` {`Toplam ${n}`} `` → "Toplam".
 * - Öznitelik içindeki JSX metni: `extra={<span>Ek bilgi</span>}`.
 * - `+` ile birleştirilen metin: `{'Toplam: ' + n}`. Dizi içindeki metin: `{['Liste']}`.
 * - Nesnenin metin alanı: `options={[{ label: 'Seçenek' }]}`. Nesne dosya düzeyinde de olabilir:
 *   `const options = [{ label: 'Ad' }]`.
 * - Metin taşıyan parametrenin varsayılan değeri: `function A({ label = 'Ara' })`. Parametre adı
 *   metin özniteliğidir ya da `Label`, `Title`, `Text` gibi bir ekle biter. Örnek: `emptyLabel`.
 * - Geri çağrının döndürdüğü metin: `render={() => 'Metin'}`, `{ render: () => 'Hücre' }`.
 *   Nesne yöntemi de sayılır: `{ render() { return 'Hücre'; } }`.
 *   Olay işleyici (`onClick`) ile sınıf, biçem ve anahtar geri çağrısı (`rowClassName`) sayılmaz.
 *   Form verisi döndüren geri çağrı da sayılmaz: `getValueFromEvent`, `getValueProps`, `normalize`.
 * Harf içermeyen metin sayılmaz. Örnek: `·`, `/`, `—`. HTML varlığı da harf sayılmaz: `&nbsp;`.
 *
 * Kapı şu yerleri taramaz:
 * - Metin taşımayan adla yazılan alan ve parametre. Örnek: `{ body: 'Metin' }`, `mode = 'Koyu'`.
 * - `.ts` dosyası. Kapı yalnız `.tsx` dosyasını okur.
 * Böyle metni olduğu bilinen dosya izin dosyasının `kapsamDisi` listesine yazılır. Her kayıt
 * dosya yolu, sahip ve en az 10 karakterlik neden ister. Dosya silinince kayıt da silinir.
 * Bu kayıt, kapının dosyada bulduğu metne izin vermez.
 *
 * Test, örnek veri ve e2e dosyaları taranmaz. `preview` ve `harness` klasörü yalnız deneme
 * sayfasıysa taranmaz. Deneme sayfası klasöründe `index.html` dosyası bulunur.
 *
 * Satır içi izin: metin ekran metni değilse yorum yazın. Kodun yanındaki yorum kendi satırını kapsar.
 * Satırda tek başına duran yorum sonraki satırı kapsar.
 * Yazım: `ui-text-gate: allow sahip=<iş> neden=<en az 10 karakter>`.
 * Sahibi ya da nedeni eksik yorum hata sayılır. Hiçbir metni geçirmeyen yorum da hata sayılır.
 *
 * Var olan dosyalar `scripts/ui-text-gate.allow.json` izin listesindedir. Dosya kataloğa taşınınca
 * listeden çıkarılır. Metni kalmayan dosya listede kalırsa kapı yine başarısız olur; liste böylece
 * yalnız kısalır. Kapı `npm run build` ve `npm run build:e2e` komutlarından önce çalışır.
 *
 * Kullanım: node scripts/ui-text-gate.mjs [kök]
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
 * Deneme sayfası klasörleri. Klasör yalnız `index.html` içeriyorsa atlanır (bkz. vite.config.ts).
 * Aynı adı taşıyan ürün klasörü taranır. Örnek: `src/modules/invoice/preview/`.
 */
const HARNESS_DIRS = new Set(['preview', 'harness']);

/** Ekranda okunan ya da ekran okuyucunun söylediği öznitelikler. */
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

/** Nesnede metin taşıyan alanlar. Örnek: `options={[{ label: 'Seçenek' }]}`. */
const TEXT_PROPERTIES = new Set([
  'label',
  'title',
  'message',
  'description',
  'children',
  'placeholder',
]);

/** Nesnede sonucu ekrana yazılan geri çağrı alanları. Örnek: `columns={[{ render: () => 'Hücre' }]}`. */
const RENDER_PROPERTIES = new Set(['render']);

/** Metin taşıyan parametre adının eki. Örnek: `emptyLabel`, `helpText`, `dialogTitle`. */
const TEXT_NAME_SUFFIX =
  /(?:Label|Title|Text|Placeholder|Message|Description|Hint|Caption|Heading|Tooltip)$/;

/**
 * Sonucu ekran metni olmayan geri çağrı öznitelikleri: olay işleyici, sınıf, biçem, anahtar, kimlik.
 * Form verisi döndüren geri çağrılar da sayılmaz. Bu değerler formda saklanır, ekranda görünmez.
 * Örnek: `getValueFromEvent={(e) => (e.target.checked ? 'enabled' : 'disabled')}`.
 */
const NON_TEXT_CALLBACK =
  /^on[A-Z]|^(?:getValueFromEvent|getValueProps|normalize)$|(?:ClassName|className|Style|style|Key|key|Id)$/;

/**
 * Form verisi döndüren geri çağrı adı. Dönen değer formda saklanır, ekranda gösterilmez.
 * Kapı yalnız işlevin döndürdüğü değeri metin saymaz. Örnek: `getValueProps={() => ({ value: { label: 'x' } })}`.
 * Gövdedeki öteki ekran metni yine yakalanır. Örnek: `notify({ title: 'Kaydedildi' })`.
 */
const DATA_CALLBACK = /^(?:getValueFromEvent|getValueProps|normalize)$/;

const LETTER = /\p{L}/u;
/** HTML varlığı: `&nbsp;`, `&#160;`, `&#xA0;`. Varlığın adı çevrilecek metin değildir. */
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
 * Alan, yöntem ya da açılan alan adının sabit metni. Köşeli parantezle yazılan sabit ad da okunur.
 * Örnek: `title`, `'title'` ve `['title']` için "title" döner. `[key]` için `null` döner.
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
 * İfadenin ekranda görünen sabit metin parçaları. Dönüş: `{ node, text }` listesi.
 * Koşulun dalları (`x ? 'Aç' : 'Kapat'`), mantık işlecinin sonucu (`x && 'Aç'`, `x ?? 'Yok'`) ve
 * şablonun sabit parçaları (`` `Toplam ${n}` `` → "Toplam") metin sayılır. `+` işlecinin iki yanı,
 * dizinin öğeleri ve şablondaki ifadeler de gezilir. Koşulun kendisi, karşılaştırma ve işlev
 * çağrısı (`m('anahtar')`) metin sayılmaz.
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

/** Dış sarmalayıcıları açar: parantez, `as`, `satisfies` ve `!`. Örnek: `(() => 'Metin')`. */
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

/** Düğüm bir geri çağrı mı? Dış parantez açılır: `(() => 'Metin')` de işlevdir. */
function isFunction(node) {
  const inner = unwrap(node);
  return Boolean(inner && (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)));
}

/**
 * Geri çağrının döndürdüğü sabit metin parçaları. Örnek: `() => 'Metin'`, `() => { return 'Metin'; }`.
 * İç içe yazılan başka işlevin döndürdüğü değer sayılmaz.
 */
function returnedParts(fn) {
  return returnedValues(fn).flatMap(textParts);
}

/**
 * Geri çağrının döndürdüğü ifadeler. Kısa gövdede gövdenin kendisi, blok gövdede her `return`
 * ifadesi döner. İç içe yazılan başka işlevin `return` ifadesi sayılmaz.
 */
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

/** Değer atayan işleçler: `=`, `||=`, `&&=` ve `??=`. */
const ASSIGNMENTS = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

/** Düğüm bir atama ifadesi mi? Örnek: `tmp = res`. */
function isAssignment(node) {
  return ts.isBinaryExpression(node) && ASSIGNMENTS.has(node.operatorToken.kind);
}

/**
 * Dönüş ifadesinden forma gerçekten dönen değerler. Virgül işlecinde yalnız son öğe döner.
 * Koşul ifadesinde iki dal, `&&`, `||` ve `??` işlecinde iki yan döner.
 * Örnek: `(notify({ title: 'Ad' }), v)` için yalnız `v` döner.
 */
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

/** Düğüm bir işlev ya da yapıcı çağrısı mı? Örnek: `notify(...)`, `new Hata(...)`. */
function isCall(node) {
  return ts.isCallExpression(node) || ts.isNewExpression(node);
}

/** Değerin metin parçaları. Değer geri çağrıysa döndürdüğü metin sayılır. */
function valueParts(expr) {
  return isFunction(expr) ? returnedParts(unwrap(expr)) : textParts(expr);
}

function isTextName(name) {
  return TEXT_ATTRIBUTES.has(name) || TEXT_NAME_SUFFIX.test(name);
}

/**
 * Varsayılan değeri olan parametrenin ya da açılan alanın adı. Örnek: `{ title: heading = 'Ad' }`
 * için `title`, `(label = 'Ad')` için `label`. Ad yazıyla verilmediyse `null` döner.
 */
function defaultedName(node) {
  return staticName((ts.isBindingElement(node) && node.propertyName) || node.name);
}

/** TypeScript'in ayırdığı kod parçalarının arasındaki yorumları okur. */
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
 * Düğüm form verisi döndüren bir geri çağrıysa `{ fn, name }` döner, değilse `null` döner.
 * JSX özniteliği, nesne alanı ve nesne yöntemi sayılır. Dış parantez açılır.
 * Geri çağrı adıyla da verilebilir. Örnek: `normalize={norm}`. Bkz. `referencedCallback`.
 */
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
  // Kısa yazım: `{ normalize }`. Alanın değeri aynı adlı işlevdir.
  if (ts.isShorthandPropertyAssignment(node))
    return DATA_CALLBACK.test(node.name.text) ? resolve(node.name, node.name.text) : null;
  if (!ts.isPropertyAssignment(node) && !ts.isMethodDeclaration(node)) return null;
  const name = staticName(node.name);
  if (name === null || !DATA_CALLBACK.test(name)) return null;
  if (ts.isMethodDeclaration(node))
    return ts.isObjectLiteralExpression(node.parent) ? { fn: node, name } : null;
  return resolve(node.initializer, name);
}

/** Bildirimin tanıttığı adlar. Açılan alanlar da gezilir: `const { a, b: [c] } = x`. */
function boundNames(name, decl, out = []) {
  if (ts.isIdentifier(name)) out.push({ text: name.text, decl });
  else
    for (const element of name.elements)
      if (ts.isBindingElement(element)) boundNames(element.name, element, out);
  return out;
}

/** Deyim listesinin doğrudan tanıttığı adlar: `const`, `let`, `var`, işlev ve sınıf. */
function statementNames(statements) {
  return statements.flatMap((statement) => {
    if (ts.isVariableStatement(statement))
      return statement.declarationList.declarations.flatMap((d) => boundNames(d.name, d));
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name)
      return [{ text: statement.name.text, decl: statement }];
    return [];
  });
}

/** İşlevin bütün gövdesinde geçerli `var` adları. İç içe işleve girilmez. */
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

/** Kapsam düğümünün tanıttığı adlar. Kapsam: blok, döngü, `catch`, `switch` ve işlev. */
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

/**
 * Adın bağlı olduğu bildirim. Arama adın yazıldığı yerden başlar ve geri çağrıya kadar dışa gider.
 * En yakın kapsamdaki bildirim kazanır. Geri çağrının dışındaki ad için `null` döner.
 * Örnek: `if (v) { const res = 1; } const res = 2; return res;` içinde `res` ikinci bildirime bağlıdır.
 */
function resolveBinding(id, fn) {
  for (let node = id.parent; node; node = node.parent) {
    const match = scopeNames(node).find((entry) => entry.text === id.text);
    if (match) return match.decl;
    if (node === fn) return null;
  }
  return null;
}

/** Ad bir değer mi? Alan adı, öznitelik adı ve `a.b` içindeki `b` değer değildir. */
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

/** Bildirime bağlı bütün ad kullanımları. İç içe işlevlere de bakılır. */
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

/** Düğümü saran en yakın işlev. */
function enclosingFunction(node) {
  let current = node.parent;
  while (current && !ts.isFunctionLike(current)) current = current.parent;
  return current;
}

/** Değeri olduğu gibi taşıyan üst düğüm mü? Örnek: parantez, nesne alanı, dizi öğesi, `a.b`, `x ? a : b`. */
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

/** Ad yerel bir değişkense bildirimi döner. Parametre ve açılan alan için `null` döner. */
function localVariable(id, fn) {
  const decl = resolveBinding(id, fn);
  return decl && ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name) ? decl : null;
}

/** Nesne alanının adı. Hesaplanan ad için boş metin döner. */
function propertyKey(prop) {
  return staticName(prop.name) ?? '';
}

/**
 * Kullanımın rolleri. Üç rol vardır:
 * - `data`: değer formda saklanır. Örnek: `normalize` dönüşü ve `getValueProps` dönüşündeki `value`.
 * - `props`: değer `getValueProps` dönüşünün kendisidir. Yalnız `value` alanı veridir.
 * - `shown`: değer ekranda görünebilir. Örnek: `notify(res)`, `<Uyari {...res} />`,
 *   `const { title } = res` ve `getValueProps` dönüşündeki `title: res`.
 * Koşul sınaması ve atamanın hedefi rol vermez. Değer başka bir yerel değişkene giderse o değişkenin
 * rolleri alınır. Tanınmayan her kullanım `shown` sayılır.
 */
function useRoles(use, ctx, visiting) {
  let node = use;
  let outer = null;
  let partial = false;
  /** Değerin gittiği yerin rolünü kullanımın rolüne çevirir. */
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
      // Atanan değer hedef değişkene gider. Atamanın sonucu da akmaya devam eder: `notify(tmp = res)`.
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

/**
 * Yerel değişkenin bütün kullanımlarının rolleri. Takma adlar da izlenir.
 * Örnek: `const alias = res; notify(alias);` içinde `res` için `shown` rolü döner.
 */
function bindingRoles(decl, ctx, visiting = new Set()) {
  ctx.roles ??= new Map();
  const known = ctx.roles.get(decl);
  if (known) return known;
  const roles = new Set();
  if (visiting.has(decl)) {
    // Döngü: `let a = b; b = a;`. Bu sonuç eksiktir ve saklanmaz.
    ctx.cut = true;
    return roles;
  }
  const cutBefore = ctx.cut;
  ctx.cut = false;
  visiting.add(decl);
  for (const use of bindingUses(decl, decl.name.text, ctx.fn))
    for (const role of useRoles(use, ctx, visiting)) roles.add(role);
  visiting.delete(decl);
  // Tamamlanan sonuç geri çağrı boyunca saklanır. Böylece aynı değişken yeniden hesaplanmaz.
  const complete = !ctx.cut || visiting.size === 0;
  if (complete) ctx.roles.set(decl, roles);
  ctx.cut = cutBefore || !complete;
  return roles;
}

/**
 * Ad veri sayılabilen bir yerel değişkense bildirimi döner, değilse `null` döner.
 * Bütünüyle veri sayılacak değişkenin tek rolü `data` olmalıdır. `asProps` doğruysa `props` rolü de
 * kabul edilir. Değişken ekranda görünebiliyorsa `null` döner.
 */
function localRoles(id, ctx, asProps) {
  const decl = localVariable(id, ctx.fn);
  if (!decl) return null;
  const roles = bindingRoles(decl, ctx);
  return roles.has('shown') || (roles.has('props') && !asProps) ? null : decl;
}

/**
 * Yerel değişkenin aldığı değerler: ilk değer ve sonraki atamalar. Ad, yazıldığı yerin kapsamına
 * göre çözülür. Değişken ekranda görünebiliyorsa boş liste döner ve değişken taranır.
 * Bütünüyle veri sayılacak değişkenin tek rolü `data` olmalıdır. `asProps` doğruysa değişken
 * özellik nesnesidir ve `props` rolü de kabul edilir. Parametre ve açılan alan için boş liste döner.
 * Örnek: `v => { const result = { value: v }; return result; }` içinde `result` için nesne döner.
 */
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

/**
 * Veri değerinin içinde doğrudan değer olarak geçen adlar ve atamalar. Nesne alanı, kısa yazılan alan,
 * dizi öğesi ve yayma işleci gezilir. `shown.id` gibi alan erişimi ve çağrı argümanı sayılmaz.
 * Örnek: `{ inner, list: [inner], more: { ...inner } }` içinde üç `inner` adı döner.
 */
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

/** Nesne alanının adı `value` mi? Kısa yazım da sayılır: `{ value }`. */
function isValueProperty(prop) {
  if (ts.isShorthandPropertyAssignment(prop)) return prop.name.text === 'value';
  return ts.isPropertyAssignment(prop) && staticName(prop.name) === 'value';
}

/**
 * Özellik nesnesine yayılan değerin veri düğümleri. Yalnız nesne ve yerel değişken çözülür.
 * Örnek: `{ ...props }` içinde `props` nesnesinin `value` alanı veridir.
 */
function propsData(expr, ctx, seen) {
  const inner = unwrap(expr);
  return inner ? dataNodes(inner, ctx, true, seen).filter((node) => node !== inner) : [];
}

/**
 * Forma dönen ifadenin veri sayılan düğümleri. `ctx` geri çağrıyı taşır: `{ fn, props }`.
 * `getValueProps` alt bileşene özellik döndürür ve `ctx.props` doğrudur. Bu özelliklerden yalnız
 * `value` veridir. `placeholder` ve `title` gibi öteki alanlar ekranda görünür ve taranır.
 * `valueOnly` doğruysa ifade özellik nesnesidir. Özellik nesnesi yalnız nesne yazımı ya da yerel
 * değişkense çözülür. Öteki her ifade taranır. Dönen ad yerel bir değişkense değişkenin aldığı
 * değerler de aynı yolla çözülür. Veri nesnesinin içinde geçen yerel değişkenler de çözülür.
 */
function dataNodes(expr, ctx, valueOnly, seen = new Set()) {
  const inner = unwrap(expr);
  if (!inner) return [];
  const mark = `${valueOnly ? 'p' : 'd'}${inner.pos}:${inner.end}`;
  if (seen.has(mark)) return [];
  seen.add(mark);
  if (isAssignment(inner)) {
    // Atanan değer hedef değişkende de durur. Hedef ekranda görünebiliyorsa değer veri sayılmaz.
    // Örnek: `const res = (tmp = { title: 'Ad' }); notify(tmp);` içinde "Ad" taranır.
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
  // Çözülemeyen özellik nesnesi veri sayılmaz. Örnek: `{ tr: { title: 'Ad' } }[v]` taranır.
  if (valueOnly) return [];
  return [inner, ...nestedNames(inner).flatMap((name) => dataNodes(name, ctx, false, seen))];
}

/**
 * Kullanımın durduğu form verisi yuvasının adı. Örnek: `normalize={norm}`, `{ normalize: norm }` ve
 * `{ normalize }` için "normalize" döner. Kullanım başka bir yerdeyse `null` döner.
 */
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

/** Bildirim dışa aktarılıyor mu? Örnek: `export const norm = ...`, `export function norm() {}`. */
function isExported(decl) {
  const owner = ts.isVariableDeclaration(decl) ? decl.parent.parent : decl;
  return Boolean(
    ts.canHaveModifiers(owner) &&
    ts.getModifiers(owner)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
  );
}

/** Bildirim `const` ile yazılmış tek adlı bir değişken mi? */
function isConstVariable(decl) {
  return (
    ts.isVariableDeclaration(decl) &&
    ts.isIdentifier(decl.name) &&
    Boolean(decl.parent.flags & ts.NodeFlags.Const)
  );
}

/**
 * Bildirimin bütün kullanımları aynı türden form verisi yuvası mı? Kullanım başka bir `const`
 * değişkenin ilk değeriyse o değişkene de bakılır. Örnek: `const normalize = convert;`.
 */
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

/**
 * Adıyla verilen form verisi işlevi. Örnek: `const norm = v => ({ ... }); <Form.Item normalize={norm} />`.
 * İşlev aynı dosyada `const` ya da `function` ile tanımlanmış olmalıdır. Ad başka bir `const`
 * üzerinden de gelebilir: `const normalize = convert;`. İşlevin bütün kullanımları aynı türden form
 * verisi yuvası olmalıdır. İşlev başka yerde de kullanılıyorsa, çağrılıyorsa ya da dışa
 * aktarılıyorsa `null` döner. Böyle işlevin dönüşü ekranda görünebilir ve taranır.
 * `props` doğruysa yuva `getValueProps` yuvasıdır.
 */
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

/**
 * Düğüm veri bağlamını alt düğümlerine taşır mı? Yalnız değeri olduğu gibi taşıyan düğümler taşır:
 * nesne, dizi, alan, yayma, parantez, koşul ve mantık işleci. Öteki her düğümde bağlam biter ve
 * içerik taranır. Örnek: `{ value: (last = { title: 'Ad' }) }` ve `{ node: <Select options={...} /> }`.
 */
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
 * Bir dosyanın gömülü metinleri. Dönüş: `{ file, line, text }` listesi.
 * Hatalı ya da gereksiz izin yorumu `{ file, line, text, kind: 'comment' }` olarak döner.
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
  /**
   * Form verisi geri çağrısından forma dönen değerler. Bu değerlerdeki nesne alanları metin sayılmaz.
   * Gövdenin geri kalanı yine taranır. Örnek: `normalize={v => { notify({ title: 'Ad' }); return v; }}`
   * içinde "Ad" yakalanır. İşlev çağrısının argümanı da her zaman taranır.
   * Örnek: `normalize={v => (notify({ title: 'Ad' }), v)}` içinde "Ad" yakalanır.
   */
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
  // Veri değerleri taramadan önce toplanır. Adıyla verilen işlev dosyada daha önce yazılmış olabilir.
  collect(sf);
  const visit = (node, inData = false) => {
    const inDataValue = inData;
    if (ts.isFunctionLike(node) || isCall(node)) inData = false;
    else if (dataValues.has(node)) inData = true;
    else if (inData && !keepsData(node)) inData = false;
    // Form verisinin içindeki işlev de veri döndürür. Örnek: `({ title() { return 'x'; } })`.
    // İşlevin gövdesi yine taranır. Örnek: `notify({ title: 'Ad' })` yakalanır.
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
      if (TEXT_ATTRIBUTES.has(name)) addValue(value);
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

/** Kökteki `src/` altında bütün gömülü metinler. Yollar köke görelidir ve `/` ile yazılır. */
export function scanEmbeddedText(root) {
  const src = join(root, 'src');
  if (!existsSync(src)) return [];
  return sourceFiles(src).flatMap((path) =>
    findEmbeddedText(readFileSync(path, 'utf8'), relative(root, path).split(sep).join('/')),
  );
}

/** İzin listesi. Her kayıt `{ dosya, sahip, neden }` biçimindedir. */
export function readAllowList(root) {
  const path = join(root, ALLOW_FILE);
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, 'utf8')).izinler ?? [];
}

/**
 * Kapsam dışı listesi. Kapının taramadığı yerde metni olduğu bilinen dosyalar buraya yazılır.
 * Her kayıt `{ dosya, sahip, neden }` biçimindedir. Kapı bu dosyalar için "metin kalmadı" demez.
 */
export function readOutOfScope(root) {
  const path = join(root, ALLOW_FILE);
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, 'utf8')).kapsamDisi ?? [];
}

/** Kapsam dışı kaydının eksikleri. Dönüş: `{ kind: 'list', file, text }` listesi. */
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

/** Kapının sonucu: izinsiz metinler, bozuk kayıtlar ve gereksiz kalan izin kayıtları. */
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

/** Dosya doğrudan mı çalıştı? Sembolik bağlı yol gerçek yola çevrilir, yoksa kapı sessizce geçer. */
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
