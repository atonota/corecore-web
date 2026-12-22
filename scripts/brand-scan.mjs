#!/usr/bin/env node
/* global process, console */
/**
 * Brand test (AJA-4625). Source: decision 0024 in the backend repository (docs/decisions/0024-brand-independence.md), section 5.
 *
 * Brand values live only in the brand folder. This scan searches every repository file outside the
 * brand folders for:
 *   - APP_NAME and PRODUCT_NAME, in spaced, hyphenated, underscored and joined spellings;
 *   - BRAND_DOMAIN and IDENTITY_DOMAIN, and the first label of each domain;
 *   - the retired names from retired-names.txt;
 *   - the brand colours from tokens.json (hex and rgb spellings);
 *   - logo and tab icon files.
 * No brand value is written in this file. The values come from the brand folder.
 *
 * Today's findings are in scripts/brand-baseline.json (file: number of lines). The list only shrinks:
 * a new finding fails, and a removed finding fails until the baseline is shrunk with --shrink.
 * Paths that stay outside the scan are in brand-exclusions.txt, each with a reason.
 *
 * Usage: node scripts/brand-scan.mjs [--shrink]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BRAND_FILES, readBrand } from './brand.mjs';

/** How each brand.env key is checked. A key without an entry fails the test. */
export const CHECKS = {
  APP_NAME: 'text',
  PRODUCT_NAME: 'text',
  BRAND_DOMAIN: 'domain',
  IDENTITY_DOMAIN: 'domain',
};

export const BASELINE_FILE = 'scripts/brand-baseline.json';
export const EXCLUSIONS_FILE = 'brand-exclusions.txt';
/** The brand folders themselves. */
export const BRAND_FOLDERS = ['brand/', 'examples/brand/'];
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|eot|pdf|zip|gz)$/i;

/**
 * Spellings of a name: spaced, hyphenated, underscored and joined, in lower case.
 * @param {string} value
 * @returns {string[]}
 */
export function nameForms(value) {
  const words = value
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean);
  return [...new Set([' ', '-', '', '_'].map((sep) => words.join(sep)))];
}

function rgbPattern(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  const parts = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return new RegExp(`\\b${parts.join('\\s*,\\s*')}\\b`);
}

/**
 * Search terms from a brand folder.
 * @param {import('./brand.mjs').BrandFolder} brand
 * @returns {{ texts: string[], colours: RegExp[] }}
 */
export function searchTerms(brand) {
  const texts = new Set();
  for (const [key, check] of Object.entries(CHECKS)) {
    const value = brand.env[/** @type {keyof typeof brand.env} */ (key)];
    if (check === 'text') nameForms(value).forEach((form) => texts.add(form));
    if (check === 'domain') {
      texts.add(value.toLowerCase());
      nameForms(value.split('.')[0] ?? value).forEach((form) => texts.add(form));
    }
  }
  for (const name of brand.retiredNames) nameForms(name).forEach((form) => texts.add(form));
  const c = brand.tokens.color;
  const hexes = [
    ...new Set([c.primary, c.primaryHover, c.primaryActive, c.accent.light, c.accent.dark]),
  ];
  const colours = hexes.flatMap((hex) => [new RegExp(hex, 'i'), rgbPattern(hex)]);
  return { texts: [...texts], colours };
}

/**
 * Lines that carry a brand value. One finding per line.
 * @param {string} text
 * @param {{ texts: string[], colours: RegExp[] }} terms
 */
export function scanText(text, terms) {
  const hits = [];
  text.split('\n').forEach((line, index) => {
    const lower = line.toLowerCase();
    if (
      terms.texts.some((term) => lower.includes(term)) ||
      terms.colours.some((re) => re.test(line))
    ) {
      hits.push(index + 1);
    }
  });
  return hits;
}

/**
 * Reads brand-exclusions.txt. Each line: `path  # reason`. A folder path ends with "/".
 * @param {string} text
 */
