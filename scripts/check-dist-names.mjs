import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const forbidden = new Set(load('./dist-name-digests.json'));
const exceptions = load('./dist-name-exceptions.json');
const allowed = new Set(exceptions.map(({ digest }) => digest));
const used = new Set();
const findings = [];
const words = new Map();
// Three DOM keyboard handler names contain a homonym. Check the exact names only.
const keyboardHandlers = new Set([
  '11b611aa233ee51c6d6392b8983bc7b25bef2260259d099329a3ee27a2ba1efd',
  '0a0dce4c22b141a45e94f4d342b997829af4cc392a8f17e35f3bc14ff9326be3',
  '19a50a255d8a994786129faec29ab5dcec43223a79a838e0b289410d658d9537',
]);
const root = resolve(process.argv[2] ?? 'dist');

function digest(value) {
  return createHash('sha256').update(value.toLowerCase()).digest('hex');
}

function matches(word) {
  const lower = word.toLowerCase();
  if (!words.has(lower)) words.set(lower, forbidden.has(digest(lower)));
  return words.get(lower);
}

function scan(value, label) {
  for (const [word] of value.matchAll(/[a-z0-9]+/gi)) {
    const parts = keyboardHandlers.has(digest(word))
      ? []
      : word
          .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
          .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
          .split(' ');
    if (matches(word) || parts.some(matches)) {
      findings.push(label);
      return;
    }
  }
}

function scanContents(value, label) {
  const masked = value.replace(/\/api\/[\w./-]+|\bx-[\w-]+\b/gi, (literal) => {
    const key = digest(literal);
    if (!allowed.has(key)) return literal;
    used.add(key);
    return ' ';
  });
  scan(masked, label);
}

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const label = relative(root, path);
    scan(entry.name, label);
    if (entry.isDirectory()) walk(path);
    else if (entry.isFile()) scanContents(readFileSync(path, 'utf8'), label);
    else throw new Error(`Desteklenmeyen çıktı: ${label}`);
  }
}

// A missing or empty build must fail as well.
readFileSync(join(root, 'index.html'));
walk(root);
for (const label of new Set(findings)) console.error(`Yasak ad bulundu: ${label}`);
for (const { digest: key, issue } of exceptions) {
  if (!used.has(key)) console.error(`Kullanılmayan istisna: ${key} (${issue})`);
}
if (findings.length || used.size !== exceptions.length) process.exitCode = 1;
