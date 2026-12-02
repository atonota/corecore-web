#!/usr/bin/env node
/**
 * Turkish comment gate (AJA-6529). The customer decided that the whole codebase is in English (AJA-1407).
 *
 * The gate rejects a Turkish comment when the change adds or edits one of its lines. If one line of a
 * block comment changes, the gate checks the whole block. Old comments that the change does not touch
 * do not fail the gate. The scope rules come from the architect's answer in AJA-1454.
 *
 * The rules are the counter's rules (`scripts/tr-comments.mjs`): the same parsers, file types, skipped
 * folders and the same Turkish test. Finding IDs such as `Ö-1` are not Turkish. OpenAPI files and the
 * files generated from them are not checked. They come from the backend.
 *
 * A comment may keep Turkish text with a note: `lang-ok: <reason>`. Example: a sample UI string.
 * A note without a reason is an error.
 *
 * Changed lines come from `git diff --find-renames --unified=0 <base>...HEAD`. The three dots compare
 * HEAD with the common ancestor of base and HEAD. For a pull request the base is the target branch
 * commit. For a push to main the base is the previous main commit. CI needs the full history.
 *
 * Usage: node scripts/tr-comments-gate.mjs --base <ref>
 * Exit codes: 0 no new Turkish comment, 1 new Turkish comment found, 2 wrong usage or unknown base.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractComments,
  isTurkishComment,
  OPENAPI_PREFIXES,
  SCAN_EXT,
  SKIP_DIRS,
} from './tr-comments.mjs';

const LANG_OK = /\blang-ok:([^\n]*)/;

/** Does the counter scan this file? Paths use forward slashes and are relative to the repo root. */
export function shouldCheck(file) {
  if (!SCAN_EXT.has(extname(file))) return false;
  if (OPENAPI_PREFIXES.some((prefix) => file.startsWith(prefix))) return false;
  return !file.split('/').some((part) => SKIP_DIRS.has(part));
}

/**
 * Reads a `git diff --unified=0` output. Returns a map from the new file path to the set of added
 * line numbers. A changed line is an added line in the diff. Deleted files are left out.
 */
export function parseAddedLines(diff) {
  const added = new Map();
  let current = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = null;
    } else if (line.startsWith('+++ ')) {
      const path = line.slice(4);
      current = path === '/dev/null' ? null : new Set();
      if (current) added.set(path.replace(/^b\//, ''), current);
    } else if (current && line.startsWith('@@')) {
      const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (!match) continue;
      const start = Number(match[1]);
      const count = match[2] === undefined ? 1 : Number(match[2]);
      for (let n = start; n < start + count; n++) current.add(n);
    }
  }
  return added;
}

/**
 * `files` is a list of `{ file, text, added }`. `added` is the set of changed line numbers.
 * Returns `{ file, line, text }` for every Turkish comment that touches a changed line.
 */
export function findNewTurkishComments(files) {
  const hits = [];
  for (const { file, text, added } of files) {
    if (!shouldCheck(file) || added.size === 0) continue;
    for (const comment of extractComments(text, file)) {
      const end = comment.endLine ?? comment.line;
      let touched = false;
      for (let n = comment.line; n <= end && !touched; n++) touched = added.has(n);
      if (!touched) continue;
      const note = LANG_OK.exec(comment.text);
      if (note && note[1].trim() !== '') continue;
      if (note || isTurkishComment(comment.text)) {
        hits.push({ file, line: comment.line, text: comment.text });
      }
    }
  }
  return hits;
}

function git(root, args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** Runs the gate in the repository at `root`. Throws when the base commit is not known. */
export function runGate(root, base) {
  if (!base || /^0+$/.test(base)) throw new Error(`Base commit is missing: "${base ?? ''}".`);
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]);
  } catch {
    throw new Error(`Base commit is not in this clone: "${base}". Fetch the full history.`);
  }
  const diff = git(root, [
    'diff',
    '--find-renames',
    '--unified=0',
    '--no-color',
    '--no-ext-diff',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    '--diff-filter=d',
    `${base}...HEAD`,
  ]);
  const files = [...parseAddedLines(diff)]
    .filter(([file]) => shouldCheck(file))
    .map(([file, added]) => ({ file, text: readFileSync(join(root, file), 'utf8'), added }));
  return findNewTurkishComments(files);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--base');
  const base = at === -1 ? undefined : args[at + 1];
  let hits;
  try {
    const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    hits = runGate(root, base);
  } catch (error) {
    console.error(`Turkish comment gate: ${error.message}`);
    console.error('Usage: node scripts/tr-comments-gate.mjs --base <ref>');
    process.exit(2);
  }
  if (hits.length === 0) {
    console.log('Turkish comment gate: no new Turkish comment.');
  } else {
    console.error(
      `Turkish comment gate: ${hits.length} new Turkish comment(s). Write them in English.`,
    );
    console.error('A comment may keep Turkish text only with a note: lang-ok: <reason>.');
    for (const hit of hits) console.error(`${hit.file}:${hit.line}  ${hit.text.split('\n')[0]}`);
    process.exit(1);
  }
}
