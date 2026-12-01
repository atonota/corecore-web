// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PSEUDO_LOCALES, PSEUDO_MARKERS, PSEUDO_PARAM, PSEUDO_STORAGE_KEY } from './pseudo';

/**
 * Test 1: the production build has no pseudo locale (IC-15, AJA-4042).
 * The test build must have it, otherwise an empty production result would prove nothing.
 */
const dirs: string[] = [];

async function buildMode(mode: 'production' | 'e2e'): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), `atonota-pseudo-${mode}-`));
  dirs.push(dir);
  const savedNodeEnv = process.env.NODE_ENV;
  // Vitest sets NODE_ENV to `test`. A real build uses `production`.
  process.env.NODE_ENV = 'production';
  try {
    await build({ logLevel: 'silent', mode, build: { outDir: dir, emptyOutDir: true } });
  } finally {
    process.env.NODE_ENV = savedNodeEnv;
  }
  return dir;
}

/** A minifier may write a non-ASCII character as an escape. Both spellings are searched. */
function spellings(text: string): string[] {
  const escaped = [...text]
    .map((char) =>
      char.charCodeAt(0) > 126 ? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}` : char,
    )
    .join('');
  return [...new Set([text, escaped, escaped.toUpperCase()])];
}

const TRACES = [
  PSEUDO_LOCALES.ltr.tag,
  PSEUDO_LOCALES.rtl.tag,
  PSEUDO_STORAGE_KEY,
  PSEUDO_MARKERS.open,
  PSEUDO_MARKERS.close,
].flatMap(spellings);

function tracesIn(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(join(dir, 'assets')).filter((file) => file.endsWith('.js'))) {
    const text = readFileSync(join(dir, 'assets', name), 'utf8');
    for (const trace of TRACES) if (text.includes(trace)) found.push(`${name}: ${trace}`);
  }
  return found;
}

let production = '';
let e2e = '';

beforeAll(async () => {
  production = await buildMode('production');
  e2e = await buildMode('e2e');
}, 300_000);

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe('test 1: pseudo locale and the build', () => {
  it('the production build has no trace of the pseudo locale', () => {
    expect(tracesIn(production)).toEqual([]);
  });

  it('the production build has no pseudo catalogue file', () => {
    const files = readdirSync(join(production, 'assets'));
    expect(files.filter((name) => /pseudo/i.test(name))).toEqual([]);
  });

  it('the test build has the pseudo locale (positive control)', () => {
    expect(PSEUDO_PARAM).toBe('pseudo');
    expect(tracesIn(e2e).length).toBeGreaterThan(0);
  });
});
