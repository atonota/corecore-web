// @vitest-environment node
// Build manifest classifier (AJA-3669, design document AJA-3605 section 6).
// The classifier finds the files only the wide-screen chunk needs.
// The network test then checks the real requests against this list.
import { describe, expect, it } from 'vitest';

import {
  classifyWideChunk,
  evaluateDelivery,
  normalizeAssetPath,
  type ViteManifest,
  WIDE_CHUNK_KEY,
} from './manifest';

/** A small manifest with hashed names. Names do not tell which chunk is which. */
const MANIFEST: ViteManifest = {
  'index.html': {
    file: 'assets/a-1.js',
    src: 'index.html',
    isEntry: true,
    imports: ['_v-2.js'],
    dynamicImports: ['src/shell/index.ts'],
    css: ['assets/a-1.css'],
    assets: ['assets/font-3.woff2'],
  },
  '_v-2.js': { file: 'assets/v-2.js' },
  '_shared-4.js': { file: 'assets/s-4.js' },
  '_wide-only-5.js': { file: 'assets/w-5.js', assets: ['assets/pic-6.svg'] },
  'src/shell/index.ts': {
    file: 'assets/b-7.js',
    src: 'src/shell/index.ts',
    isDynamicEntry: true,
    imports: ['_v-2.js', '_shared-4.js'],
    dynamicImports: [WIDE_CHUNK_KEY],
    css: ['assets/b-7.css'],
  },
  [WIDE_CHUNK_KEY]: {
    file: 'assets/c-8.js',
    src: WIDE_CHUNK_KEY,
    isDynamicEntry: true,
    imports: ['_v-2.js', '_shared-4.js', '_wide-only-5.js'],
    css: ['assets/c-8.css'],
  },
};

describe('classifyWideChunk', () => {
  it('finds the files only the wide chunk needs, from the graph and not from file names', () => {
    const c = classifyWideChunk(MANIFEST);
    expect(c.wideFiles).toEqual([
      'assets/c-8.css',
      'assets/c-8.js',
      'assets/pic-6.svg',
      'assets/w-5.js',
    ]);
    expect(c.wideEntryFiles).toEqual(['assets/c-8.css', 'assets/c-8.js']);
    // A chunk the shell also imports is shared. A phone may request it.
    expect(c.wideFiles).not.toContain('assets/s-4.js');
    expect(c.wideFiles).not.toContain('assets/v-2.js');
    expect(c.knownFiles).toContain('assets/font-3.woff2');
  });

  it('throws when the build has no wide chunk, so the network test cannot pass by accident', () => {
    const withoutWide = Object.fromEntries(
      Object.entries(MANIFEST).filter(([key]) => key !== WIDE_CHUNK_KEY),
    );
    expect(() => classifyWideChunk(withoutWide)).toThrow(/src\/shell\/wide\/index\.ts/);
  });

  it('throws when another chunk imports the wide chunk statically', () => {
    const broken: ViteManifest = {
      ...MANIFEST,
      'src/shell/index.ts': {
        ...MANIFEST['src/shell/index.ts']!,
        imports: ['_v-2.js', WIDE_CHUNK_KEY],
      },
    };
    expect(() => classifyWideChunk(broken)).toThrow(/durağan/);
  });
});

describe('normalizeAssetPath', () => {
  it('drops origin, base path and query', () => {
    expect(normalizeAssetPath('http://127.0.0.1:4000/panel/assets/c-8.js?v=1', '/panel/')).toBe(
      'assets/c-8.js',
    );
    expect(normalizeAssetPath('/panel/assets/c-8.css', '/panel/')).toBe('assets/c-8.css');
    expect(normalizeAssetPath('http://127.0.0.1:4000/panel/api/x', '/panel/')).toBeNull();
    expect(normalizeAssetPath('https://login.example.test/assets/x.js', '/panel/')).toBeNull();
  });
});

describe('evaluateDelivery', () => {
  const c = classifyWideChunk(MANIFEST);

  it('accepts a phone that requests only core and shared files', () => {
    const r = evaluateDelivery(c, 'compact', {
      requested: ['assets/a-1.js', 'assets/b-7.js', 'assets/s-4.js'],
      preloaded: ['assets/s-4.js'],
    });
    expect(r.violations).toEqual([]);
  });

  it('rejects a phone that requests or preloads any wide file', () => {
    const r = evaluateDelivery(c, 'compact', {
      requested: ['assets/a-1.js', 'assets/w-5.js'],
      preloaded: ['assets/c-8.css'],
    });
    expect(r.violations).toEqual([
      'Telefon geniş parça dosyası istedi: assets/w-5.js',
      'Telefon geniş parça dosyasını önceden yükledi: assets/c-8.css',
    ]);
  });

  it('accepts a wide screen that requests each wide entry file exactly once', () => {
    const r = evaluateDelivery(c, 'wide', {
      requested: ['assets/a-1.js', 'assets/c-8.js', 'assets/c-8.css', 'assets/w-5.js'],
      preloaded: [],
    });
    expect(r.violations).toEqual([]);
  });

  it('rejects a wide screen that never requests the chunk or requests it twice', () => {
    expect(
      evaluateDelivery(c, 'wide', { requested: ['assets/a-1.js'], preloaded: [] }).violations,
    ).toEqual([
      'Geniş ekran parça dosyasını 0 kez istedi: assets/c-8.css',
      'Geniş ekran parça dosyasını 0 kez istedi: assets/c-8.js',
    ]);
    expect(
      evaluateDelivery(c, 'wide', {
        requested: ['assets/c-8.js', 'assets/c-8.js', 'assets/c-8.css'],
        preloaded: [],
      }).violations,
    ).toEqual(['Geniş ekran parça dosyasını 2 kez istedi: assets/c-8.js']);
  });

  it('rejects an asset that is not in the build manifest', () => {
    const r = evaluateDelivery(c, 'compact', {
      requested: ['assets/a-1.js', 'assets/unknown-9.js'],
      preloaded: [],
    });
    expect(r.violations).toEqual(['Derleme listesinde olmayan dosya istendi: assets/unknown-9.js']);
  });
});
