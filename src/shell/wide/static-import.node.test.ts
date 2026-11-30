// @vitest-environment node
// Wide-screen chunk source rule (AJA-3667, design document AJA-3605 section 3, decision 6).
// No file outside `src/shell/wide/` imports that folder statically. Only `import()` is allowed.
// `import type` is erased at build time, so it is allowed too.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const SRC = join(ROOT, 'src');
const WIDE = join(SRC, 'shell', 'wide');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx)$/.test(e.name))
    .map((e) => join(e.parentPath, e.name));
}

/** Resolves an import path to an absolute path. Returns null for packages. */
function target(fromFile: string, spec: string): string | null {
  if (spec.startsWith('@/')) return join(SRC, spec.slice(2));
  if (spec.startsWith('.')) return resolve(dirname(fromFile), spec);
  return null;
}

const inWide = (p: string) => p === WIDE || p.startsWith(WIDE + sep);

/** Static `import ... from` and `export ... from` statements. `import type` is skipped. */
const STATIC =
  /^\s*(import|export)\s+(?!type\s)[^;]*?\sfrom\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm;
/** Dynamic `import('...')` calls. */
const DYNAMIC = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

function scan() {
  const statics: string[] = [];
  const dynamics: string[] = [];
  for (const file of sourceFiles(SRC)) {
    if (inWide(file)) continue;
    // Unit tests may mock the chunk. They never ship to the browser.
    if (/\.test\.tsx?$/.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(STATIC)) {
      const spec = m[2] ?? m[3] ?? '';
      const abs = target(file, spec);
      if (abs && inWide(abs)) statics.push(`${relative(ROOT, file)} -> ${spec}`);
    }
    for (const m of text.matchAll(DYNAMIC)) {
      const abs = target(file, m[1] ?? '');
      if (abs && inWide(abs)) dynamics.push(relative(ROOT, file));
    }
  }
  return { statics, dynamics };
}

describe('geniş ekran parçası kaynak kuralı', () => {
  it('geniş parçanın tek girişi src/shell/wide/index.ts dosyasıdır', () => {
    expect(existsSync(join(WIDE, 'index.ts'))).toBe(true);
    expect(existsSync(join(WIDE, 'wide.css'))).toBe(true);
  });

  it('geniş ekran kodu kenar çubuğu klasöründe kalmaz', () => {
    for (const name of ['Glide.tsx', 'useGlide.ts', 'RailToggle.tsx', 'flyoutPosition.ts']) {
      expect(existsSync(join(SRC, 'shell', 'sidebar', name)), name).toBe(false);
    }
  });

  it('kabuktaki hiçbir dosya geniş parçayı durağan import ile almaz', () => {
    expect(scan().statics).toEqual([]);
  });

  it('kabuk geniş parçayı dinamik import() ile yükler', () => {
    expect(scan().dynamics.length).toBeGreaterThan(0);
  });

  it('wide.css dosyasını yalnız wide/index.ts içe aktarır', () => {
    const importers = sourceFiles(SRC).filter((f) =>
      /import\s+['"][^'"]*wide\.css['"]/.test(readFileSync(f, 'utf8')),
    );
    expect(importers.map((f) => relative(ROOT, f))).toEqual(['src/shell/wide/index.ts']);
  });
});
