// @vitest-environment node
// Wide-screen chunk build rule (AJA-3667, design document AJA-3605 section 3).
// The production build is made into a temporary folder. The Vite manifest is then read.
// A phone downloads the entry and the shell chunk with their static imports.
// The wide chunk and its CSS must not be in those files.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

interface Chunk {
  file: string;
  src?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
}
type Manifest = Record<string, Chunk>;

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const WIDE_KEY = 'src/shell/wide/index.ts';
const SHELL_KEY = 'src/shell/index.ts';

let out = '';
let manifest: Manifest = {};

/** Files a chunk loads at once: the chunk, its static imports and their CSS. */
function staticFiles(m: Manifest, keys: string[]): Set<string> {
  const seen = new Set<string>();
  const files = new Set<string>();
  const queue = [...keys];
  while (queue.length) {
    const key = queue.shift() as string;
    if (seen.has(key)) continue;
    seen.add(key);
    const c = m[key];
    if (!c) continue;
    files.add(c.file);
    for (const css of c.css ?? []) files.add(css);
    queue.push(...(c.imports ?? []));
  }
  return files;
}

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'wide-chunk-'));
  await build({
    root: ROOT,
    mode: 'production',
    logLevel: 'silent',
    build: { outDir: out, emptyOutDir: true },
  });
  manifest = JSON.parse(readFileSync(join(out, '.vite', 'manifest.json'), 'utf8')) as Manifest;
}, 300_000);

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

describe('geniş ekran parçası derleme listesi', () => {
  it('geniş parça ayrı bir dinamik giriştir ve kendi CSS dosyası vardır', () => {
    const wide = manifest[WIDE_KEY];
    expect(wide, 'manifestte src/shell/wide/index.ts yok').toBeDefined();
    expect(wide?.isDynamicEntry).toBe(true);
    expect(wide?.css?.length ?? 0).toBeGreaterThan(0);
  });

  it('hiçbir parça geniş parçayı durağan olarak almaz', () => {
    const importers = Object.entries(manifest)
      .filter(([, c]) => (c.imports ?? []).includes(WIDE_KEY))
      .map(([k]) => k);
    expect(importers).toEqual([]);
  });

  it('geniş parça ilk açılış ve kabuk dosyalarında yoktur', () => {
    const wide = manifest[WIDE_KEY];
    expect(wide).toBeDefined();
    const entries = Object.keys(manifest).filter((k) => manifest[k]?.isEntry);
    const phone = staticFiles(manifest, [...entries, SHELL_KEY]);
    expect(phone.size).toBeGreaterThan(0);
    expect(phone.has(wide?.file ?? '')).toBe(false);
    for (const css of wide?.css ?? []) expect(phone.has(css)).toBe(false);
  });

  it('geniş parçanın gzip boyutu ölçülür', () => {
    const wide = manifest[WIDE_KEY];
    expect(wide).toBeDefined();
    const files = [wide?.file ?? '', ...(wide?.css ?? [])];
    const sizes = files.map((f) => ({
      file: f,
      gzip: gzipSync(readFileSync(join(out, f)), { level: 9 }).length,
    }));
    const total = sizes.reduce((s, x) => s + x.gzip, 0);
    // The size is printed for the PR comment. The design names no hard limit for this chunk.
    console.info(`geniş parça gzip: ${JSON.stringify(sizes)} toplam ${total} bayt`);
    expect(total).toBeGreaterThan(0);
  });
});
