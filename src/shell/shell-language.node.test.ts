// @vitest-environment node
/**
 * Source check of the shell language. A screen text exists in both languages: in the message
 * catalogue, or in an `{ en, tr }` pair. The text gate (`scripts/ui-text-gate.mjs`) reads only
 * `.tsx` files, so a `.ts` file with Turkish text alone used to pass.
 *
 * It fails when:
 * - A shell source file has Turkish text outside a `tr` table that has an `en` twin.
 * - An `{ en, tr }` pair does not have the same keys on both sides.
 * - A message file (`messages.ts`, `helpMessages.ts`) has no `{ en, tr }` pair at all. This also
 *   catches a file with English text alone.
 */
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { enGB } from '@/app/locale/messages/en-GB';
import { tr } from '@/app/locale/messages/tr';

import { turkishWords } from '../../tests/setup/turkish-text';

const ROOT = join(import.meta.dirname, '..', '..');

/** Shell code and the code that puts its own text on shell pages. */
const SCOPE = ['src/shell/**/*.{ts,tsx}', 'src/app/*.{ts,tsx}', 'src/views/collection/*.{ts,tsx}'];
const NOT_PRODUCT = /\.(?:test|spec)\.tsx?$|\/(?:e2e|demo|harness|preview|testing|test-support)\//;

/** Files with Turkish text on purpose. Each entry has a reason. */
const ALLOWED: Readonly<Record<string, string>> = {
  'src/shell/sampleData.ts': 'Sample records and sample names. They are data, not interface text.',
  'src/views/collection/sample.ts': 'Sample records of the preview page.',
  'src/views/collection/api-source.ts':
    'Text of an error object. The list reads only the error kind and shows a catalogue text.',
  'src/shell/pages/DemoPage.tsx': 'Demo page. The sample filters are data.',
  'src/app/FoundationPage.tsx': 'Demo page of the foundation task.',
  'src/app/LocaleDemoPage.tsx': 'Demo page. The language list writes "Türkçe" in Turkish.',
};

interface Finding {
  line: number;
  problem: string;
}

const nameOf = (node: ts.ObjectLiteralElementLike) =>
  node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
    ? node.name.text
    : undefined;

function unwrap(node: ts.Expression): ts.Expression {
  return ts.isAsExpression(node) || ts.isSatisfiesExpression(node) ? unwrap(node.expression) : node;
}

function property(object: ts.ObjectLiteralExpression, name: string) {
  const found = object.properties.find((entry) => nameOf(entry) === name);
  return found && ts.isPropertyAssignment(found) ? unwrap(found.initializer) : undefined;
}

/** Every key path of a table. Example: `status.running`. */
function keysOf(node: ts.Expression, prefix = ''): string[] {
  if (!ts.isObjectLiteralExpression(node)) return [prefix];
  return node.properties.flatMap((entry) => {
    const path = `${prefix}.${nameOf(entry) ?? '?'}`;
    return ts.isPropertyAssignment(entry) ? keysOf(unwrap(entry.initializer), path) : [path];
  });
}

