#!/usr/bin/env node
/**
 * Brand name gate (AJA-4460). The app is now called "corecore" (corecore.dev). The identity product
 * is now called "idp pass" (idpass.dev, pass.idpass.dev, api.idpass.dev).
 *
 * Three files must not use the old names as product names: AGENTS.md, README.md and the
 * `description` field of package.json. Code and path names stay: the `atonota-web` package name,
 * the `atonota/corecore` repository name and the `identity/keycloak/themes/atonota/` path are
 * allowed. The old domain is never allowed.
 *
 * Every violation prints the file name and the line. Usage: node scripts/brand-name-gate.mjs [root]
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FILES = ['AGENTS.md', 'README.md', 'package.json'];

const OLD_NAME = /atonota/gi;
const OLD_DOMAIN = /atonota\.net/i;
// Code names that stay: the package name, the backend repository name and the theme folder.
const KEPT_AFTER = /^-web(?![\w-])/;
const KEPT_REPO_BEFORE = /(?:^|[\s`"'(])$/;
const KEPT_REPO_AFTER = /^\/corecore(?![\w-/]|\.\w)/;
const KEPT_BEFORE = /(?:^|[\s`"'(])identity\/keycloak\/themes\/$/;
const KEPT_PATH_AFTER = /^\//;

/** Returns `line: text` entries for every old name in the text. */
export function findOldNames(text) {
  const hits = [];
  text.split('\n').forEach((line, index) => {
    if (OLD_DOMAIN.test(line)) {
      hits.push(`${index + 1}: ${line.trim()}`);
      return;
    }
    for (const match of line.matchAll(OLD_NAME)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      // The kept code names are lowercase only. Capitalized spellings are product names.
      if (
        match[0] === 'atonota' &&
        (KEPT_AFTER.test(line.slice(end)) ||
          (KEPT_REPO_BEFORE.test(line.slice(0, start)) && KEPT_REPO_AFTER.test(line.slice(end))) ||
          (KEPT_BEFORE.test(line.slice(0, start)) && KEPT_PATH_AFTER.test(line.slice(end))))
      )
        continue;
      hits.push(`${index + 1}: ${line.trim()}`);
      return;
    }
  });
  return hits;
}

/** `files` maps a file name to its text. Only the description of package.json is checked. */
export function checkFiles(files) {
  const hits = [];
  for (const [file, text] of Object.entries(files)) {
    const checked = file === 'package.json' ? String(JSON.parse(text).description ?? '') : text;
    for (const hit of findOldNames(checked)) {
      hits.push(file === 'package.json' ? `${file} description: ${checked}` : `${file}:${hit}`);
    }
  }
  return hits;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..');
  const files = Object.fromEntries(FILES.map((f) => [f, readFileSync(join(root, f), 'utf8')]));
  const hits = checkFiles(files);
  if (hits.length > 0) {
    console.error('Old product name found. Use "corecore" and "idp pass" (AJA-4460):');
    for (const hit of hits) console.error(`  ${hit}`);
    process.exit(1);
  }
  console.log('Brand name gate passed.');
}
