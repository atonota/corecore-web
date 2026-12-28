/**
 * Catalogue key usage gate (CW-P23). Finds catalogue keys that no product code uses.
 *
 * The TypeScript parser reads every `src/**` `.ts` and `.tsx` file. A string literal whose value is
 * a catalogue key counts as a use. A template literal with a substitution, for example
 * `` `controls.switch.status.${state}` ``, uses every key that starts with its fixed head.
 * Comments are not uses. Catalogue files, tests and e2e files are not uses either.
 *
 * The test `src/app/locale/messages/cw_p23.node.test.ts` runs the gate with `npm test`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import ts from 'typescript';

/** Files that hold catalogue keys but do not use them. */
export const CATALOGUE_FILES = new Set([
  'src/app/locale/messages/en-GB.ts',
  'src/app/locale/messages/tr.ts',
  'src/app/locale/messages/base-tr.ts',
  'src/app/locale/messages/base-en-GB.ts',
  'src/app/locale/messages/catalog-keys.ts',
  'src/app/locale/messages/draft-catalogs.ts',
  'src/app/locale/messages/sv.ts',
  'src/app/locale/messages/nb.ts',
  'src/app/locale/messages/fi.ts',
  'src/app/locale/messages/limits.ts',
]);

const SOURCE = /\.(ts|tsx)$/;
const NOT_PRODUCT = /(\.test\.|\.spec\.|\.d\.ts$)/;

function isProductFile(path) {
  if (!SOURCE.test(path) || NOT_PRODUCT.test(path)) return false;
  if (path.split('/').includes('e2e')) return false;
  return !CATALOGUE_FILES.has(path);
}

/** Reads every product source file under `root/src`. Paths are relative and use `/`. */
export function scanSourceFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const path = relative(root, full).split(sep).join('/');
        if (isProductFile(path)) files.push({ path, text: readFileSync(full, 'utf8') });
      }
    }
  };
  walk(join(root, 'src'));
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Returns the set of `keys` that the files use. */
export function findUsedKeys(files, keys) {
  const known = new Set(keys);
  const used = new Set();
  for (const { path, text } of files) {
    const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, kind);
    const visit = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        if (known.has(node.text)) used.add(node.text);
      } else if (ts.isTemplateExpression(node)) {
        const head = node.head.text;
        // A head without a dot names no area, so it would match too much.
        if (head.includes('.')) for (const key of known) if (key.startsWith(head)) used.add(key);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return used;
}

/** Keys that no file uses, in catalogue order. */
export function findUnusedKeys(files, keys) {
  const used = findUsedKeys(files, keys);
  return keys.filter((key) => !used.has(key));
}