export function parseExclusions(text) {
  const items = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const [path = '', ...rest] = line.split('#');
    const reason = rest.join('#').trim();
    if (!reason) throw new Error(`${EXCLUSIONS_FILE}: "${path.trim()}" has no reason`);
    items.push({ path: path.trim(), reason });
  }
  return items;
}

/**
 * Compares today's counts with the baseline.
 * @param {Record<string, number>} baseline
 * @param {Record<string, number>} counts
 */
export function compareBaseline(baseline, counts) {
  const added = [];
  const removed = [];
  for (const file of [...new Set([...Object.keys(baseline), ...Object.keys(counts)])].sort()) {
    const before = baseline[file] ?? 0;
    const now = counts[file] ?? 0;
    if (now > before) added.push(`${file}: ${before} → ${now}`);
    if (now < before) removed.push(`${file}: ${before} → ${now}`);
  }
  return { added, removed };
}

function repositoryFiles(root) {
  const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root });
  return out
    .toString('utf8')
    .split('\0')
    .filter((file) => file !== '' && existsSync(join(root, file)));
}

/**
 * Scans the repository with the default brand folder.
 * @param {string} root
 */
export function scanRepository(root) {
  const brand = readBrand(join(root, 'brand'));
  const terms = searchTerms(brand);
  const exclusionsPath = join(root, EXCLUSIONS_FILE);
  const exclusions = existsSync(exclusionsPath)
    ? parseExclusions(readFileSync(exclusionsPath, 'utf8'))
    : [];
  const files = repositoryFiles(root);
  const skipped = [...BRAND_FOLDERS, ...exclusions.map((item) => item.path)];
  const isSkipped = (file) =>
    skipped.some((path) => (path.endsWith('/') ? file.startsWith(path) : file === path));
  const staleExclusions = exclusions
    .filter(
      (item) =>
        !files.some((file) =>
          item.path.endsWith('/') ? file.startsWith(item.path) : file === item.path,
        ),
    )
    .map((item) => item.path);
  const logoNames = new Set(Object.values(BRAND_FILES));
  /** @type {Record<string, number>} */
  const counts = {};
  const logoFiles = [];
  for (const file of files) {
    if (BRAND_FOLDERS.some((folder) => file.startsWith(folder))) continue;
    if (logoNames.has(basename(file))) logoFiles.push(file);
    if (isSkipped(file) || BINARY.test(file)) continue;
    const hits = scanText(readFileSync(join(root, file), 'utf8'), terms).length;
    if (hits > 0) counts[file] = hits;
  }
  const baselinePath = join(root, BASELINE_FILE);
  const baseline = existsSync(baselinePath)
    ? JSON.parse(readFileSync(baselinePath, 'utf8')).files
    : {};
  return { counts, baseline, diff: compareBaseline(baseline, counts), logoFiles, staleExclusions };
}

function writeBaseline(root, counts) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  const doc = {
    note: 'Brand values outside the brand folder (AJA-4625). File: number of lines. This list only shrinks.',
    files: sorted,
  };
  writeFileSync(join(root, BASELINE_FILE), `${JSON.stringify(doc, null, 2)}\n`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const result = scanRepository(root);
  const shrink = process.argv.includes('--shrink');
  const errors = [];
  if (result.logoFiles.length)
    errors.push(`Logo files outside the brand folder: ${result.logoFiles.join(', ')}`);
  if (result.staleExclusions.length)
    errors.push(`Exclusions without files: ${result.staleExclusions.join(', ')}`);
  if (result.diff.added.length) {
    errors.push('New brand values. Read them from the brand folder or use a {brand} gap:');
    errors.push(...result.diff.added.map((line) => `  ${line}`));
  }
  if (result.diff.removed.length && !shrink) {
    errors.push('Fewer findings. Shrink the baseline: npm run check:brand-values -- --shrink');
    errors.push(...result.diff.removed.map((line) => `  ${line}`));
  }
  if (errors.length > 0) {
    for (const line of errors) console.error(line);
    process.exit(1);
  }
  if (shrink && result.diff.removed.length) {
    writeBaseline(root, result.counts);
    console.log('Brand baseline shrunk.');
  } else {
    console.log('Brand scan passed.');
  }
}