/** Not screen text: an address (`/asistan`), a name (`durum`, `collection.sort.asc`), a CSS value. */
const CODE_VALUE = /^(?:\/|[a-z][\w.:-]*$|var\()/;

/** Text only a developer sees: a thrown error and a console line. */
function forDevelopers(node: ts.Node): boolean {
  if (ts.isNewExpression(node)) return /Error$/.test(node.expression.getText());
  return ts.isCallExpression(node) && node.expression.getText().startsWith('console.');
}

function checkSource(file: string, code: string): Finding[] {
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, kind);
  const findings: Finding[] = [];
  let pairs = 0;
  const add = (node: ts.Node, problem: string) =>
    findings.push({
      line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      problem,
    });

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    if (forDevelopers(node)) return;
    if (ts.isObjectLiteralExpression(node)) {
      const en = property(node, 'en');
      const tr = property(node, 'tr');
      if (en && tr) {
        pairs += 1;
        const [left, right] = [keysOf(en).sort(), keysOf(tr).sort()];
        if (left.join() !== right.join()) add(node, 'the en and tr tables have different keys');
        // The Turkish side has an English twin. The rest of the object is still checked.
        for (const entry of node.properties) if (nameOf(entry) !== 'tr') visit(entry);
        return;
      }
      const path = property(node, 'path');
      // The menu lists neither a demo page nor an address with a parameter (`menuEntries`), so the
      // `label` of such a route is never on screen.
      if (path && ts.isStringLiteral(path) && /^\/_demo\/|\/:/.test(path.text)) return;
      const labels = property(node, 'labels');
      if (labels && ts.isObjectLiteralExpression(labels) && property(labels, 'en')) {
        // A route entry: `label` repeats `labels.tr`. The menu reads `labels`.
        for (const entry of node.properties) if (nameOf(entry) !== 'label') visit(entry);
        return;
      }
    }
    const isText =
      ts.isStringLiteralLike(node) ||
      ts.isJsxText(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node);
    if (isText && !CODE_VALUE.test(node.text) && turkishWords(node.text).length > 0)
      add(node, `Turkish text alone: "${node.text.trim()}"`);
    ts.forEachChild(node, visit);
  };
  visit(source);

  if (/messages\.tsx?$/i.test(file) && pairs === 0 && !usesCatalogue(code))
    findings.push({ line: 1, problem: 'a message file with one language' });
  return findings;
}

/** A thin wrapper of the catalogue keeps no text. Example: `src/views/collection/messages.ts`. */
const usesCatalogue = (code: string) => /\buseMessage\b/.test(code);

const files = globSync(SCOPE, { cwd: ROOT }).filter((file) => !NOT_PRODUCT.test(file));

describe('shell texts exist in both languages', () => {
  it('finds no text in one language alone', () => {
    expect(files.length).toBeGreaterThan(50);
    const found = files
      .filter((file) => !(file in ALLOWED))
      .flatMap((file) =>
        checkSource(file, readFileSync(join(ROOT, file), 'utf8')).map(
          ({ line, problem }) => `${file}:${line} ${problem}`,
        ),
      );
    expect(found).toEqual([]);
  });

  it('has no allowed file without a reason to stay', () => {
    for (const file of Object.keys(ALLOWED))
      expect(checkSource(file, readFileSync(join(ROOT, file), 'utf8')), file).not.toEqual([]);
  });
});

describe('the catalogue', () => {
  it('has a Turkish text for every shell and AI Studio key', () => {
    const keys = Object.keys(enGB).filter((key) => /^(?:shell|aiStudio)\./.test(key));
    expect(keys.length).toBeGreaterThan(100);
    // A missing text is not an error at runtime: the Turkish screen shows the English text.
    expect(keys.filter((key) => !(tr as Record<string, string>)[key]?.trim())).toEqual([]);
  });
});

describe('the source check', () => {
  const problems = (file: string, code: string) =>
    checkSource(file, code).map(({ problem }) => problem);

  it('finds a table with Turkish text alone, also without a Turkish letter', () => {
    expect(problems('messages.ts', `export const t = { mode: 'Kip' };`)).toEqual([
      'Turkish text alone: "Kip"',
      'a message file with one language',
    ]);
    expect(problems('x.ts', 'const a = (n: string) => `${n} filtresini kaldır`;')).toHaveLength(1);
    expect(problems('x.tsx', `const a = <p>Geri</p>;`)).toHaveLength(1);
  });

  it('finds a message file with English text alone', () => {
    expect(problems('tour/messages.ts', `export const t = { back: 'Back' };`)).toEqual([
      'a message file with one language',
    ]);
  });

  it('finds a text that is missing in one of the two tables', () => {
    const code = `const t = { en: { a: 'Back' }, tr: { a: 'Geri', b: 'Ara' } };`;
    expect(problems('messages.ts', code)).toEqual(['the en and tr tables have different keys']);
  });

  it('accepts a pair, an address and an error for developers', () => {
    const code = `
      const t = { en: { a: 'Back' }, tr: { a: 'Geri' } } as const;
      const r = { path: '/asistan', label: 'Asistan', labels: { en: 'Assistant', tr: 'Asistan' } };
      throw new Error('Kök öğe bulunamadı');`;
    expect(problems('messages.ts', code)).toEqual([]);
  });
});
